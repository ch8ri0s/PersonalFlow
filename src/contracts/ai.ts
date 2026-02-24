// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';

// Event prefix and names for AI IPC
export const AI_EVENT_PREFIX = 'ai';

export const AI_EVENTS = {
  genText: `${AI_EVENT_PREFIX}:generate-text`,
  summarize: `${AI_EVENT_PREFIX}:summarize`,
  enrichContact: `${AI_EVENT_PREFIX}:enrich-contact`,
  emailTemplate: `${AI_EVENT_PREFIX}:generate-email-template`,
} as const;

// Common AI options
export const AIOptionsSchema = z
  .object({
    model: z.string().optional(),
    temperature: z.number().min(0).max(2).optional(),
    topP: z.number().min(0).max(1).optional(),
    maxTokens: z.number().int().positive().optional(),
    provider: z.string().optional(),
  })
  .partial();

export type AIOptions = z.infer<typeof AIOptionsSchema>;

// genText(prompt, options?)
export const GenTextInputSchema = z.object({
  prompt: z.string().min(1),
  options: AIOptionsSchema.optional(),
});
export type GenTextInput = z.infer<typeof GenTextInputSchema>;

// summarize(text, options?)
export const SummarizeInputSchema = z.object({
  text: z.string().min(1),
  options: AIOptionsSchema.optional(),
});
export type SummarizeInput = z.infer<typeof SummarizeInputSchema>;

// enrichContact(contact: object, options?) - provider agnostic
export const EnrichContactInputSchema = z.object({
  contact: z.object({}).passthrough(),
  options: AIOptionsSchema.optional(),
});
export type EnrichContactInput = z.infer<typeof EnrichContactInputSchema>;

// emailTemplate(context)
export const EmailTemplateInputSchema = z.object({
  context: z.object({}).passthrough(),
});
export type EmailTemplateInput = z.infer<typeof EmailTemplateInputSchema>;
