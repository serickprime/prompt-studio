"use client";

interface MetricsBarProps {
  ttftMs: number;
  latencyMs: number;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
}

export function MetricsBar({
  ttftMs,
  latencyMs,
  tokensInput,
  tokensOutput,
  costUsd,
}: MetricsBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-muted/30 px-3 py-1.5 text-[10px] font-mono text-muted-foreground">
      <span>TTFT {(ttftMs / 1000).toFixed(1)}s</span>
      <span>Total {(latencyMs / 1000).toFixed(1)}s</span>
      <span>{tokensInput} in</span>
      <span>{tokensOutput} out</span>
      <span>
        $
        {costUsd < 0.001
          ? costUsd.toFixed(6)
          : costUsd.toFixed(4)}
      </span>
    </div>
  );
}
