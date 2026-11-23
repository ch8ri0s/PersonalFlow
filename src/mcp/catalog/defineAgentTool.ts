// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared building blocks of the agent catalog entries (Story 69.3): the
 * entry definer and the annotation and profile constants. Static data only.
 */

import type * as z from 'zod/v4';
import type { AgentToolEntry } from './types';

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
