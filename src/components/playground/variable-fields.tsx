"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Variable {
  name: string;
  default: string;
}

interface VariableFieldsProps {
  variables: Variable[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
}

export function VariableFields({
  variables,
  values,
  onChange,
}: VariableFieldsProps) {
  if (variables.length === 0) return null;

  return (
    <div className="space-y-2">
      <Label className="text-xs font-medium">Variables</Label>
      <div className="flex flex-col gap-2">
        {variables.map((v) => (
          <div key={v.name} className="flex items-center gap-2">
            <span className="min-w-[80px] font-mono text-xs text-muted-foreground">
              {`{{${v.name}}}`}
            </span>
            <Input
              value={values[v.name] ?? v.default}
              onChange={(e) => onChange(v.name, e.target.value)}
              placeholder={v.default || "Enter value"}
              className="h-8 flex-1 font-mono text-xs"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
