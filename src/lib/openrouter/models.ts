import "server-only";

export interface OpenRouterModel {
  id: string;
  name: string;
  description: string;
  context_length: number;
  pricing: {
    prompt: string;
    completion: string;
  };
  supported_parameters: string[];
  output_modalities: string[];
}

let cache: { models: OpenRouterModel[]; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export async function getModels(): Promise<OpenRouterModel[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.models;
  }

  const response = await fetch("https://openrouter.ai/api/v1/models", {
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`OpenRouter Models API error: ${response.status}`);
  }

  const data = await response.json();

  const models: OpenRouterModel[] = (data.data ?? [])
    .filter(
      (m: Record<string, unknown>) =>
        Array.isArray(m.output_modalities) &&
        m.output_modalities.includes("text")
    )
    .map((m: Record<string, unknown>) => ({
      id: m.id as string,
      name: m.name as string,
      description: (m.description as string) ?? "",
      context_length: (m.context_length as number) ?? 0,
      pricing: {
        prompt: ((m.pricing as Record<string, string>)?.prompt as string) ?? "0",
        completion:
          ((m.pricing as Record<string, string>)?.completion as string) ?? "0",
      },
      supported_parameters: (m.supported_parameters as string[]) ?? [],
      output_modalities: (m.output_modalities as string[]) ?? [],
    }));

  cache = { models, fetchedAt: Date.now() };
  return models;
}

export async function getFreeModels(): Promise<OpenRouterModel[]> {
  const all = await getModels();
  return all.filter(
    (m) =>
      m.id.endsWith(":free") ||
      (Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0)
  );
}
