"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, FileText } from "lucide-react";
import { deletePrompt } from "@/lib/prompts/actions";

interface PromptRow {
  id: string;
  title: string;
  description: string | null;
  updated_at: string;
  versionCount: number;
}

interface PromptListProps {
  prompts: PromptRow[];
}

export function PromptList({ prompts }: PromptListProps) {
  const router = useRouter();

  async function handleDelete(e: React.MouseEvent, promptId: string) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Delete this prompt and all its versions?")) return;

    const result = await deletePrompt(promptId);
    if (!result.error) {
      router.refresh();
    }
  }

  if (prompts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-border border-dashed py-20">
        <FileText className="h-8 w-8 text-muted-foreground/40 mb-2" />
        <p className="text-sm text-muted-foreground">No prompts yet</p>
        <p className="mt-1 text-xs text-muted-foreground/60">
          Create your first prompt to get started
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {prompts.map((p) => (
        <Link
          key={p.id}
          href={`/prompts/${p.id}`}
          className="group flex items-center justify-between rounded-md border border-border px-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
        >
          <div className="flex flex-col gap-0.5 min-w-0 flex-1 mr-2">
            <span className="font-medium truncate">{p.title}</span>
            {p.description && (
              <span className="text-xs text-muted-foreground truncate hidden sm:block">
                {p.description}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 ml-2 shrink-0">
            <span className="text-[10px] text-muted-foreground font-mono hidden sm:inline">
              v{p.versionCount}
            </span>
            <span className="text-[10px] text-muted-foreground hidden sm:inline">
              {new Date(p.updated_at).toLocaleDateString()}
            </span>
            <button
              onClick={(e) => handleDelete(e, p.id)}
              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-all"
              title="Delete prompt"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </Link>
      ))}
    </div>
  );
}
