// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's activation map (Story 93.3): what each way in does when its row is
 * activated. One entry per way, so no row is ever dead.
 *
 * Apple Contacts and Import a file are not here: their rows activate in
 * place (`useAppleContactsRow`, Story 93.4: consent, permission, sync;
 * `useImportFileRow`, Story 93.5: the import dialog over the step).
 *
 * Interim activation until the in-step flow lands (decided without the
 * owner; see deferred-work.md, DW-760):
 * - createContact → `/onboarding/manual` (the existing form, outside the
 *   shell). Story 93.6 replaces it with the inline contact form.
 */
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WayInId } from './waysIn';

/** The ways that still navigate to an interim page. */
export type InterimWayInId = Exclude<WayInId, 'appleContacts' | 'importFile'>;

export type WayInActions = Readonly<Record<InterimWayInId, () => void>>;

export const INTERIM_WAY_IN_ROUTES: Readonly<Record<InterimWayInId, string>> = {
  createContact: '/onboarding/manual',
};

export function useWayInActions(): WayInActions {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      createContact: () => navigate(INTERIM_WAY_IN_ROUTES.createContact),
    }),
    [navigate]
  );
}
