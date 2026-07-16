"use client";

import { MarkdownRenderer } from "./markdown-renderer";
import { MetricsBar } from "./metrics-bar";

export type ResponseStatus = "waiting" | "streaming" | "completed" | "error";

interface ResponsePanelProps {
  modelId: string;
  status: ResponseStatus;
  text: string;
  errorMessage?: string | null;
  ttftMs: number;
  latencyMs: number;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
}

const MODEL_COLORS: Record<string, string> = {
  openai: "border-l-green-500",
  anthropic: "border-l-orange-500",
  google: "border-l-blue-500",
  mistralai: "border-l-pink-500",
};

function getProviderColor(modelId: string): string {
  const provider = modelId.split("/")[0] ?? "";
  return MODEL_COLORS[provider] ?? "border-l-muted-foreground";
}

function getProviderDotColor(modelId: string): string {
  const provider = modelId.split("/")[0] ?? "";
  const colors: Record<string, string> = {
    openai: "bg-green-500",
    anthropic: "bg-orange-500",
    google: "bg-blue-500",
    mistralai: "bg-pink-500",
  };
  return colors[provider] ?? "bg-muted-foreground";
}

export function ResponsePanel({
  modelId,
  status,
  text,
  errorMessage,
  ttftMs,
  latencyMs,
  tokensInput,
  tokensOutput,
  costUsd,
}: ResponsePanelProps) {
  return (
    <div
      className={`flex flex-col border-l-2 bg-background ${getProviderColor(modelId)}`}
    >
      {/* Model badge */}
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
        <span
          className={`h-2 w-2 rounded-full ${getProviderDotColor(modelId)} ${
            status === "streaming" ? "animate-pulse" : ""
          }`}
        />
        <span className="font-mono text-xs text-foreground">{modelId}</span>
        <span className="text-[10px] text-muted-foreground ml-auto">
          {status === "waiting" && "Waiting..."}
          {status === "streaming" && "Streaming..."}
          {status === "completed" && "Completed"}
          {status === "error" && "Error"}
        </span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 min-h-[80px] max-h-[400px]">
        {status === "waiting" && (
          <p className="text-xs text-muted-foreground/50 italic">
            Waiting to start...
          </p>
        )}
        {status === "error" && !text && (
          <p className="text-xs text-destructive">
            {errorMessage ?? "An error occurred"}
          </p>
        )}
        {status === "error" && text && (
          <>
            <MarkdownRenderer content={text} />
            <p className="text-xs text-destructive mt-2">
              {errorMessage ?? "Generation stopped"}
            </p>
          </>
        )}
        {(status === "streaming" || status === "completed") && text && (
          <MarkdownRenderer content={text} />
        )}
        {status === "streaming" && !text && (
          <p className="text-xs text-muted-foreground/50 animate-pulse">
            Generating...
          </p>
        )}
      </div>

      {/* Metrics */}
      {status === "completed" && (
        <MetricsBar
          ttftMs={ttftMs}
          latencyMs={latencyMs}
          tokensInput={tokensInput}
          tokensOutput={tokensOutput}
          costUsd={costUsd}
        />
      )}
      {status === "error" && latencyMs > 0 && (
        <MetricsBar
          ttftMs={ttftMs}
          latencyMs={latencyMs}
          tokensInput={tokensInput}
          tokensOutput={tokensOutput}
          costUsd={costUsd}
        />
      )}
    </div>
  );
}
