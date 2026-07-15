"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ParameterControlsProps {
  temperature: number;
  maxTokens: number;
  onTemperatureChange: (value: number) => void;
  onMaxTokensChange: (value: number) => void;
}

export function ParameterControls({
  temperature,
  maxTokens,
  onTemperatureChange,
  onMaxTokensChange,
}: ParameterControlsProps) {
  return (
    <div className="space-y-2">
      <Label className="text-xs font-medium">Parameters</Label>
      <div className="flex gap-3">
        <div className="flex-1 space-y-1">
          <Label className="text-[10px] text-muted-foreground">Temperature</Label>
          <Input
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value.replace(",", "."));
              onTemperatureChange(Number.isFinite(parsed) ? parsed : 0);
            }}
            className="h-8 font-mono text-xs"
          />
        </div>
        <div className="flex-1 space-y-1">
          <Label className="text-[10px] text-muted-foreground">Max tokens</Label>
          <Input
            type="number"
            min={1}
            max={128000}
            step={1}
            value={maxTokens}
            onChange={(e) => {
              const parsed = parseInt(e.target.value.replace(",", "."), 10);
              onMaxTokensChange(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
            }}
            className="h-8 font-mono text-xs"
          />
        </div>
      </div>
    </div>
  );
}
