import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDecryptedApiKey } from "@/lib/secrets/actions";

async function streamFromModel(
  modelId: string,
  messages: Array<{ role: string; content: string }>,
  apiKey: string,
  temperature: number,
  maxTokens: number,
  signal: AbortSignal
): Promise<{ responseText: string; resolvedModelId: string | null; usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number; cost: number }; firstTokenTime: number | null; error: string | null }> {
  let firstTokenTime: number | null = null;
  let responseText = "";
  let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cost: 0 };
  let resolvedModelId: string | null = null;

  const orResponse = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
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
      signal,
    }
  );

  if (!orResponse.ok) {
    const errorBody = await orResponse.json().catch(() => ({}));
    const errRec = errorBody as Record<string, unknown>;
    const errObj = errRec.error as Record<string, unknown> | undefined;
    const errorMessage =
      (errObj?.message as string) ??
      (errRec.message as string) ??
      `OpenRouter error (HTTP ${orResponse.status})`;
    return { responseText, resolvedModelId, usage, firstTokenTime, error: errorMessage };
  }

  const reader = orResponse.body?.getReader();
  if (!reader) {
    return { responseText, resolvedModelId, usage, firstTokenTime, error: "No response body" };
  }

  const decoder = new TextDecoder();
  let buffer = "";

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
        return { responseText, resolvedModelId, usage, firstTokenTime, error: null };
      }

      if (trimmed.startsWith("data: ")) {
        const payload = trimmed.slice(6);
        try {
          const parsed = JSON.parse(payload) as Record<string, unknown>;

          if (!resolvedModelId && parsed.model) {
            resolvedModelId = parsed.model as string;
          }

          const choice = (parsed.choices as Array<Record<string, unknown>>)?.[0];
          const delta = choice?.delta as Record<string, unknown> | undefined;
          const content = delta?.content as string | undefined;

          if (content) {
            if (firstTokenTime === null) firstTokenTime = Date.now();
            responseText += content;
          }

          const chunkUsage = parsed.usage as Record<string, number> | undefined;
          if (chunkUsage) {
            usage = {
              prompt_tokens: chunkUsage.prompt_tokens ?? usage.prompt_tokens,
              completion_tokens: chunkUsage.completion_tokens ?? usage.completion_tokens,
              total_tokens: chunkUsage.total_tokens ?? usage.total_tokens,
              cost: (parsed.cost as number) ?? usage.cost,
            };
          }

          const error = parsed.error as Record<string, unknown> | undefined;
          if (error) {
            const errMsg = (error.message as string) ?? "Stream error";
            return { responseText, resolvedModelId, usage, firstTokenTime, error: errMsg };
          }
        } catch {
          // Skip malformed JSON
        }
      }
    }
  }

  return { responseText, resolvedModelId, usage, firstTokenTime, error: null };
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

    // Verify run belongs to user
    const { data: run } = await supabase
      .from("prompt_runs")
      .select("id, user_id")
      .eq("id", runId)
      .eq("user_id", user.id)
      .single();

    if (!run) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }

    // Verify response belongs to this run
    const { data: response } = await supabase
      .from("model_responses")
      .select("id, model_id, run_id")
      .eq("id", responseId)
      .eq("run_id", runId)
      .single();

    if (!response) {
      return NextResponse.json({ error: "Response not found" }, { status: 404 });
    }

    // Get stream parameters from request body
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

    // Get API key
    const apiKey = await getDecryptedApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: "API key not configured" }, { status: 400 });
    }

    // Build messages
    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({ role: "user", content: userPrompt });

    // Create AbortController for cancellation
    const controller = new AbortController();
    request.signal.addEventListener("abort", () => controller.abort());

    const startTime = Date.now();
    const admin = createAdminClient();

    // Try the primary model first
    const modelsToTry = [response.model_id, ...(fallbackModels ?? [])];
    let result: Awaited<ReturnType<typeof streamFromModel>> | null = null;

    for (let i = 0; i < modelsToTry.length; i++) {
      const modelId = modelsToTry[i];

      result = await streamFromModel(
        modelId,
        messages,
        apiKey,
        temperature,
        maxTokens,
        controller.signal
      ).catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return { responseText: "", resolvedModelId: null, usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cost: 0 }, firstTokenTime: null, error: "Generation cancelled" };
        }
        return { responseText: "", resolvedModelId: null, usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cost: 0 }, firstTokenTime: null, error: err instanceof Error ? err.message : "Unknown error" };
      });

      // If there's an error (not empty response), stop retrying
      if (result.error) {
        break;
      }

      // If we got content, this model worked
      if (result.responseText.trim().length > 0) {
        break;
      }

      // Empty response — try next fallback model if available
      if (i < modelsToTry.length - 1) {
        await admin
          .from("model_responses")
          .update({ model_id: modelsToTry[i + 1] })
          .eq("id", responseId);
        response.model_id = modelsToTry[i + 1];
      }
    }

    if (!result) {
      return NextResponse.json({ error: "No stream result" }, { status: 500 });
    }

    const latencyMs = Date.now() - startTime;

    if (result.error) {
      await admin
        .from("model_responses")
        .update({
          response_text: result.responseText,
          status: "error",
          error_message: result.error,
          latency_ms: latencyMs,
          ttft_ms: result.firstTokenTime !== null ? result.firstTokenTime - startTime : 0,
          resolved_model_id: result.resolvedModelId,
        })
        .eq("id", responseId);

      await updateRunStatus(runId);

      return new Response(
        JSON.stringify({ type: "error", message: result.error }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Success — finalize the response
    await admin
      .from("model_responses")
      .update({
        response_text: result.responseText,
        tokens_input: result.usage.prompt_tokens,
        tokens_output: result.usage.completion_tokens,
        latency_ms: latencyMs,
        ttft_ms: result.firstTokenTime !== null ? result.firstTokenTime - startTime : 0,
        cost_usd: result.usage.cost,
        resolved_model_id: result.resolvedModelId,
        status: "completed",
      })
      .eq("id", responseId);

    await updateRunStatus(runId);

    // Stream events back to client
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(ctrl) {
        if (result!.responseText.length > 0) {
          ctrl.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "token", content: result!.responseText })}\n\n`
            )
          );
        }

        ctrl.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "usage",
              promptTokens: result!.usage.prompt_tokens,
              completionTokens: result!.usage.completion_tokens,
              totalTokens: result!.usage.total_tokens,
              cost: result!.usage.cost,
              latencyMs,
              ttftMs: result!.firstTokenTime !== null ? result!.firstTokenTime - startTime : 0,
            })}\n\n`
          )
        );

        ctrl.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "completed" })}\n\n`)
        );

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
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function updateRunStatus(runId: string) {
  const admin = createAdminClient();

  const { data: responses } = await admin
    .from("model_responses")
    .select("status")
    .eq("run_id", runId);

  if (!responses) return;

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
    newStatus = "completed";
  }

  await admin
    .from("prompt_runs")
    .update({ status: newStatus })
    .eq("id", runId);
}
