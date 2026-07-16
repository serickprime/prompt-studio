"use client";

import { useState, useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

interface ModelOption {
  id: string;
  name: string;
  description: string;
  context_length: number;
  pricing: { prompt: string; completion: string };
}

interface ModelSelectorProps {
  selected: string[];
  onChange: (models: string[]) => void;
}

type FilterTab = "all" | "free" | "paid";

export function ModelSelector({ selected, onChange }: ModelSelectorProps) {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  useEffect(() => {
    fetchModels();
  }, []);

  async function fetchModels() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/models");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to load models");
      }
      const text = await res.text();
      let data: { models?: ModelOption[] };
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Invalid response from server");
      }
      setModels(data.models ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load models");
    } finally {
      setLoading(false);
    }
  }

  function toggle(modelId: string) {
    if (selected.includes(modelId)) {
      onChange(selected.filter((m) => m !== modelId));
    } else if (selected.length < 4) {
      onChange([...selected, modelId]);
    }
  }

  function isFree(model: ModelOption): boolean {
    return (
      model.id.endsWith(":free") ||
      (Number(model.pricing.prompt) === 0 &&
        Number(model.pricing.completion) === 0)
    );
  }

  const filtered = models.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.id.toLowerCase().includes(search.toLowerCase());
    if (filterTab === "free") return matchesSearch && isFree(m);
    if (filterTab === "paid") return matchesSearch && !isFree(m);
    return matchesSearch;
  });

  const freeCount = models.filter(isFree).length;
  const paidCount = models.length - freeCount;

  const hasPaidSelected = selected.some((id) => {
    const m = models.find((mo) => mo.id === id);
    return m ? !isFree(m) : false;
  });

  if (loading) {
    return (
      <div className="space-y-2">
        <Label className="text-xs font-medium">Models</Label>
        <p className="text-xs text-muted-foreground">Loading models...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-2">
        <Label className="text-xs font-medium">Models</Label>
        <p className="text-xs text-destructive">{error}</p>
        <button
          onClick={fetchModels}
          className="text-xs text-primary hover:underline"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label className="text-xs font-medium">
        Models <span className="text-muted-foreground">(max 4)</span>
      </Label>

      {/* Filter tabs */}
      <div className="flex gap-1 rounded-md bg-muted p-0.5">
        <button
          type="button"
          onClick={() => setFilterTab("all")}
          className={`flex-1 rounded px-2 py-1 text-[10px] font-medium transition-colors ${
            filterTab === "all"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          All ({models.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterTab("free")}
          className={`flex-1 rounded px-2 py-1 text-[10px] font-medium transition-colors ${
            filterTab === "free"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Free ({freeCount})
        </button>
        <button
          type="button"
          onClick={() => setFilterTab("paid")}
          className={`flex-1 rounded px-2 py-1 text-[10px] font-medium transition-colors ${
            filterTab === "paid"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Paid ({paidCount})
        </button>
      </div>

      <Input
        type="text"
        placeholder="Search models..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="h-8 text-xs"
      />
      <div className="flex flex-col gap-0.5 max-h-[200px] sm:max-h-[240px] overflow-y-auto">
        {filtered.map((model) => {
          const isSelected = selected.includes(model.id);
          const isDisabled = !isSelected && selected.length >= 4;
          const provider = model.id.split("/")[0] ?? "";
          const providerColors: Record<string, string> = {
            openai: "bg-green-500",
            anthropic: "bg-orange-500",
            google: "bg-blue-500",
            mistralai: "bg-pink-500",
          };
          const dotColor = providerColors[provider] ?? "bg-muted-foreground";

          return (
            <label
              key={model.id}
              className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                isDisabled
                  ? "opacity-40 cursor-not-allowed"
                  : isSelected
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted/50"
              }`}
            >
              <input
                type="checkbox"
                checked={isSelected}
                disabled={isDisabled}
                onChange={() => toggle(model.id)}
                className="sr-only"
              />
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${dotColor} ${
                  isSelected ? "opacity-100" : "opacity-30"
                }`}
              />
              <div className="flex flex-col min-w-0 flex-1">
                <span className="truncate font-medium">{model.name}</span>
                <span className="font-mono text-[10px] text-muted-foreground truncate">
                  {model.id}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[10px] text-muted-foreground">
                {isFree(model) && (
                  <span className="rounded bg-green-500/10 px-1 py-0.5 text-green-500 font-medium">
                    Free
                  </span>
                )}
                <span>{(model.context_length / 1000).toFixed(0)}k</span>
                {Number(model.pricing.prompt) > 0 && (
                  <span>
                    ${(Number(model.pricing.prompt) * 1000000).toFixed(2)}/M
                  </span>
                )}
              </div>
            </label>
          );
        })}
        {filtered.length === 0 && models.length === 0 && (
          <p className="text-xs text-destructive py-2">
            OpenRouter returned no compatible models. Check the API response
            format.
          </p>
        )}
        {filtered.length === 0 && models.length > 0 && (
          <p className="text-xs text-muted-foreground py-2">
            No models match your search
          </p>
        )}
      </div>

      {hasPaidSelected && (
        <p className="text-[10px] text-amber-500 mt-1">
          Paid models will use your OpenRouter balance. Charges apply per request.
        </p>
      )}
    </div>
  );
}
