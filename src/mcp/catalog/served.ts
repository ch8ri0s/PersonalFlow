// SPDX-License-Identifier: EUPL-1.2
/**
 * Which catalog tools an assistant is actually given (Story 70.2, 77.1,
 * 77.4): every named host reaches PersonalFLOW through the stdio proxy and
 * the app's ledger, which serve the profile's entries whose class is in
 * {@link LEDGER_SERVED_CLASSES}, plus the write tools named in
 * {@link LEDGER_SERVED_WRITE_TOOLS}. Every other write tool stays unlisted
 * until it proposes too (`update-contact`, the 77.5 tools; `remove-relation`
 * never), and a call to one
 * is refused `NOT_AVAILABLE_TO_HOSTS`.
 *
 * Pure catalog data, so the ledger (`agentDispatcher/ledgerCatalog.ts`) and
 * the skill generator (`skill/collectSkillCatalog.ts`) read one rule: the
 * skill documents exactly the tools an assistant can call.
 */
import { catalogForProfile } from './index';
import type { AgentCatalogEntry, AgentToolName } from './entries';
import type { AgentProfile, AgentToolClass } from './types';

/** The tool classes the ledger serves whole. */
export const LEDGER_SERVED_CLASSES: readonly AgentToolClass[] = [
  'read',
  'propose-only',
];

/**
 * Story 77.4: write tools served by name, each one whose handler writes
 * nothing before the user approves. Story 95.7 added `link-contacts`, which
 * queues a `new_relation` proposal. Grows with 77.5 / the `update-contact`
 * follow-up; `remove-relation` stays unserved (assistants never end or
 * delete a relation).
 */
export const LEDGER_SERVED_WRITE_TOOLS = [
  'add-contact',
  'link-contacts',
] as const satisfies readonly AgentToolName[];

/** Whether the ledger serves `entry` (by class, or a write tool by name). */
export function isLedgerServed(entry: AgentCatalogEntry): boolean {
  return (
    LEDGER_SERVED_CLASSES.includes(entry.class) ||
    (entry.class === 'write' &&
      (LEDGER_SERVED_WRITE_TOOLS as readonly string[]).includes(entry.name))
  );
}

/** The served entries of `profile`, in catalog order. */
export function servedEntries(
  profile: AgentProfile
): readonly AgentCatalogEntry[] {
  return catalogForProfile(profile).filter(isLedgerServed);
}
