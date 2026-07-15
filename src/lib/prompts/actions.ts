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

  // Atomic: PostgreSQL transaction via RPC. auth.uid() inside SQL — user_id never from client.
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

  // Verify the prompt belongs to this user
  const { data: prompt } = await supabase
    .from("prompts")
    .select("id")
    .eq("id", parsed.data.promptId)
    .eq("user_id", user.id)
    .single();

  if (!prompt)
    return { error: { _form: ["Prompt not found"] }, versionId: null };

  // Get next version number
  const { data: existing } = await supabase
    .from("prompt_versions")
    .select("version_number")
    .eq("prompt_id", parsed.data.promptId)
    .order("version_number", { ascending: false })
    .limit(1);

  const nextVersion = (existing?.[0]?.version_number ?? 0) + 1;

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

  // Touch the prompt's updated_at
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
