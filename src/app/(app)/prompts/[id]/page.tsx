import { redirect } from "next/navigation";
import { getPrompt } from "@/lib/prompts/actions";
import { PromptPageClient } from "@/components/playground/prompt-page-client";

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
    <PromptPageClient prompt={prompt} version={version} />
  );
}
