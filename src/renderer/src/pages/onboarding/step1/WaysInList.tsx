// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's ways in (Story 93.3): a `ChoiceList` of equal `choice-row`s, one per
 * visible way (macOS: Apple Contacts, Import a file, Create a contact;
 * Windows/Linux: Import a file, Create a contact). The Apple Contacts row
 * takes its props from `useAppleContactsRow` (Story 93.4: consent, permission
 * and sync states in place); the Import a file row from `useImportFileRow`
 * (Story 93.5: the import dialog over the step); Create a contact from
 * `useCreateContactRow` (Story 93.6: `contact-form` replaces the rows in this
 * column). The rows' hooks stay mounted while the form is open, so an Apple
 * sync still running keeps its state and announcement.
 */
import React, { useCallback, useMemo } from 'react';
import { BookUser, FileUp, UserPlus } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { ChoiceList, ChoiceRow } from '../../../components/setup/ChoiceRow';
import { isMac } from '../../../utils/platform';
import { visibleWaysIn, type WayInId } from './waysIn';
import { useAppleContactsRow } from './useAppleContactsRow';
import { useImportFileRow } from './useImportFileRow';
import { useCreateContactRow } from './useCreateContactRow';
import { useOnboardingFrame } from '../frame/onboardingFrameContext';

const ICON_CLASS = 'size-[22px]';

const WAY_IN_ICONS: Readonly<Record<WayInId, React.ReactNode>> = {
  appleContacts: <BookUser aria-hidden="true" className={ICON_CLASS} />,
  importFile: <FileUp aria-hidden="true" className={ICON_CLASS} />,
  createContact: <UserPlus aria-hidden="true" className={ICON_CLASS} />,
};

export interface WaysInListProps {
  /** Id of the step `h1` that names the list. */
  labelledBy: string;
  /** The live stored contact count (Apple's running count, the import dialog's CSV progress, the Continue hint, the form's Save weight). */
  storedCount: number | null;
}

export const WaysInList: React.FC<WaysInListProps> = ({
  labelledBy,
  storedCount,
}) => {
  const { t } = useTranslation();
  const mac = isMac();
  const ways = useMemo(() => visibleWaysIn({ mac }), [mac]);
  const { announce: frameAnnounce } = useOnboardingFrame();
  const announce = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      frameAnnounce(t(key, params)),
    [frameAnnounce, t]
  );
  const { consentDialog, ...apple } = useAppleContactsRow({
    storedCount,
    announce,
    continueHint: true,
  });
  const { importDialog, ...importFile } = useImportFileRow({
    storedCount,
    announce,
  });
  const { formOpen, contactForm, ...createContact } = useCreateContactRow({
    storedCount,
  });

  // The import row's note points non-mac users at exporting first; it names
  // no app (the per-app export steps are Story 93.5's).
  const noteFor = (id: WayInId): string | undefined =>
    id === 'importFile' && !mac
      ? t('onboarding.contacts.importFile.exportNote')
      : undefined;

  const rowProps = (id: WayInId) => {
    if (id === 'appleContacts') return apple;
    if (id === 'importFile') return importFile;
    return createContact;
  };

  return (
    <>
      {formOpen ? (
        contactForm
      ) : (
        <ChoiceList labelledBy={labelledBy}>
          {ways.map((way) => (
            <ChoiceRow
              key={way.id}
              id={`way-in-${way.id}`}
              title={t(`onboarding.contacts.${way.id}.title`)}
              detail={t(`onboarding.contacts.${way.id}.detail`)}
              icon={WAY_IN_ICONS[way.id]}
              note={noteFor(way.id)}
              {...rowProps(way.id)}
            />
          ))}
        </ChoiceList>
      )}
      {consentDialog}
      {importDialog}
    </>
  );
};
