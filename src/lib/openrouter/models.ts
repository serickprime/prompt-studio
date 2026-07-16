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
  architecture: {
    input_modalities: string[];
    output_modalities: string[];
  };
  expiration_date: string | null;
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

  const allRaw: Record<string, unknown>[] = data.data ?? [];

  const textModels: OpenRouterModel[] = allRaw
    .filter((m) => {
      const arch = m.architecture as Record<string, unknown> | undefined;
      const outputMods = arch?.output_modalities;
      return Array.isArray(outputMods) && outputMods.includes("text");
    })
    .map((m) => {
      const pricing = (m.pricing as Record<string, string>) ?? {};
      const arch = (m.architecture as Record<string, unknown>) ?? {};
      return {
        id: m.id as string,
        name: m.name as string,
        description: (m.description as string) ?? "",
        context_length: (m.context_length as number) ?? 0,
        pricing: {
          prompt: (pricing.prompt as string) ?? "0",
          completion: (pricing.completion as string) ?? "0",
        },
        supported_parameters: (m.supported_parameters as string[]) ?? [],
        architecture: {
          input_modalities: Array.isArray(arch.input_modalities)
            ? (arch.input_modalities as string[])
            : [],
          output_modalities: Array.isArray(arch.output_modalities)
            ? (arch.output_modalities as string[])
            : [],
        },
        expiration_date: (m.expiration_date as string | null) ?? null,
      };
    });

  console.log(
    `OpenRouter models loaded: ${allRaw.length} total, ${textModels.length} text models`
  );

  cache = { models: textModels, fetchedAt: Date.now() };
  return textModels;
}

export async function getFreeModels(): Promise<OpenRouterModel[]> {
  const all = await getModels();
  const now = new Date();

  const free = all.filter((m) => {
    if (m.id.endsWith(":free")) return true;
    if (
      Number(m.pricing.prompt) === 0 &&
      Number(m.pricing.completion) === 0
    ) {
      return true;
    }
    return false;
  }).filter((m) => {
    if (m.expiration_date) {
      const exp = new Date(m.expiration_date);
      if (exp <= now) return false;
    }
    return true;
  });

  console.log(`Free models found: ${free.length}`);

  return free;
}

export function clearModelCache(): void {
  cache = null;
}
