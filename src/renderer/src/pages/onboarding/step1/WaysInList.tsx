// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's ways in (Story 93.3): a `ChoiceList` of equal `choice-row`s, one per
 * visible way (macOS: Apple Contacts, Import a file, Create a contact;
 * Windows/Linux: Import a file, Create a contact). Each row reads its
 * `{state, status}` from the session store and activates through the one
 * activation map; Stories 93.4–93.6 fill in both seams.
 */
import React, { useMemo } from 'react';
import { BookUser, FileUp, UserPlus } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { ChoiceList, ChoiceRow } from '../../../components/setup/ChoiceRow';
import { isMac } from '../../../utils/platform';
import { visibleWaysIn, type WayInId } from './waysIn';
import { useWayInStates } from './waysInSession';
import { useWayInActions } from './useWayInActions';

const ICON_CLASS = 'size-[22px]';

const WAY_IN_ICONS: Readonly<Record<WayInId, React.ReactNode>> = {
  appleContacts: <BookUser aria-hidden="true" className={ICON_CLASS} />,
  importFile: <FileUp aria-hidden="true" className={ICON_CLASS} />,
  createContact: <UserPlus aria-hidden="true" className={ICON_CLASS} />,
};

export interface WaysInListProps {
  /** Id of the step `h1` that names the list. */
  labelledBy: string;
}

export const WaysInList: React.FC<WaysInListProps> = ({ labelledBy }) => {
  const { t } = useTranslation();
  const mac = isMac();
  const ways = useMemo(() => visibleWaysIn({ mac }), [mac]);
  const states = useWayInStates();
  const actions = useWayInActions();

  // The import row's note points non-mac users at exporting first; it names
  // no app (the per-app export steps are Story 93.5's).
  const noteFor = (id: WayInId): string | undefined =>
    id === 'importFile' && !mac
      ? t('onboarding.contacts.importFile.exportNote')
      : undefined;

  return (
    <ChoiceList labelledBy={labelledBy}>
      {ways.map((way) => (
        <ChoiceRow
          key={way.id}
          id={`way-in-${way.id}`}
          title={t(`onboarding.contacts.${way.id}.title`)}
          detail={t(`onboarding.contacts.${way.id}.detail`)}
          icon={WAY_IN_ICONS[way.id]}
          state={states[way.id].state}
          status={states[way.id].status}
          note={noteFor(way.id)}
          onActivate={actions[way.id]}
        />
      ))}
    </ChoiceList>
  );
};
