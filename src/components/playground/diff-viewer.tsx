"use client";

import { diffWords } from "diff";

interface DiffViewerProps {
  oldText: string;
  newText: string;
}

export function DiffViewer({ oldText, newText }: DiffViewerProps) {
  const changes = diffWords(oldText || "", newText || "");

  if (changes.length === 0) return null;

  return (
    <span>
      {changes.map((part, i) => {
        const key = `${i}-${part.value.slice(0, 20)}`;
        if (part.added) {
          return (
            <span
              key={key}
              className="bg-green-500/15 text-green-400 rounded-sm px-0.5"
            >
              {part.value}
            </span>
          );
        }
        if (part.removed) {
          return (
            <span
              key={key}
              className="bg-destructive/15 text-destructive line-through rounded-sm px-0.5"
            >
              {part.value}
            </span>
          );
        }
        return <span key={key}>{part.value}</span>;
      })}
    </span>
  );
}
