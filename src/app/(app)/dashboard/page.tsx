import Link from "next/link";
import { Plus } from "lucide-react";
import { listPrompts } from "@/lib/prompts/actions";
import { PromptList } from "@/components/prompts/prompt-list";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { prompts } = await listPrompts();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-sm font-medium">Prompts</h1>
        <Link
          href="/prompts/new"
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          New Prompt
        </Link>
      </div>

      <PromptList prompts={prompts} />
    </div>
  );
}
