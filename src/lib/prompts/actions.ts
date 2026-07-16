"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  createPromptSchema,
  createPromptWithVersionSchema,
  savePromptVersionSchema,
  type CreatePromptInput,
  type CreatePromptWithVersionInput,
  type SavePromptVersionInput,
} from "@/lib/validations/prompt";

export async function listPrompts() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated", prompts: [] };

  const { data: prompts, error } = await supabase
    .from("prompts")
    .select("*, prompt_versions(version_number)")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) return { error: error.message, prompts: [] };

  const enriched = prompts.map((p) => ({
    ...p,
    versionCount: p.prompt_versions?.length ?? 0,
    latestVersion: Math.max(
      ...(p.prompt_versions?.map(
        (v: { version_number: number }) => v.version_number
      ) ?? [0])
    ),
  }));

  return { error: null, prompts: enriched };
}

export async function getPrompt(promptId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated", prompt: null, version: null };

  const { data: prompt, error: promptError } = await supabase
    .from("prompts")
    .select("*")
    .eq("id", promptId)
    .eq("user_id", user.id)
    .single();

  if (promptError)
    return { error: promptError.message, prompt: null, version: null };

  const { data: version, error: versionError } = await supabase
    .from("prompt_versions")
    .select("*")
    .eq("prompt_id", promptId)
    .order("version_number", { ascending: false })
    .limit(1)
    .single();

  if (versionError) return { error: versionError.message, prompt, version: null };

  return { error: null, prompt, version };
}

export async function createPrompt(input: CreatePromptInput) {
  const parsed = createPromptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.flatten().fieldErrors,
      promptId: null as string | null,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: { _form: ["Not authenticated"] }, promptId: null };

  const { data: prompt, error } = await supabase
    .from("prompts")
    .insert({
      user_id: user.id,
      title: parsed.data.title,
      description: parsed.data.description,
    })
    .select("id")
    .single();

  if (error) return { error: { _form: [error.message] }, promptId: null };

  revalidatePath("/dashboard");
  return { error: null, promptId: prompt.id };
}

export async function createPromptWithVersion(input: CreatePromptWithVersionInput) {
  const parsed = createPromptWithVersionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.flatten().fieldErrors,
      promptId: null as string | null,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: { _form: ["Not authenticated"] }, promptId: null };

  const data = parsed.data;

  const { data: promptId, error } = await supabase.rpc("create_prompt_with_version", {
    p_title: data.title,
    p_description: data.description || null,
    p_system_prompt: data.systemPrompt || null,
    p_user_prompt: data.userPrompt,
    p_variables: data.variables,
    p_selected_models: data.selectedModels,
    p_model_mode: data.modelMode,
    p_temperature: data.temperature,
    p_max_tokens: data.maxTokens,
  });

  if (error) {
    return { error: { _form: [error.message] }, promptId: null };
  }

  revalidatePath("/dashboard");
  return { error: null, promptId: promptId as string };
}

function versionsAreEqual(
  a: {
    system_prompt: string | null;
    user_prompt: string;
    variables: unknown;
    selected_models: unknown;
    model_mode: string;
    temperature: number;
    max_tokens: number;
  },
  b: {
    system_prompt: string | null;
    user_prompt: string;
    variables: unknown;
    selected_models: unknown;
    model_mode: string;
    temperature: number;
    max_tokens: number;
  }
): boolean {
  return (
    (a.system_prompt ?? "") === (b.system_prompt ?? "") &&
    a.user_prompt === b.user_prompt &&
    JSON.stringify(a.variables) === JSON.stringify(b.variables) &&
    JSON.stringify(a.selected_models) === JSON.stringify(b.selected_models) &&
    a.model_mode === b.model_mode &&
    a.temperature === b.temperature &&
    a.max_tokens === b.max_tokens
  );
}

export async function savePromptVersion(input: SavePromptVersionInput) {
  const parsed = savePromptVersionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.flatten().fieldErrors,
      versionId: null as string | null,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: { _form: ["Not authenticated"] }, versionId: null };

  const { data: prompt } = await supabase
    .from("prompts")
    .select("id")
    .eq("id", parsed.data.promptId)
    .eq("user_id", user.id)
    .single();

  if (!prompt)
    return { error: { _form: ["Prompt not found"] }, versionId: null };

  // Get current latest version to compare
  const { data: existing } = await supabase
    .from("prompt_versions")
    .select("*")
    .eq("prompt_id", parsed.data.promptId)
    .order("version_number", { ascending: false })
    .limit(1)
    .single();

  if (existing) {
    const incoming = {
      system_prompt: parsed.data.systemPrompt || null,
      user_prompt: parsed.data.userPrompt,
      variables: parsed.data.variables,
      selected_models: parsed.data.selectedModels,
      model_mode: parsed.data.modelMode,
      temperature: parsed.data.temperature,
      max_tokens: parsed.data.maxTokens,
    };
    if (versionsAreEqual(existing, incoming)) {
      return { error: null, versionId: existing.id };
    }
  }

  const nextVersion = (existing?.version_number ?? 0) + 1;

  const { data: version, error } = await supabase
    .from("prompt_versions")
    .insert({
      prompt_id: parsed.data.promptId,
      version_number: nextVersion,
      system_prompt: parsed.data.systemPrompt,
      user_prompt: parsed.data.userPrompt,
      variables: parsed.data.variables,
      selected_models: parsed.data.selectedModels,
      model_mode: parsed.data.modelMode,
      temperature: parsed.data.temperature,
      max_tokens: parsed.data.maxTokens,
    })
    .select("id")
    .single();

  if (error) return { error: { _form: [error.message] }, versionId: null };

  await supabase
    .from("prompts")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", parsed.data.promptId);

  revalidatePath("/dashboard");
  revalidatePath(`/prompts/${parsed.data.promptId}`);
  return { error: null, versionId: version.id };
}

export async function deletePrompt(promptId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { error } = await supabase
    .from("prompts")
    .delete()
    .eq("id", promptId)
    .eq("user_id", user.id);

  if (error) return { error: error.message };

  revalidatePath("/dashboard");
  return { error: null };
}

// ── History & Versions ──────────────────────────────────────────

export async function listPromptRuns(promptId: string, offset = 0) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated", runs: [], total: 0 };

  const { data: prompt } = await supabase
    .from("prompts")
    .select("id")
    .eq("id", promptId)
    .eq("user_id", user.id)
    .single();

  if (!prompt) return { error: "Prompt not found", runs: [], total: 0 };

  const { count } = await supabase
    .from("prompt_runs")
    .select("*", { count: "exact", head: true })
    .eq("prompt_id", promptId);

  const { data: runs, error } = await supabase
    .from("prompt_runs")
    .select(`
      *,
      model_responses (*),
      prompt_versions!inner(version_number, model_mode, temperature, max_tokens)
    `)
    .eq("prompt_id", promptId)
    .order("created_at", { ascending: false })
    .range(offset, offset + 19);

  if (error) return { error: error.message, runs: [], total: count ?? 0 };

  return { error: null, runs: runs ?? [], total: count ?? 0 };
}

export async function listPromptVersions(promptId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated", versions: [] };

  const { data: prompt } = await supabase
    .from("prompts")
    .select("id")
    .eq("id", promptId)
    .eq("user_id", user.id)
    .single();

  if (!prompt) return { error: "Prompt not found", versions: [] };

  const { data: versions, error } = await supabase
    .from("prompt_versions")
    .select("*")
    .eq("prompt_id", promptId)
    .order("version_number", { ascending: false });

  if (error) return { error: error.message, versions: [] };

  return { error: null, versions: versions ?? [] };
}

export async function restorePromptVersion(
  promptId: string,
  versionId: string
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated", versionId: null };

  const { data: prompt } = await supabase
    .from("prompts")
    .select("id")
    .eq("id", promptId)
    .eq("user_id", user.id)
    .single();

  if (!prompt) return { error: "Prompt not found", versionId: null };

  const { data: source } = await supabase
    .from("prompt_versions")
    .select("*")
    .eq("id", versionId)
    .eq("prompt_id", promptId)
    .single();

  if (!source) return { error: "Version not found", versionId: null };

  const { data: existing } = await supabase
    .from("prompt_versions")
    .select("version_number")
    .eq("prompt_id", promptId)
    .order("version_number", { ascending: false })
    .limit(1);

  const nextVersion = (existing?.[0]?.version_number ?? 0) + 1;

  const { data: restored, error } = await supabase
    .from("prompt_versions")
    .insert({
      prompt_id: promptId,
      version_number: nextVersion,
      system_prompt: source.system_prompt,
      user_prompt: source.user_prompt,
      variables: source.variables,
      selected_models: source.selected_models,
      model_mode: source.model_mode,
      temperature: source.temperature,
      max_tokens: source.max_tokens,
    })
    .select("id")
    .single();

  if (error) return { error: error.message, versionId: null };

  await supabase
    .from("prompts")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", promptId);

  revalidatePath("/dashboard");
  revalidatePath(`/prompts/${promptId}`);
  return { error: null, versionId: restored.id };
}
