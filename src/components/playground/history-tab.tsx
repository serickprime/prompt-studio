"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Check,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { listPromptRuns } from "@/lib/prompts/actions";

interface ModelResponse {
  id: string;
  model_id: string;
  resolved_model_id: string | null;
  response_text: string;
  tokens_input: number;
  tokens_output: number;
  latency_ms: number;
  ttft_ms: number;
  cost_usd: number;
  status: string;
  error_message: string | null;
}

interface PromptRun {
  id: string;
  created_at: string;
  status: string;
  variable_values: Record<string, string>;
  model_responses: ModelResponse[];
  prompt_versions: {
    version_number: number;
    model_mode: string;
    temperature: number;
    max_tokens: number;
  };
}

interface HistoryTabProps {
  promptId: string;
}

export function HistoryTab({ promptId }: HistoryTabProps) {
  const [runs, setRuns] = useState<PromptRun[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRun, setExpandedRun] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchRuns = useCallback(
    async (offset: number, append: boolean) => {
      if (offset === 0) setLoading(true);
      else setLoadingMore(true);

      const result = await listPromptRuns(promptId, offset);
      if (result.error) {
        setError(result.error);
      } else {
        setRuns((prev) =>
          append ? [...prev, ...result.runs] : result.runs
        );
        setTotal(result.total);
      }
      setLoading(false);
      setLoadingMore(false);
    },
    [promptId]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const result = await listPromptRuns(promptId, 0);
      if (!cancelled) {
        if (result.error) {
          setError(result.error);
        } else {
          setRuns(result.runs);
          setTotal(result.total);
        }
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [promptId]);

  function handleCopy(text: string, id: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }

  function formatTime(ms: number) {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        Loading runs...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 py-8 text-center">
        <p className="text-xs text-destructive">{error}</p>
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border py-12 text-center">
        <Clock className="mx-auto h-5 w-5 text-muted-foreground/40 mb-2" />
        <p className="text-xs text-muted-foreground">No runs yet</p>
        <p className="text-[10px] text-muted-foreground/60 mt-1">
          Run this prompt to see history here
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {runs.map((run) => {
        const isExpanded = expandedRun === run.id;
        const version = run.prompt_versions;

        return (
          <div
            key={run.id}
            className="rounded-md border border-border overflow-hidden"
          >
            {/* Run header */}
            <button
              type="button"
              onClick={() =>
                setExpandedRun(isExpanded ? null : run.id)
              }
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/50 transition-colors"
            >
              {isExpanded ? (
                <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
              )}
              <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                {new Date(run.created_at).toLocaleString()}
              </span>
              <span className="text-[10px] rounded bg-muted px-1.5 py-0.5 font-mono shrink-0">
                v{version.version_number}
              </span>
              <span
                className={`text-[10px] rounded px-1.5 py-0.5 shrink-0 ${
                  version.model_mode === "auto_free"
                    ? "bg-green-500/10 text-green-500"
                    : "bg-blue-500/10 text-blue-500"
                }`}
              >
                {version.model_mode === "auto_free" ? "Auto Free" : "Manual"}
              </span>
              <span
                className={`text-[10px] rounded px-1.5 py-0.5 shrink-0 ${
                  run.status === "completed"
                    ? "bg-green-500/10 text-green-500"
                    : run.status === "failed"
                      ? "bg-destructive/10 text-destructive"
                      : "bg-yellow-500/10 text-yellow-500"
                }`}
              >
                {run.status}
              </span>
              <div className="flex-1" />
              <span className="text-[10px] text-muted-foreground shrink-0">
                {run.model_responses.length} model
                {run.model_responses.length !== 1 ? "s" : ""}
              </span>
            </button>

            {/* Expanded content */}
            {isExpanded && (
              <div className="border-t border-border bg-muted/20 px-3 py-3 space-y-3">
                {/* Run params */}
                <div className="flex flex-wrap gap-3 text-[10px] text-muted-foreground">
                  <span>
                    Temp: {version.temperature}
                  </span>
                  <span>
                    Max tokens: {version.max_tokens}
                  </span>
                </div>

                {/* Models used */}
                <div className="space-y-1.5">
                  {run.model_responses.map((resp) => (
                    <div
                      key={resp.id}
                      className="rounded border border-border bg-background p-3 space-y-2"
                    >
                      {/* Response header */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium font-mono">
                          {resp.resolved_model_id ?? resp.model_id}
                        </span>
                        <span
                          className={`text-[10px] rounded px-1.5 py-0.5 ${
                            resp.status === "completed"
                              ? "bg-green-500/10 text-green-500"
                              : resp.status === "error"
                                ? "bg-destructive/10 text-destructive"
                                : "bg-yellow-500/10 text-yellow-500"
                          }`}
                        >
                          {resp.status}
                        </span>
                        {resp.latency_ms > 0 && (
                          <span className="text-[10px] text-muted-foreground">
                            {formatTime(resp.latency_ms)}
                          </span>
                        )}
                        {resp.tokens_input > 0 && (
                          <span className="text-[10px] text-muted-foreground">
                            {resp.tokens_input}in / {resp.tokens_output}out
                          </span>
                        )}
                        {resp.cost_usd > 0 && (
                          <span className="text-[10px] text-muted-foreground">
                            ${resp.cost_usd.toFixed(6)}
                          </span>
                        )}
                        <div className="flex-1" />
                        {resp.response_text && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              handleCopy(resp.response_text, resp.id)
                            }
                          >
                            {copiedId === resp.id ? (
                              <Check className="h-3 w-3 text-green-500" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </Button>
                        )}
                      </div>

                      {/* Response text */}
                      {resp.response_text && (
                        <pre className="text-xs text-foreground whitespace-pre-wrap break-words font-sans max-h-[300px] overflow-y-auto">
                          {resp.response_text}
                        </pre>
                      )}

                      {/* Error */}
                      {resp.status === "error" && resp.error_message && (
                        <div className="flex items-start gap-1.5 text-xs text-destructive">
                          <AlertCircle className="h-3 w-3 mt-0.5 shrink-0" />
                          <span>{resp.error_message}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Load more */}
      {runs.length < total && (
        <div className="text-center pt-2">
          <Button
            variant="outline"
            size="xs"
            onClick={() => fetchRuns(runs.length, true)}
            disabled={loadingMore}
          >
            {loadingMore ? (
              <Loader2 className="h-3 w-3 animate-spin mr-1" />
            ) : null}
            Load more ({runs.length} / {total})
          </Button>
        </div>
      )}
    </div>
  );
}
