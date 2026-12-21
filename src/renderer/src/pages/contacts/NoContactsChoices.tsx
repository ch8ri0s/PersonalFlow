// SPDX-License-Identifier: EUPL-1.2
/**
 * The ways in offered when no contact exists (Story 90.8, FR-L1/FR-L16): step
 * 1's choices (`visibleWaysIn`, same order, Apple Contacts absent off macOS,
 * hidden sources removed) as compact `empty-choices` rows, on `/contacts` and
 * on the `/network` graph.
 *
 * In-app actions (EXPERIENCE › Empty screens):
 * - Import a file → `/import-contacts` (through `navigateClassic`, which also
 *   leaves Graph mode).
 * - Create a contact → the host's create entry (`onCreateContact`): the page's
 *   add modal on `/contacts`, the global add modal on `/network`.
 * - Apple Contacts → in place, the same consent, permission and sync states
 *   as step 1 (`useAppleContactsRow`, Story 93.4). Outcomes are announced
 *   through the shell's status slice. The list unmounts once the first
 *   contact is stored, so its Done state is rarely seen; the failure states
 *   are the useful part here.
 */
import React from 'react';
import { BookUser, FileUp, UserPlus } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useGraphShellNavigation } from '../../components/RelationshipGraph/useGraphShellNavigation';
import { EmptyChoices, type EmptyChoice } from '../../components/setup';
import { isMac } from '../../utils/platform';
import { visibleWaysIn, type WayInId } from '../onboarding/step1/waysIn';
import { useAppleContactsRow } from '../onboarding/step1/useAppleContactsRow';
import { useStoredContactCount } from '../onboarding/step1/useStoredContactCount';
import { useUIStore } from '../../stores/uiStore';

/** Sized for the compact 36px tile (step 1's 22px icons sit in a 44px tile). */
const ICON_CLASS = 'size-[18px]';

const ICONS: Readonly<Record<WayInId, React.ReactNode>> = {
  appleContacts: <BookUser aria-hidden="true" className={ICON_CLASS} />,
  importFile: <FileUp aria-hidden="true" className={ICON_CLASS} />,
  createContact: <UserPlus aria-hidden="true" className={ICON_CLASS} />,
};

/** Routes of the in-app actions that navigate (Create a contact opens a modal). */
export const NO_CONTACTS_ROUTES = {
  importFile: '/import-contacts',
} as const;

export interface NoContactsChoicesProps {
  /** Opens the host's create-a-contact entry. */
  onCreateContact: () => void;
}

export const NoContactsChoices: React.FC<NoContactsChoicesProps> = ({
  onCreateContact,
}) => {
  const { t } = useTranslation();
  // `navigateClassic`, not `useNavigate`: the graph-mode canvas hosts these
  // rows too, and there the shell ignores a bare route change (Story 86.9).
  const navigateClassic = useGraphShellNavigation();
  const mac = isMac();
  const storedCount = useStoredContactCount();
  const announce = useUIStore((state) => state.announce);
  const { consentDialog, ...apple } = useAppleContactsRow({
    storedCount,
    announce,
  });

  const actions: Readonly<
    Record<Exclude<WayInId, 'appleContacts'>, () => void>
  > = {
    importFile: () => navigateClassic(NO_CONTACTS_ROUTES.importFile),
    createContact: () => onCreateContact(),
  };
  // Rebuilt every render: the Apple row's state changes with the runner.
  const choices: EmptyChoice[] = visibleWaysIn({ mac }).map((way) => ({
    id: way.id,
    title: t(`emptyChoices.${way.id}.title`),
    detail: t(`emptyChoices.${way.id}.detail`),
    icon: ICONS[way.id],
    // Same rule as step 1: off macOS the import row points at exporting first.
    note:
      way.id === 'importFile' && !mac
        ? t('emptyChoices.importFile.exportNote')
        : undefined,
    ...(way.id === 'appleContacts' ? apple : { onActivate: actions[way.id] }),
  }));

  return (
    <>
      <EmptyChoices
        heading={t('emptyChoices.heading')}
        description={t('emptyChoices.description')}
        choices={choices}
      />
      {consentDialog}
    </>
  );
};
