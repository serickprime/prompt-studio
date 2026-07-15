import { PromptForm } from "@/components/prompts/prompt-form";

export default function NewPromptPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-sm font-medium">New Prompt</h1>
      <PromptForm />
    </div>
  );
}
