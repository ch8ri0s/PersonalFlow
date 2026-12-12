// SPDX-License-Identifier: EUPL-1.2
/**
 * Registers one prompt of `src/mcp/prompts/definitions.ts` on the headless
 * server, the same text the stdio proxy serves. Its arguments become an SDK
 * `argsSchema` (every value a string; optional unless required).
 */
import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { promptMessages, type PromptDefinition } from '../prompts/definitions';

export function registerPromptDefinition(
  server: McpServer,
  prompt: PromptDefinition
): void {
  const argsSchema = Object.fromEntries(
    prompt.arguments.map((argument) => {
      const value = z.string().describe(argument.description);
      return [argument.name, argument.required ? value : value.optional()];
    })
  );
  server.registerPrompt(
    prompt.name,
    {
      title: prompt.title,
      description: prompt.description,
      ...(prompt.arguments.length > 0 ? { argsSchema } : {}),
    },
    async (args: Record<string, string | undefined> = {}) =>
      promptMessages(prompt, args)
  );
}
