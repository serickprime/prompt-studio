import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDecryptedApiKey } from "@/lib/secrets/actions";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

function isRetryableError(status: number | null): boolean {
  if (status === 429) return true;
  if (status !== null && status >= 500) return true;
  return false;
}

function sanitizeError(message: string): string {
  if (message.includes("API key")) return "Invalid API key. Check your OpenRouter key in Settings.";
  if (message.includes("quota") || message.includes("credit")) return "Insufficient credits. Add funds to your OpenRouter account.";
  if (message.includes("rate limit")) return "Rate limited by OpenRouter. Try again in a moment.";
  if (message.includes("not found") || message.includes("does not exist")) return "Model not found or no longer available.";
  if (message.includes("cancelled") || message.includes("AbortError")) return "Generation cancelled.";
  if (message.length > 200) return "An error occurred during generation. Try a different model.";
  return message;
}

export async function POST(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ runId: string; responseId: string }>;
  }
) {
  try {
    const { runId, responseId } = await params;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { data: run } = await supabase
      .from("prompt_runs")
      .select("id, user_id")
      .eq("id", runId)
      .eq("user_id", user.id)
      .single();

    if (!run) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }

    const { data: response } = await supabase
      .from("model_responses")
      .select("id, model_id, run_id")
      .eq("id", responseId)
      .eq("run_id", runId)
      .single();

    if (!response) {
      return NextResponse.json({ error: "Response not found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }

    const { systemPrompt, userPrompt, temperature, maxTokens, fallbackModels } = body as {
      systemPrompt?: string;
      userPrompt: string;
      temperature: number;
      maxTokens: number;
      fallbackModels?: string[];
    };

    if (!userPrompt) {
      return NextResponse.json({ error: "userPrompt is required" }, { status: 400 });
    }

    const apiKey = await getDecryptedApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: "API key not configured" }, { status: 400 });
    }

    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({ role: "user", content: userPrompt });

    const controller = new AbortController();
    request.signal.addEventListener("abort", () => controller.abort());

    const startTime = Date.now();
    const admin = createAdminClient();
    const encoder = new TextEncoder();

    const modelsToTry = [response.model_id, ...(fallbackModels ?? [])];

    const stream = new ReadableStream({
      async start(ctrl) {
        let responseText = "";
        let resolvedModelId: string | null = null;
        let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cost: 0 };
        let firstTokenTime: number | null = null;
        let finalError: string | null = null;

        for (let i = 0; i < modelsToTry.length; i++) {
          const modelId = modelsToTry[i];
          let attemptFirstTokenTime: number | null = null;
          let attemptText = "";
          let attemptResolvedModelId: string | null = null;
          let attemptUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cost: 0 };

          try {
            const orResponse = await fetch(OPENROUTER_URL, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": "https://prompt-studio.app",
                "X-Title": "Prompt Studio",
              },
              body: JSON.stringify({
                model: modelId,
                messages,
                temperature,
                max_tokens: maxTokens,
                stream: true,
              }),
              signal: controller.signal,
            });

            if (!orResponse.ok) {
              const errorBody = await orResponse.json().catch(() => ({}));
              const errRec = errorBody as Record<string, unknown>;
              const errObj = errRec.error as Record<string, unknown> | undefined;
              const errorMessage =
                (errObj?.message as string) ??
                (errRec.message as string) ??
                `OpenRouter error (HTTP ${orResponse.status})`;

              const shouldRetry = isRetryableError(orResponse.status) || attemptText.trim().length === 0;
              if (shouldRetry && i < modelsToTry.length - 1) {
                if (i < modelsToTry.length - 1) {
                  await admin
                    .from("model_responses")
                    .update({ model_id: modelsToTry[i + 1] })
                    .eq("id", responseId);
                  response.model_id = modelsToTry[i + 1];
                }
                continue;
              }

              finalError = sanitizeError(errorMessage);
              break;
            }

            const reader = orResponse.body?.getReader();
            if (!reader) {
              finalError = "No response body from model";
              break;
            }

            const decoder = new TextDecoder();
            let buffer = "";
            let gotContent = false;

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith(":")) continue;

                if (trimmed === "data: [DONE]") {
                  break;
                }

                if (trimmed.startsWith("data: ")) {
                  const payload = trimmed.slice(6);
                  try {
                    const parsed = JSON.parse(payload) as Record<string, unknown>;

                    if (!attemptResolvedModelId && parsed.model) {
                      attemptResolvedModelId = parsed.model as string;
                    }

                    const choice = (parsed.choices as Array<Record<string, unknown>>)?.[0];
                    const delta = choice?.delta as Record<string, unknown> | undefined;
                    const content = delta?.content as string | undefined;

                    if (content) {
                      if (attemptFirstTokenTime === null) {
                        attemptFirstTokenTime = Date.now();
                        firstTokenTime = attemptFirstTokenTime;
                      }
                      attemptText += content;
                      gotContent = true;

                      ctrl.enqueue(
                        encoder.encode(
                          `data: ${JSON.stringify({ type: "token", content })}\n\n`
                        )
                      );
                    }

                    const chunkUsage = parsed.usage as Record<string, number> | undefined;
                    if (chunkUsage) {
                      attemptUsage = {
                        prompt_tokens: chunkUsage.prompt_tokens ?? attemptUsage.prompt_tokens,
                        completion_tokens: chunkUsage.completion_tokens ?? attemptUsage.completion_tokens,
                        total_tokens: chunkUsage.total_tokens ?? attemptUsage.total_tokens,
                        cost: (parsed.cost as number) ?? attemptUsage.cost,
                      };
                    }

                    const streamError = parsed.error as Record<string, unknown> | undefined;
                    if (streamError) {
                      const errMsg = (streamError.message as string) ?? "Stream error";
                      if (!gotContent) {
                        finalError = sanitizeError(errMsg);
                        break;
                      }
                    }
                  } catch {
                    // Skip malformed JSON
                  }
                }
              }

              if (finalError) break;
            }

            if (finalError) break;

            if (gotContent) {
              responseText = attemptText;
              resolvedModelId = attemptResolvedModelId;
              usage = attemptUsage;
              break;
            }

            if (i < modelsToTry.length - 1) {
              await admin
                .from("model_responses")
                .update({ model_id: modelsToTry[i + 1] })
                .eq("id", responseId);
              response.model_id = modelsToTry[i + 1];
            }
          } catch (err: unknown) {
            if (err instanceof Error && err.name === "AbortError") {
              finalError = "Generation cancelled.";
              break;
            }
            const errMsg = err instanceof Error ? err.message : "Network error";
            if (i < modelsToTry.length - 1) {
              await admin
                .from("model_responses")
                .update({ model_id: modelsToTry[i + 1] })
                .eq("id", responseId);
              response.model_id = modelsToTry[i + 1];
              continue;
            }
            finalError = sanitizeError(errMsg);
            break;
          }
        }

        const latencyMs = Date.now() - startTime;
        const ttftMs = firstTokenTime !== null ? firstTokenTime - startTime : 0;

        if (finalError) {
          await admin
            .from("model_responses")
            .update({
              response_text: responseText,
              status: "error",
              error_message: finalError,
              latency_ms: latencyMs,
              ttft_ms: ttftMs,
              resolved_model_id: resolvedModelId,
            })
            .eq("id", responseId);

          await updateRunStatus(runId);

          ctrl.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "error", message: finalError })}\n\n`
            )
          );
        } else {
          await admin
            .from("model_responses")
            .update({
              response_text: responseText,
              tokens_input: usage.prompt_tokens,
              tokens_output: usage.completion_tokens,
              latency_ms: latencyMs,
              ttft_ms: ttftMs,
              cost_usd: usage.cost,
              resolved_model_id: resolvedModelId,
              status: "completed",
            })
            .eq("id", responseId);

          await updateRunStatus(runId);

          ctrl.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "usage",
                promptTokens: usage.prompt_tokens,
                completionTokens: usage.completion_tokens,
                totalTokens: usage.total_tokens,
                cost: usage.cost,
                latencyMs,
                ttftMs,
              })}\n\n`
            )
          );

          ctrl.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "completed" })}\n\n`)
          );
        }

        ctrl.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? "Internal server error" : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function updateRunStatus(runId: string) {
  const admin = createAdminClient();

  const { data: responses } = await admin
    .from("model_responses")
    .select("status")
    .eq("run_id", runId);

  if (!responses || responses.length === 0) {
    await admin
      .from("prompt_runs")
      .update({ status: "failed" })
      .eq("id", runId);
    return;
  }

  const allCompleted = responses.every(
    (r: { status: string }) => r.status === "completed"
  );
  const allFailed = responses.every(
    (r: { status: string }) => r.status === "error"
  );
  const anyStreaming = responses.some(
    (r: { status: string }) => r.status === "streaming"
  );

  let newStatus: string;
  if (anyStreaming) {
    newStatus = "running";
  } else if (allFailed) {
    newStatus = "failed";
  } else if (allCompleted) {
    newStatus = "completed";
  } else {
    newStatus = "partial";
  }

  await admin
    .from("prompt_runs")
    .update({ status: newStatus })
    .eq("id", runId);
}
