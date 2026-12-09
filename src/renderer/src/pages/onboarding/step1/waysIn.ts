// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's ways in (Story 93.3): the one list of the ways a user can bring
 * contacts in during onboarding, in display order. Pure, so it is testable
 * without React.
 *
 * A way is shown when the platform supports it (`macOnly` ways need macOS:
 * the row is absent elsewhere, never disabled) and its `source` is not on the
 * AD-31 hidden list. No source name is compared in a condition: every way
 * goes through `isHiddenSource`.
 */
import { isHiddenSource } from '../../../../../shared/hiddenSources';

/** Stable ids: React keys, i18n keys (`onboarding.contacts.<id>.*`), session store keys. */
export type WayInId = 'appleContacts' | 'importFile' | 'createContact';

export interface WayIn {
  id: WayInId;
  /** The plugin / connector name the way depends on (checked against AD-31). */
  source: string;
  /** True when the way exists on macOS only. */
  macOnly: boolean;
}

export const WAYS_IN: readonly WayIn[] = [
  // `apple-contacts` is the plugin name (src/plugins/apple-contacts/index.ts).
  { id: 'appleContacts', source: 'apple-contacts', macOnly: true },
  { id: 'importFile', source: 'file-import', macOnly: false },
  { id: 'createContact', source: 'manual', macOnly: false },
];

export interface VisibleWaysInOptions {
  /** True on macOS (`utils/platform.ts` `isMac()`). */
  mac: boolean;
  /** Override for tests; defaults to `WAYS_IN`. */
  ways?: readonly WayIn[];
}

/** The ways step 1 offers on this platform, hidden sources removed, order kept. */
export function visibleWaysIn({
  mac,
  ways = WAYS_IN,
}: VisibleWaysInOptions): WayIn[] {
  return ways.filter(
    (way) => (mac || !way.macOnly) && !isHiddenSource(way.source)
  );
}
