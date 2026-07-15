import { z } from "zod";

export const createPromptSchema = z.object({
  title: z
    .string()
    .min(1, "Title is required")
    .max(200, "Title must be 200 characters or less"),
  description: z
    .string()
    .max(1000, "Description must be 1000 characters or less")
    .optional(),
});

export const createPromptWithVersionSchema = z.object({
  title: z
    .string()
    .min(1, "Title is required")
    .max(200, "Title must be 200 characters or less"),
  description: z
    .string()
    .max(1000, "Description must be 1000 characters or less")
    .optional(),
  systemPrompt: z.string().max(50000).optional(),
  userPrompt: z
    .string()
    .min(1, "User prompt is required")
    .max(50000),
  variables: z.array(
    z.object({
      name: z.string(),
      default: z.string(),
    })
  ),
  selectedModels: z.array(z.string()).max(4, "Maximum 4 models"),
  modelMode: z.enum(["auto_free", "manual"]).default("manual"),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(1).max(128000).default(4096),
}).refine(
  (data) => data.modelMode === "manual" ? data.selectedModels.length >= 1 : true,
  { message: "Select at least one model", path: ["selectedModels"] }
);

export const savePromptVersionSchema = z.object({
  promptId: z.string().uuid(),
  systemPrompt: z.string().max(50000).optional(),
  userPrompt: z.string().min(1, "User prompt is required").max(50000),
  variables: z.array(
    z.object({
      name: z.string(),
      default: z.string(),
    })
  ),
  selectedModels: z.array(z.string()).max(4, "Maximum 4 models"),
  modelMode: z.enum(["auto_free", "manual"]).default("manual"),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(1).max(128000).default(4096),
}).refine(
  (data) => data.modelMode === "manual" ? data.selectedModels.length >= 1 : true,
  { message: "Select at least one model", path: ["selectedModels"] }
);

export type CreatePromptInput = z.infer<typeof createPromptSchema>;
export type CreatePromptWithVersionInput = z.infer<
  typeof createPromptWithVersionSchema
>;
export type SavePromptVersionInput = z.infer<typeof savePromptVersionSchema>;
