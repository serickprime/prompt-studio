"use client";

import { useState, useEffect } from "react";
import {
  Eye,
  GitCompare,
  RotateCcw,
  Loader2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { listPromptVersions, restorePromptVersion } from "@/lib/prompts/actions";
import { DiffViewer } from "@/components/playground/diff-viewer";

interface PromptVersion {
  id: string;
  prompt_id: string;
  version_number: number;
  system_prompt: string | null;
  user_prompt: string;
  variables: Array<{ name: string; default: string }>;
  selected_models: string[];
  model_mode: string;
  temperature: number;
  max_tokens: number;
  created_at: string;
}

interface VersionsTabProps {
  promptId: string;
  onRestore: (version: PromptVersion) => void;
}

type ViewMode = null | { type: "view"; version: PromptVersion } | { type: "compare"; a: PromptVersion; b: PromptVersion };

export function VersionsTab({ promptId, onRestore }: VersionsTabProps) {
  const [versions, setVersions] = useState<PromptVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(null);
  const [restoring, setRestoring] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const result = await listPromptVersions(promptId);
      if (!cancelled) {
        if (result.error) {
          setError(result.error);
        } else {
          setVersions(result.versions);
        }
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [promptId]);

  async function handleRestore(version: PromptVersion) {
    setRestoring(true);
    const result = await restorePromptVersion(promptId, version.id);
    setRestoring(false);
    setConfirmRestore(null);
    if (!result.error) {
      onRestore(version);
    }
  }

  function truncate(text: string | null, maxLen = 60) {
    if (!text) return "(empty)";
    const t = text.trim();
    if (t.length === 0) return "(empty)";
    return t.length > maxLen ? t.slice(0, maxLen) + "..." : t;
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        Loading versions...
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

  if (versions.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border py-12 text-center">
        <p className="text-xs text-muted-foreground">No versions yet</p>
        <p className="text-[10px] text-muted-foreground/60 mt-1">
          Save a prompt to create the first version
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* View mode panel */}
      {viewMode && (
        <div className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">
              {viewMode.type === "view"
                ? `Version ${viewMode.version.version_number} — Read only`
                : `Compare v${viewMode.a.version_number} vs v${viewMode.b.version_number}`}
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setViewMode(null)}
            >
              <X className="h-3 w-3" />
            </Button>
          </div>

          {viewMode.type === "view" && (
            <div className="space-y-3 max-h-[400px] overflow-y-auto">
              <DiffSection
                label="System Prompt"
                oldText=""
                newText={viewMode.version.system_prompt ?? ""}
              />
              <DiffSection
                label="User Prompt"
                oldText=""
                newText={viewMode.version.user_prompt}
              />
              <DiffSection
                label="Variables"
                oldText=""
                newText={JSON.stringify(viewMode.version.variables, null, 2)}
              />
              <div className="flex gap-4 text-[10px] text-muted-foreground">
                <span>Mode: {viewMode.version.model_mode}</span>
                <span>Temp: {viewMode.version.temperature}</span>
                <span>Max tokens: {viewMode.version.max_tokens}</span>
                <span>Models: {viewMode.version.selected_models.length}</span>
              </div>
            </div>
          )}

          {viewMode.type === "compare" && (
            <div className="space-y-3 max-h-[400px] overflow-y-auto">
              <DiffSection
                label="System Prompt"
                oldText={viewMode.a.system_prompt ?? ""}
                newText={viewMode.b.system_prompt ?? ""}
              />
              <DiffSection
                label="User Prompt"
                oldText={viewMode.a.user_prompt}
                newText={viewMode.b.user_prompt}
              />
              <DiffSection
                label="Variables"
                oldText={JSON.stringify(viewMode.a.variables, null, 2)}
                newText={JSON.stringify(viewMode.b.variables, null, 2)}
              />
            </div>
          )}
        </div>
      )}

      {/* Version list */}
      {versions.map((v) => (
        <div
          key={v.id}
          className="rounded-md border border-border overflow-hidden"
        >
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="text-xs font-medium font-mono">
              v{v.version_number}
            </span>
            <span className="text-[10px] text-muted-foreground font-mono">
              {new Date(v.created_at).toLocaleString()}
            </span>
            <div className="flex-1" />
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setViewMode({ type: "view", version: v })}
                title="View"
              >
                <Eye className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="xs"
                disabled={versions.length < 2}
                onClick={() => {
                  const other = versions.find((x) => x.id !== v.id);
                  if (other) {
                    const [a, b] =
                      other.version_number < v.version_number
                        ? [other, v]
                        : [v, other];
                    setViewMode({ type: "compare", a, b });
                  }
                }}
                title="Compare with latest other version"
              >
                <GitCompare className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() =>
                  setConfirmRestore(
                    confirmRestore === v.id ? null : v.id
                  )
                }
                title="Restore"
              >
                <RotateCcw className="h-3 w-3" />
              </Button>
            </div>
          </div>

          {/* Prompt previews */}
          <div className="px-3 pb-2 space-y-1">
            <p className="text-[10px] text-muted-foreground font-mono truncate">
              <span className="text-foreground/60">system:</span>{" "}
              {truncate(v.system_prompt)}
            </p>
            <p className="text-[10px] text-muted-foreground font-mono truncate">
              <span className="text-foreground/60">user:</span>{" "}
              {truncate(v.user_prompt)}
            </p>
          </div>

          {/* Confirm restore */}
          {confirmRestore === v.id && (
            <div className="border-t border-border bg-muted/20 px-3 py-2 flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground">
                Restore will create a new version with this content
              </span>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setConfirmRestore(null)}
                  disabled={restoring}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={() => handleRestore(v)}
                  disabled={restoring}
                >
                  {restoring ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <RotateCcw className="h-3 w-3 mr-1" />
                  )}
                  Restore
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function DiffSection({
  label,
  oldText,
  newText,
}: {
  label: string;
  oldText: string;
  newText: string;
}) {
  const isEmpty = !oldText && !newText;

  return (
    <div className="space-y-1">
      <p className="text-[10px] font-medium text-muted-foreground">{label}</p>
      {isEmpty ? (
        <p className="text-[10px] text-muted-foreground/50 italic">(empty)</p>
      ) : (
        <div className="rounded border border-border bg-background p-2 text-xs whitespace-pre-wrap break-words max-h-[200px] overflow-y-auto font-sans leading-relaxed">
          <DiffViewer oldText={oldText} newText={newText} />
        </div>
      )}
    </div>
  );
}
