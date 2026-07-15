"use client";

import { Label } from "@/components/ui/label";

interface PromptEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function PromptEditor({
  label,
  value,
  onChange,
  placeholder,
}: PromptEditorProps) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium">{label}</Label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={8}
        className="w-full rounded-md border border-input bg-muted/30 px-3 py-2 font-mono text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 outline-none resize-y min-h-[120px]"
      />
    </div>
  );
}
