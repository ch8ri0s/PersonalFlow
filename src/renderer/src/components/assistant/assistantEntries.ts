// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant picker's entries (Story 92.4, FR-L24), as pure data: one per
 * host table row for this platform, then "Other assistant" last.
 *
 * - Status precedence: Connected > Manual setup > Not verified > Supported.
 *   Connected is an `enabled` grant on the row's `host_id` (`codex-cli` for
 *   the ChatGPT desktop app) while `entry_present !== false` (D2: `null`
 *   until Story 92.3's file check exists, so the grant alone decides).
 * - Untested: the row's location is `not-verified`, or the entry is Other.
 * - Route: Connected → `result`; Manual setup or Other → `copyableSetup`;
 *   Supported or Not verified → `confirm` (92.5/92.6 consume it).
 */
import type { StatusState } from '../setup';
import type { AssistantPickerRow } from '../../ipc/operations';

export type AssistantStatus =
  'connected' | 'manualSetup' | 'notVerified' | 'supported';

export type AssistantRoute = 'confirm' | 'copyableSetup' | 'result';

/** The id of the "Other assistant" entry (never a host id). */
export const OTHER_ASSISTANT_ID = 'other';

/** What a grant must carry for the picker (camelCase, from the privacy client). */
export interface AssistantGrantLike {
  hostId: string;
  state: string;
}

export interface AssistantEntry {
  /** The row's `host_id`, or {@link OTHER_ASSISTANT_ID}. */
  id: string;
  /** The grant key, or `null` for Other. */
  hostId: string | null;
  /** The id whose label names the entry, or `null` for Other. */
  labelHostId: string | null;
  isOther: boolean;
  status: AssistantStatus;
  untested: boolean;
  /** True when the row does not self-register (its detail adds the copy-in line). */
  isManual: boolean;
  route: AssistantRoute;
}

export interface DeriveAssistantEntriesInput {
  rows: readonly AssistantPickerRow[];
  grants: readonly AssistantGrantLike[];
}

function isConnected(
  row: AssistantPickerRow,
  grants: readonly AssistantGrantLike[]
): boolean {
  if (row.entry_present === false) return false;
  return grants.some(
    (grant) => grant.hostId === row.host_id && grant.state === 'enabled'
  );
}

function statusOf(
  row: AssistantPickerRow,
  grants: readonly AssistantGrantLike[]
): AssistantStatus {
  if (isConnected(row, grants)) return 'connected';
  if (row.registration === 'manual') return 'manualSetup';
  if (row.verification === 'not-verified') return 'notVerified';
  return 'supported';
}

const ROUTE_BY_STATUS: Record<AssistantStatus, AssistantRoute> = {
  connected: 'result',
  manualSetup: 'copyableSetup',
  notVerified: 'confirm',
  supported: 'confirm',
};

const OTHER_ENTRY: AssistantEntry = {
  id: OTHER_ASSISTANT_ID,
  hostId: null,
  labelHostId: null,
  isOther: true,
  status: 'notVerified',
  untested: true,
  isManual: false,
  route: 'copyableSetup',
};

/** The named entries in table order, then "Other assistant". */
export function deriveAssistantEntries({
  rows,
  grants,
}: DeriveAssistantEntriesInput): AssistantEntry[] {
  const named = rows.map((row): AssistantEntry => {
    const status = statusOf(row, grants);
    return {
      id: row.host_id,
      hostId: row.host_id,
      labelHostId: row.label_host_id,
      isOther: false,
      status,
      untested: row.verification === 'not-verified',
      isManual: row.registration === 'manual',
      route: ROUTE_BY_STATUS[status],
    };
  });
  return [...named, OTHER_ENTRY];
}

/** Whether the "not tested" note belongs on the entry (a Connected entry has none). */
export function hasNotTestedNote(entry: AssistantEntry): boolean {
  return entry.untested && entry.status !== 'connected';
}

/** The status mark per status (DESIGN › status-mark labels). */
export const ASSISTANT_STATUS_MARK: Record<AssistantStatus, StatusState> = {
  connected: 'done',
  supported: 'done',
  notVerified: 'needsAttention',
  manualSetup: 'needsAttention',
};

const NEEDS_KEY = 'onboarding.assistant.needs';

/** Named entries with platform wording (`<key>.mac` / `<key>.windows`). */
const NEEDS_BY_LABEL: Readonly<Record<string, string>> = {
  'claude-desktop': 'claudeDesktop',
  'chatgpt-desktop': 'chatgptDesktop',
};

/**
 * The i18n key of an entry's "what it needs" line for `platform` (UX-DR10).
 * The ChatGPT desktop app's macOS line says the Free plan works; its Windows
 * line states no plan. An unknown named entry or platform gets the generic
 * line, which takes `{{name}}`.
 */
export function assistantNeedsKey(
  entry: AssistantEntry,
  platform: string
): string {
  if (entry.isOther) return `${NEEDS_KEY}.other`;
  const base = entry.labelHostId ? NEEDS_BY_LABEL[entry.labelHostId] : null;
  if (base && platform === 'darwin') return `${NEEDS_KEY}.${base}.mac`;
  if (base && platform === 'win32') return `${NEEDS_KEY}.${base}.windows`;
  return `${NEEDS_KEY}.generic`;
}
