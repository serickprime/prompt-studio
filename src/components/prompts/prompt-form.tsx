"use client";

import { useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PromptEditor } from "@/components/playground/prompt-editor";
import { VariableFields } from "@/components/playground/variable-fields";
import { ModelSelector } from "@/components/playground/model-selector";
import { ParameterControls } from "@/components/playground/parameter-controls";
import { createPromptWithVersion } from "@/lib/prompts/actions";
import { extractVariables } from "@/lib/prompts/variables";

type ModelMode = "auto_free" | "manual";

export function PromptForm() {
  const router = useRouter();

  // Basic info
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  // Prompt content
  const [systemPrompt, setSystemPrompt] = useState("");
  const [userPrompt, setUserPrompt] = useState("");

  // Models
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [modelMode, setModelMode] = useState<ModelMode>("auto_free");

  // Parameters
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(4096);

  // UI state
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);

  const detectedVars = useMemo(
    () =>
      [
        ...new Set([
          ...extractVariables(systemPrompt),
          ...extractVariables(userPrompt),
        ]),
      ].map((name) => ({ name, default: "" })),
    [systemPrompt, userPrompt]
  );

  const [variableValues, setVariableValues] = useState<Record<string, string>>(
    {}
  );

  const handleVariableChange = useCallback((name: string, value: string) => {
    setVariableValues((prev) => ({ ...prev, [name]: value }));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrors({});

    const result = await createPromptWithVersion({
      title,
      description: description || undefined,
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

    if (result.error) {
      setErrors(result.error);
      setLoading(false);
      return;
    }

    router.push(`/prompts/${result.promptId}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-w-2xl">
      {/* Basic info */}
      <div className="space-y-1.5">
        <Label htmlFor="title" className="text-xs font-medium">
          Title
        </Label>
        <Input
          id="title"
          placeholder="e.g., Customer Support Classifier"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="h-9 text-sm"
          autoFocus
        />
        {errors.title && (
          <p className="text-xs text-destructive">{errors.title[0]}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="description" className="text-xs font-medium">
          Description <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="description"
          placeholder="What does this prompt do?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="h-9 text-sm"
        />
        {errors.description && (
          <p className="text-xs text-destructive">{errors.description[0]}</p>
        )}
      </div>

      {/* Prompt editors */}
      <div className="space-y-1.5">
        <PromptEditor
          label="System Prompt"
          value={systemPrompt}
          onChange={setSystemPrompt}
          placeholder="You are a helpful assistant..."
        />
      </div>

      <div className="space-y-1.5">
        <PromptEditor
          label="User Prompt"
          value={userPrompt}
          onChange={setUserPrompt}
          placeholder="Write your prompt here. Use {{variable}} for dynamic values..."
        />
        {errors.userPrompt && (
          <p className="text-xs text-destructive">{errors.userPrompt[0]}</p>
        )}
      </div>

      {/* Variables */}
      <VariableFields
        variables={detectedVars}
        values={variableValues}
        onChange={handleVariableChange}
      />

      {/* Model mode toggle */}
      <div className="space-y-1.5">
        <Label className="text-xs font-medium">Model Selection Mode</Label>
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
            ? "Sends to free models automatically. No model selection needed below."
            : "Choose up to 4 models to compare side-by-side."}
        </p>
      </div>

      {/* Model selector — only show in manual mode */}
      {modelMode === "manual" && (
        <ModelSelector
          selected={selectedModels}
          onChange={setSelectedModels}
        />
      )}

      {/* Parameters */}
      <ParameterControls
        temperature={temperature}
        maxTokens={maxTokens}
        onTemperatureChange={setTemperature}
        onMaxTokensChange={setMaxTokens}
      />

      {errors._form && (
        <p className="text-xs text-destructive">{errors._form[0]}</p>
      )}

      <div className="flex gap-2 pt-2">
        <Button
          type="submit"
          size="sm"
          disabled={loading || !title.trim() || !userPrompt.trim()}
        >
          {loading ? "Creating..." : "Create Prompt"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
