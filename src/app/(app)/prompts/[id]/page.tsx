import { redirect } from "next/navigation";
import { getPrompt } from "@/lib/prompts/actions";
import { PlaygroundClient } from "@/components/playground/playground-client";

export default async function PlaygroundPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { error, prompt, version } = await getPrompt(id);

  if (error || !prompt) {
    redirect("/dashboard");
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-medium">{prompt.title}</h1>
        {prompt.description && (
          <span className="text-xs text-muted-foreground truncate max-w-[300px]">
            {prompt.description}
          </span>
        )}
      </div>
      <PlaygroundClient prompt={prompt} version={version} />
    </div>
  );
}
