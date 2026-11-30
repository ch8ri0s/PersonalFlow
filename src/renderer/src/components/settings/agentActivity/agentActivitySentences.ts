// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity sentences (Story 71.6): one agent call → one plain sentence
 * from translation keys, never from the audit row's description text.
 *
 * - succeeded: one key per tool; tools in {@link COUNTED_TOOLS} take a count
 *   from `entityIdsReturned` (`_one` / `_other`);
 * - refused: one reason phrase per reason, inside a sentence (a coalesced
 *   row says how many calls it stands for);
 * - failed: one generic key.
 *
 * Host names come from the 71.4 host label map.
 */
import { AGENT_ACTIVITY_TOOL_NAMES } from '../../../../../shared/agentSurface/agentActivity';
import type { AgentActivityEntry } from '../../../ipc/operations';
import { agentHostLabel } from '../panels/agentHostMatrixLabels';

type Translate = (key: string, params?: Record<string, unknown>) => string;

/** Root of every Agent Activity key. */
export const AGENT_ACTIVITY_KEY = 'agentActivity';

/** Succeeded tools whose sentence counts the records returned. */
export const COUNTED_TOOLS: ReadonlySet<string> = new Set([
  'find-contacts',
  'search-graph',
  'query-entities',
  'get-relations',
  'common-connections',
  'find-duplicates',
  'get-network',
]);

export function agentActivityKey(suffix: string): string {
  return `${AGENT_ACTIVITY_KEY}.${suffix}`;
}

function isKnownTool(tool: string | null): tool is string {
  return (
    tool !== null &&
    (AGENT_ACTIVITY_TOOL_NAMES as readonly string[]).includes(tool)
  );
}

function succeededSentence(
  entry: AgentActivityEntry,
  host: string,
  t: Translate
): string {
  if (!isKnownTool(entry.tool)) {
    return t(agentActivityKey('succeeded.unknownTool'), { host });
  }
  if (COUNTED_TOOLS.has(entry.tool)) {
    return t(agentActivityKey(`succeeded.${entry.tool}`), {
      host,
      count: entry.entityIdsReturned.length,
    });
  }
  return t(agentActivityKey(`succeeded.${entry.tool}`), { host });
}

function refusedSentence(
  entry: AgentActivityEntry,
  host: string,
  t: Translate
): string {
  const reason = t(agentActivityKey(`reasons.${entry.reason ?? 'unknown'}`), {
    defaultValue: t(agentActivityKey('reasons.unknown')),
  });
  if (entry.coalesced !== null) {
    return t(agentActivityKey('refusedCoalesced'), {
      host,
      reason,
      count: entry.coalesced,
    });
  }
  return t(agentActivityKey('refused'), { host, reason });
}

/** The plain sentence for one agent call. */
export function agentActivitySentence(
  entry: AgentActivityEntry,
  t: Translate,
  tSettings: Translate
): string {
  const host = agentHostLabel(entry.hostId, tSettings);
  switch (entry.outcome) {
    case 'succeeded':
      return succeededSentence(entry, host, t);
    case 'refused':
      return refusedSentence(entry, host, t);
    default:
      return t(agentActivityKey('failed'), { host });
  }
}
