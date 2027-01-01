// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared building blocks of the agent catalog entries (Story 69.3): the
 * entry definer, the annotation and profile constants, and the input
 * fields several entries share. Static data only.
 */

import * as z from 'zod/v4';
import type { AgentToolEntry } from './types';
import { AGENT_ORIGINS } from '../../shared/agentSurface/agentProposal';

/** Keeps each entry's literal name and input shape in its type. */
export function defineAgentTool<
  const TName extends string,
  TShape extends z.ZodRawShape,
>(entry: AgentToolEntry<TName, TShape>): AgentToolEntry<TName, TShape> {
  return entry;
}

export const READ = { readOnlyHint: true } as const;
export const ADDITIVE = {
  readOnlyHint: false,
  destructiveHint: false,
} as const;
export const DESTRUCTIVE = {
  readOnlyHint: false,
  destructiveHint: true,
} as const;
export const FULL = ['full'] as const;

/**
 * Story 77.1: the optional `origin` of a proposal. Hosts see the three
 * values; an absent or unknown one is never refused — it becomes undefined
 * here and is stored as `pasted_content` (the least trusted origin). Shared
 * by `propose-contact`, `propose-batch` and (Story 95.7) `link-contacts`.
 */
export function agentOriginArg(description: string) {
  return z
    .enum(AGENT_ORIGINS)
    .optional()
    .catch(undefined)
    .describe(description);
}
