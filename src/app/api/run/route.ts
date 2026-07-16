import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDecryptedApiKey } from "@/lib/secrets/actions";
import { getFreeModels } from "@/lib/openrouter/models";
import { substituteVariables } from "@/lib/prompts/variables";

const runSchema = z.object({
  promptId: z.string().uuid(),
  promptVersionId: z.string().uuid(),
  systemPrompt: z.string().optional(),
  userPrompt: z.string().min(1),
  variables: z.array(z.object({ name: z.string(), default: z.string() })),
  variableValues: z.record(z.string(), z.string()),
  selectedModels: z.array(z.string()).max(4),
  modelMode: z.enum(["auto_free", "manual"]).default("manual"),
  temperature: z.number().min(0).max(2),
  maxTokens: z.number().int().min(1).max(128000),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    // Check API key exists
    const apiKey = await getDecryptedApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { error: "OpenRouter API key not configured. Go to Settings to add one." },
        { status: 400 }
      );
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

    const parsed = runSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Verify prompt belongs to user
    const { data: prompt } = await supabase
      .from("prompts")
      .select("id")
      .eq("id", data.promptId)
      .eq("user_id", user.id)
      .single();

    if (!prompt) {
      return NextResponse.json({ error: "Prompt not found" }, { status: 404 });
    }

    // Verify prompt version belongs to this prompt
    const { data: version } = await supabase
      .from("prompt_versions")
      .select("id")
      .eq("id", data.promptVersionId)
      .eq("prompt_id", data.promptId)
      .single();

    if (!version) {
      return NextResponse.json(
        { error: "Prompt version not found" },
        { status: 404 }
      );
    }

    // Substitute variables
    const resolvedSystem = data.systemPrompt
      ? substituteVariables(data.systemPrompt, data.variableValues)
      : undefined;
    const resolvedUser = substituteVariables(data.userPrompt, data.variableValues);

    // Determine models to use
    let modelsToUse: string[] = data.selectedModels;
    let fallbackModels: string[] | null = null;

    if (data.modelMode === "auto_free") {
      const freeModels = await getFreeModels();
      const shuffled = [...freeModels].sort(() => Math.random() - 0.5);
      modelsToUse = shuffled.length > 0 ? [shuffled[0].id] : [];
      fallbackModels = shuffled.slice(1).map((m) => m.id);

      if (modelsToUse.length === 0) {
        return NextResponse.json(
          { error: "No free models available. Try again later." },
          { status: 400 }
        );
      }
    }

    // Create prompt_run
    const admin = createAdminClient();
    const { data: run, error: runError } = await supabase
      .from("prompt_runs")
      .insert({
        user_id: user.id,
        prompt_id: data.promptId,
        prompt_version_id: data.promptVersionId,
        variable_values: data.variableValues,
        status: "running",
      })
      .select("id")
      .single();

    if (runError || !run) {
      return NextResponse.json(
        { error: "Failed to create run" },
        { status: 500 }
      );
    }

    // Create model_responses for each selected model
    const responses: Array<{ responseId: string; modelId: string }> = [];

    for (const modelId of modelsToUse) {
      const { data: mr, error: mrError } = await supabase
        .from("model_responses")
        .insert({
          run_id: run.id,
          model_id: modelId,
          status: "streaming",
        })
        .select("id")
        .single();

      if (!mrError && mr) {
        responses.push({ responseId: mr.id, modelId });
      }
    }

    if (responses.length === 0) {
      await admin
        .from("prompt_runs")
        .update({ status: "failed" })
        .eq("id", run.id);

      return NextResponse.json(
        { error: "Failed to create model responses. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      runId: run.id,
      responses,
      resolvedSystem,
      resolvedUser,
      temperature: data.temperature,
      maxTokens: data.maxTokens,
      modelMode: data.modelMode,
      fallbackModels,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
