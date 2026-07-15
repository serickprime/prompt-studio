"use server";

import "server-only";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptSecret, decryptSecret } from "@/lib/encryption";

export async function getApiKeyHint(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data } = await admin
    .from("user_secrets")
    .select("key_hint")
    .eq("user_id", user.id)
    .eq("secret_type", "openrouter_api_key")
    .single();

  return data?.key_hint ?? null;
}

export async function testApiKey(apiKey: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch("https://openrouter.ai/api/v1/auth/key", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const bodyRec = body as Record<string, unknown>;
      const errObj = bodyRec.error as Record<string, unknown> | undefined;
      const msg =
        (errObj?.message as string) ??
        (bodyRec.message as string) ??
        `Invalid key (HTTP ${response.status})`;
      return { ok: false, error: String(msg) };
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to reach OpenRouter. Check your connection." };
  }
}

export async function saveApiKey(
  apiKey: string
): Promise<{ ok: boolean; error?: string; hint?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not authenticated" };

  // Validate key with OpenRouter first
  const testResult = await testApiKey(apiKey);
  if (!testResult.ok) return { ok: false, error: testResult.error };

  // encryptSecret now returns hex-encoded strings ready for Supabase bytea columns
  const { encryptedValue, iv, authTag } = encryptSecret(apiKey);
  const keyHint = apiKey.slice(-4);

  const admin = createAdminClient();
  const { error } = await admin.from("user_secrets").upsert(
    {
      user_id: user.id,
      encrypted_value: encryptedValue,
      iv,
      auth_tag: authTag,
      secret_type: "openrouter_api_key",
      key_hint: keyHint,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,secret_type" }
  );

  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  return { ok: true, hint: keyHint };
}

export async function removeApiKey(): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not authenticated" };

  const admin = createAdminClient();
  const { error } = await admin
    .from("user_secrets")
    .delete()
    .eq("user_id", user.id)
    .eq("secret_type", "openrouter_api_key");

  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  return { ok: true };
}

export async function getSetupStatus(): Promise<{
  supabaseConnected: boolean;
  encryptionKeyConfigured: boolean;
  openRouterKeySaved: boolean;
}> {
  const result = {
    supabaseConnected: false,
    encryptionKeyConfigured: false,
    openRouterKeySaved: false,
  };

  // Check Supabase
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("profiles").select("id").limit(1);
    result.supabaseConnected = !error;
  } catch {
    result.supabaseConnected = false;
  }

  // Check encryption key
  try {
    const keyBase64 = process.env.OPENROUTER_ENCRYPTION_KEY;
    if (keyBase64) {
      const key = Buffer.from(keyBase64, "base64");
      result.encryptionKeyConfigured = key.length === 32;
    }
  } catch {
    result.encryptionKeyConfigured = false;
  }

  // Check OpenRouter key
  const hint = await getApiKeyHint();
  result.openRouterKeySaved = hint !== null;

  return result;
}

export async function getDecryptedApiKey(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data } = await admin
    .from("user_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("user_id", user.id)
    .eq("secret_type", "openrouter_api_key")
    .single();

  if (!data) return null;

  try {
    return decryptSecret(data.encrypted_value, data.iv, data.auth_tag);
  } catch {
    throw new Error(
      "The encryption key has changed or the saved API key is corrupted. Remove the saved key and add it again."
    );
  }
}

export async function testConnection(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const apiKey = await getDecryptedApiKey();
    if (!apiKey) {
      return { ok: false, error: "No API key saved" };
    }
    return testApiKey(apiKey);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to decrypt API key",
    };
  }
}
