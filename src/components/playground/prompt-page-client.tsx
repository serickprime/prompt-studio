"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, History, GitBranch } from "lucide-react";
import { PlaygroundClient } from "@/components/playground/playground-client";
import { HistoryTab } from "@/components/playground/history-tab";
import { VersionsTab } from "@/components/playground/versions-tab";

interface Prompt {
  id: string;
  title: string;
  description: string | null;
  created_at: string;
}

interface PromptVersion {
  id: string;
  prompt_id: string;
  version_number: number;
  system_prompt: string | null;
  user_prompt: string;
  variables: Array<{ name: string; default: string }>;
  selected_models: string[];
  model_mode: "auto_free" | "manual";
  temperature: number;
  max_tokens: number;
  created_at: string;
}

type Tab = "editor" | "history" | "versions";

interface PromptPageClientProps {
  prompt: Prompt;
  version: PromptVersion | null;
}

export function PromptPageClient({ prompt, version }: PromptPageClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("editor");
  const [currentVersion, setCurrentVersion] = useState(version);
  const [refreshKey, setRefreshKey] = useState(0);

  function handleRestore() {
    router.refresh();
    setCurrentVersion(null);
    setRefreshKey((k) => k + 1);
    setActiveTab("editor");
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-medium">{prompt.title}</h1>
        {prompt.description && (
          <span className="text-xs text-muted-foreground truncate max-w-[300px]">
            {prompt.description}
          </span>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 rounded-md bg-muted p-0.5 overflow-x-auto">
        <TabButton
          active={activeTab === "editor"}
          onClick={() => setActiveTab("editor")}
        >
          <Play className="h-3 w-3" />
          Editor
        </TabButton>
        <TabButton
          active={activeTab === "history"}
          onClick={() => setActiveTab("history")}
        >
          <History className="h-3 w-3" />
          History
        </TabButton>
        <TabButton
          active={activeTab === "versions"}
          onClick={() => setActiveTab("versions")}
        >
          <GitBranch className="h-3 w-3" />
          Versions
        </TabButton>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === "editor" && (
          <PlaygroundClient
            prompt={prompt}
            version={currentVersion}
            onRunComplete={() => setRefreshKey((k) => k + 1)}
            key={refreshKey}
          />
        )}
        {activeTab === "history" && (
          <HistoryTab promptId={prompt.id} key={`history-${refreshKey}`} />
        )}
        {activeTab === "versions" && (
          <VersionsTab
            promptId={prompt.id}
            onRestore={handleRestore}
            key={`versions-${refreshKey}`}
          />
        )}
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
        active
          ? "bg-background text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
