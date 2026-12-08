// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's activation map (Story 93.3): what each way in does when its row is
 * activated. One entry per way, so no row is ever dead.
 *
 * Interim activations until the in-step flows land (decided without the
 * owner; see deferred-work.md):
 * - appleContacts → `/settings` (the existing Mac Contacts connect). Story 93.4
 *   replaces it with the consent + sync flow in step 1.
 * - importFile → `/import-contacts` (the existing import page). Story 93.5
 *   replaces it with the import dialog.
 * - createContact → `/onboarding/manual` (the existing form, outside the
 *   shell). Story 93.6 replaces it with the inline contact form.
 */
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WayInId } from './waysIn';

export type WayInActions = Readonly<Record<WayInId, () => void>>;

export const INTERIM_WAY_IN_ROUTES: Readonly<Record<WayInId, string>> = {
  appleContacts: '/settings',
  importFile: '/import-contacts',
  createContact: '/onboarding/manual',
};

export function useWayInActions(): WayInActions {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      appleContacts: () => navigate(INTERIM_WAY_IN_ROUTES.appleContacts),
      importFile: () => navigate(INTERIM_WAY_IN_ROUTES.importFile),
      createContact: () => navigate(INTERIM_WAY_IN_ROUTES.createContact),
    }),
    [navigate]
  );
}
