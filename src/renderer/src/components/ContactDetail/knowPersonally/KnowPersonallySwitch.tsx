// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — the "I know them" switch in the contact header. Only the user
 * sets it; the state comes from the database (`useKnownPersonally`). The
 * switch is disabled while a save is in flight. A failed save shows a
 * translated toast and the switch moves back.
 */
import React, { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch } from '../../../ui';
import { useToast } from '../../../hooks/app/useToast';
import { useKnownPersonally } from './useKnownPersonally';

export interface KnowPersonallySwitchProps {
  contactId: string;
}

export const KnowPersonallySwitch: React.FC<KnowPersonallySwitchProps> = ({
  contactId,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { known, saving, setKnown } = useKnownPersonally(contactId);
  const switchId = useId();
  const shownRef = useRef(contactId);
  shownRef.current = contactId;

  const handleChange = async (next: boolean): Promise<void> => {
    const ok = await setKnown(next);
    // No toast for a contact the page no longer shows.
    if (!ok && shownRef.current === contactId) {
      toast.error(t('contacts.knowPersonally.saveError'));
    }
  };

  return (
    <div
      className="inline-flex items-center gap-2"
      data-testid="know-personally"
    >
      <Switch
        id={switchId}
        checked={known === true}
        disabled={known === null || saving}
        aria-busy={saving}
        onCheckedChange={(next) => {
          void handleChange(next);
        }}
        data-testid="know-personally-switch"
      />
      <label htmlFor={switchId} className="text-sm text-foreground">
        {t('contacts.knowPersonally.label')}
      </label>
    </div>
  );
};
