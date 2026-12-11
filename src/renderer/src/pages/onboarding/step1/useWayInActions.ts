// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's activation map (Story 93.3): what each way in does when its row is
 * activated. One entry per way, so no row is ever dead.
 *
 * Apple Contacts is not here: its row activates in place through
 * `useAppleContactsRow` (Story 93.4: consent, permission, sync).
 *
 * Interim activations until the in-step flows land (decided without the
 * owner; see deferred-work.md, DW-760):
 * - importFile → `/import-contacts` (the existing import page). Story 93.5
 *   replaces it with the import dialog.
 * - createContact → `/onboarding/manual` (the existing form, outside the
 *   shell). Story 93.6 replaces it with the inline contact form.
 */
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WayInId } from './waysIn';

/** The ways that still navigate to an interim page. */
export type InterimWayInId = Exclude<WayInId, 'appleContacts'>;

export type WayInActions = Readonly<Record<InterimWayInId, () => void>>;

export const INTERIM_WAY_IN_ROUTES: Readonly<Record<InterimWayInId, string>> = {
  importFile: '/import-contacts',
  createContact: '/onboarding/manual',
};

export function useWayInActions(): WayInActions {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      importFile: () => navigate(INTERIM_WAY_IN_ROUTES.importFile),
      createContact: () => navigate(INTERIM_WAY_IN_ROUTES.createContact),
    }),
    [navigate]
  );
}
