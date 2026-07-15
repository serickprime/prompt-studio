"use client";

import { useState, useEffect, useCallback } from "react";
import { Copy, Check, ExternalLink, RotateCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  getApiKeyHint,
  saveApiKey,
  removeApiKey,
  testApiKey,
  testConnection,
} from "@/lib/secrets/actions";

const ENCRYPT_CMD = 'node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"';

interface SetupStatus {
  supabaseConnected: boolean;
  encryptionKeyConfigured: boolean;
  openRouterKeySaved: boolean;
}

interface SettingsFormProps {
  email: string;
  setupStatus: SetupStatus;
}

type KeyStatus = "loading" | "none" | "saved";

export function SettingsForm({ email, setupStatus }: SettingsFormProps) {
  const [apiKey, setApiKey] = useState("");
  const [keyHint, setKeyHint] = useState<string | null>(null);
  const [keyStatus, setKeyStatus] = useState<KeyStatus>("loading");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    getApiKeyHint().then((hint) => {
      setKeyHint(hint);
      setKeyStatus(hint ? "saved" : "none");
    });
  }, []);

  function clearMsg() {
    setTimeout(() => setMessage(null), 4000);
  }

  async function handleSaveKey() {
    setSaving(true);
    setMessage(null);
    const result = await saveApiKey(apiKey);
    setSaving(false);
    if (!result.ok) {
      setMessage({ type: "error", text: result.error ?? "Failed to save key" });
      clearMsg();
      return;
    }
    setKeyHint(result.hint ?? apiKey.slice(-4));
    setKeyStatus("saved");
    setApiKey("");
    setMessage({ type: "success", text: "API key saved successfully" });
    clearMsg();
  }

  async function handleTestKey() {
    if (!apiKey) return;
    setTesting(true);
    setMessage(null);
    const result = await testApiKey(apiKey);
    setTesting(false);
    if (result.ok) {
      setMessage({ type: "success", text: "Key is valid" });
    } else {
      setMessage({ type: "error", text: result.error ?? "Invalid key" });
    }
    clearMsg();
  }

  async function handleRemoveKey() {
    setRemoving(true);
    setMessage(null);
    const result = await removeApiKey();
    setRemoving(false);
    if (!result.ok) {
      setMessage({ type: "error", text: result.error ?? "Failed to remove key" });
      clearMsg();
      return;
    }
    setKeyHint(null);
    setKeyStatus("none");
    setMessage({ type: "success", text: "API key removed" });
    clearMsg();
  }

  const handleCopyCommand = useCallback(() => {
    navigator.clipboard.writeText(ENCRYPT_CMD).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, []);

  async function handleTestConnection() {
    setTestingConnection(true);
    setConnectionResult(null);
    const result = await testConnection();
    setTestingConnection(false);
    if (result.ok) {
      setConnectionResult({ ok: true, text: "Connection successful" });
    } else {
      setConnectionResult({
        ok: false,
        text: result.error ?? "Connection failed",
      });
    }
    setTimeout(() => setConnectionResult(null), 4000);
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg">
      {/* Profile */}
      <section className="space-y-3">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Profile
        </h2>
        <div className="space-y-1.5">
          <Label className="text-xs">Email</Label>
          <Input value={email} disabled className="h-9 text-sm bg-muted" />
        </div>
      </section>

      {/* OpenRouter Setup */}
      <section className="space-y-3">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          OpenRouter Setup
        </h2>

        {/* Info block */}
        <div className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
          <p className="text-xs text-muted-foreground">
            Two keys are needed for generation to work:
          </p>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-foreground">
              1. OpenRouter API Key
            </p>
            <p className="text-xs text-muted-foreground">
              Created on the OpenRouter website. Usually starts with{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                sk-or-v1-
              </code>
              . Paste it in the field below.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-foreground">
              2. Encryption Key
            </p>
            <p className="text-xs text-muted-foreground">
              Created locally, stored in{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                .env.local
              </code>
              . Used only to encrypt the OpenRouter API Key.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              Generate a new encryption key:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-muted border border-border px-2 py-1.5 font-mono text-[10px] text-muted-foreground">
                {ENCRYPT_CMD}
              </code>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={handleCopyCommand}
                title="Copy command"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-green-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Paste the result into{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                OPENROUTER_ENCRYPTION_KEY=...
              </code>{" "}
              in{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                .env.local
              </code>
              , then restart the server.
            </p>
          </div>
        </div>

        {/* Encryption key warning */}
        {!setupStatus.encryptionKeyConfigured && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
            <p className="text-xs text-destructive">
              Encryption key is not configured correctly. Generate a new key and
              add it to{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                .env.local
              </code>
              .
            </p>
          </div>
        )}

        {/* API Key input */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-medium">OpenRouter API Key</Label>
            <a
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
            >
              Get OpenRouter key
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>

          {keyStatus === "loading" && (
            <p className="text-xs text-muted-foreground">Loading...</p>
          )}

          {keyStatus === "saved" && (
            <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
              <span className="text-xs text-muted-foreground">Saved:</span>
              <span className="font-mono text-xs">sk-or-...{keyHint}</span>
              <div className="flex-1" />
              <Button
                variant="destructive"
                size="xs"
                onClick={handleRemoveKey}
                disabled={removing}
              >
                {removing ? "Removing..." : "Remove"}
              </Button>
            </div>
          )}

          {(keyStatus === "none" || keyStatus === "saved") && (
            <div className="flex gap-2">
              <Input
                type="password"
                placeholder="sk-or-..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="h-9 text-sm flex-1"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={handleTestKey}
                disabled={!apiKey || testing}
              >
                {testing ? "Testing..." : "Test key"}
              </Button>
              <Button
                size="sm"
                className="h-9"
                onClick={handleSaveKey}
                disabled={!apiKey || saving}
              >
                {saving
                  ? "Saving..."
                  : keyStatus === "saved"
                    ? "Replace"
                    : "Save"}
              </Button>
            </div>
          )}

          {message && (
            <p
              className={`text-xs ${
                message.type === "error" ? "text-destructive" : "text-green-400"
              }`}
            >
              {message.text}
            </p>
          )}
        </div>

        {/* Test connection */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="xs"
            onClick={handleTestConnection}
            disabled={testingConnection || !setupStatus.openRouterKeySaved}
          >
            <RotateCw
              className={`h-3 w-3 ${testingConnection ? "animate-spin" : ""}`}
            />
            {testingConnection ? "Testing..." : "Test connection"}
          </Button>
          {connectionResult && (
            <span
              className={`text-xs ${
                connectionResult.ok ? "text-green-400" : "text-destructive"
              }`}
            >
              {connectionResult.text}
            </span>
          )}
        </div>
      </section>

      {/* Setup Status */}
      <section className="space-y-3">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Setup Status
        </h2>
        <div className="flex flex-col gap-1.5">
          <StatusRow
            label="Supabase connected"
            ok={setupStatus.supabaseConnected}
          />
          <StatusRow
            label="Encryption key configured"
            ok={setupStatus.encryptionKeyConfigured}
          />
          <StatusRow
            label="OpenRouter key saved"
            ok={setupStatus.openRouterKeySaved}
          />
        </div>
      </section>
    </div>
  );
}

function StatusRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          ok ? "bg-green-400" : "bg-muted-foreground/40"
        }`}
      />
      <span className={ok ? "text-foreground" : "text-muted-foreground"}>
        {label}
      </span>
    </div>
  );
}
