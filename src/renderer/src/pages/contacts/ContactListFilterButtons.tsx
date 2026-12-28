// SPDX-License-Identifier: EUPL-1.2
/**
 * The contacts list's toggle filters: "Unverified 6+ months" (Story 55.3)
 * and "People I know" (Story 95.3). Each is a pressed-state button driven by
 * a URL param in `useContactsLogic`.
 */
import React from 'react';
import { ShieldAlert, UserCheck } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';

export interface ContactListFilterButtonsProps {
  verificationStale: boolean;
  onToggleVerificationStale: () => void;
  knownPersonally: boolean;
  onToggleKnownPersonally: () => void;
}

export const ContactListFilterButtons: React.FC<
  ContactListFilterButtonsProps
> = ({
  verificationStale,
  onToggleVerificationStale,
  knownPersonally,
  onToggleKnownPersonally,
}) => {
  const { tContacts } = useTranslation();
  return (
    <>
      <Button
        type="button"
        variant={knownPersonally ? 'default' : 'outline'}
        onClick={onToggleKnownPersonally}
        aria-pressed={knownPersonally}
        className="h-9 px-3"
        data-testid="contacts-known-personally-filter"
      >
        <UserCheck className="h-4 w-4 mr-2" aria-hidden="true" />
        {tContacts('filters.knownPersonally')}
      </Button>
      <Button
        type="button"
        variant={verificationStale ? 'default' : 'outline'}
        onClick={onToggleVerificationStale}
        aria-pressed={verificationStale}
        className="h-9 px-3"
        data-testid="contacts-staleness-filter"
      >
        <ShieldAlert className="h-4 w-4 mr-2" aria-hidden="true" />
        {tContacts('filterUnverified')}
      </Button>
    </>
  );
};
