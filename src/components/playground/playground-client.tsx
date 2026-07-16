"use client";

import { useState, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Save, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PromptEditor } from "@/components/playground/prompt-editor";
import { VariableFields } from "@/components/playground/variable-fields";
import { ModelSelector } from "@/components/playground/model-selector";
import { ParameterControls } from "@/components/playground/parameter-controls";
import { ResponsePanel } from "@/components/playground/response-panel";
import type { ResponseStatus } from "@/components/playground/response-panel";
import { extractVariables } from "@/lib/prompts/variables";
import { savePromptVersion } from "@/lib/prompts/actions";

interface Prompt {
  id: string;
  title: string;
  description: string | null;
  created_at: string;
}

interface PromptVersion {
  id: string;
  prompt_id: string;
  version_number: number;
  system_prompt: string | null;
  user_prompt: string;
  variables: Array<{ name: string; default: string }>;
  selected_models: string[];
  model_mode: "auto_free" | "manual";
  temperature: number;
  max_tokens: number;
}

interface PlaygroundClientProps {
  prompt: Prompt;
  version: PromptVersion | null;
  onRunComplete?: () => void;
}

interface ResponseState {
  responseId: string;
  modelId: string;
  status: ResponseStatus;
  text: string;
  errorMessage: string | null;
  ttftMs: number;
  latencyMs: number;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
}

type ModelMode = "auto_free" | "manual";

export function PlaygroundClient({ prompt, version, onRunComplete }: PlaygroundClientProps) {
  const router = useRouter();
  const [systemPrompt, setSystemPrompt] = useState(version?.system_prompt ?? "");
  const [userPrompt, setUserPrompt] = useState(version?.user_prompt ?? "");
  const [selectedModels, setSelectedModels] = useState<string[]>(
    version?.selected_models ?? []
  );
  const [modelMode, setModelMode] = useState<ModelMode>(
    version?.model_mode ?? "auto_free"
  );
  const [temperature, setTemperature] = useState(version?.temperature ?? 0.7);
  const [maxTokens, setMaxTokens] = useState(version?.max_tokens ?? 4096);
  const [variableValues, setVariableValues] = useState<Record<string, string>>(
    () => {
      const initial: Record<string, string> = {};
      version?.variables?.forEach((v) => {
        initial[v.name] = v.default;
      });
      return initial;
    }
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Run state
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [responses, setResponses] = useState<ResponseState[]>([]);
  const abortControllersRef = useRef<AbortController[]>([]);

  const detectedVars = useMemo(
    () =>
      [
        ...new Set([
          ...extractVariables(systemPrompt),
          ...extractVariables(userPrompt),
        ]),
      ].map((name) => ({
        name,
        default:
          version?.variables?.find((v) => v.name === name)?.default ?? "",
      })),
    [systemPrompt, userPrompt, version]
  );

  const handleVariableChange = useCallback((name: string, value: string) => {
    setVariableValues((prev) => ({ ...prev, [name]: value }));
  }, []);

  async function handleSave() {
    setSaving(true);
    setSaveError(null);

    const result = await savePromptVersion({
      promptId: prompt.id,
      systemPrompt: systemPrompt || undefined,
      userPrompt,
      variables: detectedVars.map((v) => ({
        name: v.name,
        default: variableValues[v.name] ?? v.default,
      })),
      selectedModels,
      modelMode,
      temperature,
      maxTokens,
    });

    setSaving(false);

    if (result.error) {
      const msg =
        typeof result.error === "object" && "_form" in result.error
          ? (result.error._form as string[])?.[0]
          : "Failed to save";
      setSaveError(msg ?? "Failed to save");
      return;
    }

    router.refresh();
  }

  async function handleRun() {
    if (running) return;
    setRunning(true);
    setRunError(null);
    setResponses([]);

    const safeTemperature = Number.isFinite(temperature) ? temperature : 0.7;
    const safeMaxTokens = Number.isFinite(maxTokens) && maxTokens >= 1 ? Math.floor(maxTokens) : 4096;

    try {
      const runRes = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptId: prompt.id,
          promptVersionId: version?.id,
          systemPrompt: systemPrompt || undefined,
          userPrompt,
          variables: detectedVars,
          variableValues,
          selectedModels,
          modelMode,
          temperature: safeTemperature,
          maxTokens: safeMaxTokens,
        }),
      });

      if (!runRes.ok) {
        const text = await runRes.text().catch(() => "");
        let msg = "Failed to start run";
        if (text) {
          try {
            const err = JSON.parse(text);
            msg = err.error ?? msg;
          } catch {
            msg = text.slice(0, 200) || msg;
          }
        }
        throw new Error(msg);
      }

      const runText = await runRes.text();
      let runData: {
        runId: string;
        responses: Array<{ responseId: string; modelId: string }>;
        resolvedSystem?: string;
        resolvedUser: string;
        temperature: number;
        maxTokens: number;
        modelMode: string;
        fallbackModels?: string[];
      };
      try {
        runData = JSON.parse(runText);
      } catch {
        throw new Error("Invalid response from server. Please try again.");
      }

      // 2. Initialize response panels
      const initialResponses: ResponseState[] = runData.responses.map(
        (r: { responseId: string; modelId: string }) => ({
          responseId: r.responseId,
          modelId: r.modelId,
          status: "waiting" as ResponseStatus,
          text: "",
          errorMessage: null,
          ttftMs: 0,
          latencyMs: 0,
          tokensInput: 0,
          tokensOutput: 0,
          costUsd: 0,
        })
      );
      setResponses(initialResponses);

      // 3. Start streaming for each model
      const controllers: AbortController[] = [];

      const streamPromises = runData.responses.map(
        async (
          r: { responseId: string; modelId: string },
          index: number
        ) => {
          const controller = new AbortController();
          controllers.push(controller);

          // Mark as streaming
          setResponses((prev) =>
            prev.map((p, i) =>
              i === index ? { ...p, status: "streaming" } : p
            )
          );

          try {
            const streamRes = await fetch(
              `/api/runs/${runData.runId}/responses/${r.responseId}/stream`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  systemPrompt: runData.resolvedSystem,
                  userPrompt: runData.resolvedUser,
                  temperature: runData.temperature,
                  maxTokens: runData.maxTokens,
                  fallbackModels: runData.fallbackModels ?? [],
                }),
                signal: controller.signal,
              }
            );

            if (!streamRes.ok) {
              let errMsg = "Stream request failed";
              const errText = await streamRes.text().catch(() => "");
              if (errText) {
                try {
                  const errJson = JSON.parse(errText) as { error?: string };
                  errMsg = errJson.error ?? errMsg;
                } catch {
                  errMsg = errText.slice(0, 200) || errMsg;
                }
              }
              setResponses((prev) =>
                prev.map((p, i) =>
                  i === index
                    ? { ...p, status: "error", errorMessage: errMsg }
                    : p
                )
              );
              return;
            }

            const contentType = streamRes.headers.get("content-type") ?? "";
            if (!contentType.includes("text/event-stream") && !contentType.includes("text/plain") && !contentType.includes("application/octet-stream")) {
              const errText = await streamRes.text().catch(() => "");
              let errMsg = "Unexpected response from server";
              if (errText) {
                try {
                  const errJson = JSON.parse(errText) as { error?: string };
                  errMsg = errJson.error ?? errMsg;
                } catch {
                  errMsg = errText.slice(0, 200) || errMsg;
                }
              }
              setResponses((prev) =>
                prev.map((p, i) =>
                  i === index
                    ? { ...p, status: "error", errorMessage: errMsg }
                    : p
                )
              );
              return;
            }

            const reader = streamRes.body?.getReader();
            if (!reader) throw new Error("No stream reader");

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

                if (trimmed.startsWith("data: ")) {
                  const payload = trimmed.slice(6);
                  try {
                    const event = JSON.parse(payload) as {
                      type: string;
                      content?: string;
                      message?: string;
                      promptTokens?: number;
                      completionTokens?: number;
                      totalTokens?: number;
                      cost?: number;
                      latencyMs?: number;
                      ttftMs?: number;
                    };

                    if (event.type === "token" && event.content) {
                      setResponses((prev) =>
                        prev.map((p, i) =>
                          i === index
                            ? { ...p, text: p.text + event.content }
                            : p
                        )
                      );
                    }

                    if (event.type === "usage") {
                      setResponses((prev) =>
                        prev.map((p, i) =>
                          i === index
                            ? {
                                ...p,
                                tokensInput: event.promptTokens ?? 0,
                                tokensOutput: event.completionTokens ?? 0,
                                costUsd: event.cost ?? 0,
                                latencyMs: event.latencyMs ?? 0,
                                ttftMs: event.ttftMs ?? 0,
                              }
                            : p
                        )
                      );
                    }

                    if (event.type === "completed") {
                      setResponses((prev) =>
                        prev.map((p, i) =>
                          i === index ? { ...p, status: "completed" } : p
                        )
                      );
                    }

                    if (event.type === "error") {
                      setResponses((prev) =>
                        prev.map((p, i) =>
                          i === index
                            ? {
                                ...p,
                                status: "error",
                                errorMessage:
                                  event.message ?? "An error occurred",
                              }
                            : p
                        )
                      );
                    }
                  } catch {
                    // Skip malformed JSON
                  }
                }
              }
            }
          } catch (err: unknown) {
            if (err instanceof Error && err.name === "AbortError") {
              setResponses((prev) =>
                prev.map((p, i) =>
                  i === index
                    ? {
                        ...p,
                        status: "error",
                        errorMessage: "Generation cancelled",
                      }
                    : p
                )
              );
              return;
            }
            setResponses((prev) =>
              prev.map((p, i) =>
                i === index
                  ? {
                      ...p,
                      status: "error",
                      errorMessage:
                        err instanceof Error
                          ? err.message
                          : "Stream failed",
                    }
                  : p
              )
            );
          }
        }
      );

      abortControllersRef.current = controllers;
      await Promise.allSettled(streamPromises);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to start run";
      setRunError(msg);
      setResponses((prev) => {
        if (prev.length === 0) return prev;
        return prev.map((p) =>
          p.status === "waiting"
            ? { ...p, status: "error", errorMessage: msg }
            : p
        );
      });
    } finally {
      setRunning(false);
      abortControllersRef.current = [];
      onRunComplete?.();
    }
  }

  function handleStopAll() {
    abortControllersRef.current.forEach((c) => c.abort());
    abortControllersRef.current = [];
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6 lg:flex-row h-full">
      {/* Left column — Editors */}
      <div className="flex flex-col gap-4 lg:w-[420px] shrink-0">
        <PromptEditor
          label="System Prompt"
          value={systemPrompt}
          onChange={setSystemPrompt}
          placeholder="You are a helpful assistant..."
        />
        <PromptEditor
          label="User Prompt"
          value={userPrompt}
          onChange={setUserPrompt}
          placeholder="Write your prompt here. Use {{variable}} for dynamic values..."
        />
        <VariableFields
          variables={detectedVars}
          values={variableValues}
          onChange={handleVariableChange}
        />

        {/* Model mode toggle */}
        <div className="space-y-1.5">
          <div className="flex gap-1 rounded-md bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setModelMode("auto_free")}
              className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                modelMode === "auto_free"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Auto Free
            </button>
            <button
              type="button"
              onClick={() => setModelMode("manual")}
              className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                modelMode === "manual"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Manual Selection
            </button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            {modelMode === "auto_free"
              ? "Sends to free models automatically. No selection needed."
              : "Choose up to 4 models to compare side-by-side."}
          </p>
        </div>

        {/* Model selector — only in manual mode */}
        {modelMode === "manual" && (
          <ModelSelector
            selected={selectedModels}
            onChange={setSelectedModels}
          />
        )}

        <ParameterControls
          temperature={temperature}
          maxTokens={maxTokens}
          onTemperatureChange={setTemperature}
          onMaxTokensChange={setMaxTokens}
        />

        <div className="flex gap-2 pt-2">
          {running ? (
            <Button
              size="sm"
              variant="destructive"
              onClick={handleStopAll}
            >
              <Square className="h-3.5 w-3.5" />
              Stop all
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={handleRun}
              disabled={
                !userPrompt.trim() ||
                (modelMode === "manual" && selectedModels.length === 0) ||
                !version?.id
              }
            >
              <Play className="h-3.5 w-3.5" />
              Run
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={handleSave}
            disabled={
              saving ||
              !userPrompt.trim() ||
              (modelMode === "manual" && selectedModels.length === 0)
            }
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => router.push("/dashboard")}
          >
            Back
          </Button>
        </div>

        {saveError && (
          <p className="text-xs text-destructive">{saveError}</p>
        )}

        <div className="text-[10px] text-muted-foreground font-mono">
          {version ? `v${version.version_number}` : "New prompt"} ·{" "}
          {detectedVars.length} variable
          {detectedVars.length !== 1 ? "s" : ""} ·{" "}
          {modelMode === "auto_free"
            ? "auto free"
            : `${selectedModels.length} model${selectedModels.length !== 1 ? "s" : ""}`}
        </div>
      </div>

      {/* Right column — Responses */}
      <div className="flex-1 flex flex-col gap-3 overflow-y-auto">
        {runError && (
          <div className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {runError}
          </div>
        )}
        {responses.length === 0 && !runError && (
          <div className="flex-1 flex flex-col items-center justify-center rounded-md border border-border border-dashed py-20">
            <p className="text-sm text-muted-foreground">
              Responses will appear here
            </p>
            <p className="mt-1 text-xs text-muted-foreground/60">
              {modelMode === "auto_free"
                ? "Write a prompt and click Run"
                : "Select models, write a prompt, and click Run"}
            </p>
          </div>
        )}
        {responses.map((r) => (
          <ResponsePanel
            key={r.responseId}
            modelId={r.modelId}
            status={r.status}
            text={r.text}
            errorMessage={r.errorMessage}
            ttftMs={r.ttftMs}
            latencyMs={r.latencyMs}
            tokensInput={r.tokensInput}
            tokensOutput={r.tokensOutput}
            costUsd={r.costUsd}
          />
        ))}
      </div>
    </div>
  );
}
