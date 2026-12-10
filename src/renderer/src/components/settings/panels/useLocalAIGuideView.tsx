// SPDX-License-Identifier: EUPL-1.2
/**
 * The local AI guide as an in-shell view of Settings → AI Providers (Story
 * 91.9, UX-DR11, mirroring 92.4's assistant guide). The panel stays mounted
 * but `hidden` while the guide shows; Back ("Back to Settings") restores it
 * and focuses the "Set up local AI" opener. No Continue.
 *
 * A deep link (chat, palette, assistant guide) passes a one-shot
 * `{requestId}`: each new id opens the guide. `onClose` runs on Back (the
 * panel re-reads what the guide may have changed).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui';
import { LocalAIGuide } from '../../ai/localAIGuide';
import type { LocalAIGuideRequest } from '../../../pages/settings/useSettingsNavigateListener';

export interface LocalAIGuideView {
  /** True while the guide replaces the panel. */
  isOpen: boolean;
  /** The guide, or `null` while the panel shows. */
  guide: ReactNode;
  open: () => void;
  /** The "Set up local AI" button: focused again on Back. */
  openerRef: RefObject<HTMLButtonElement | null>;
}

export function useLocalAIGuideView(
  request: LocalAIGuideRequest | null = null,
  onClose?: () => void
): LocalAIGuideView {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);

  const open = useCallback(() => setIsOpen(true), []);
  const handleBack = useCallback(() => {
    setIsOpen(false);
    setReturnFocus(true);
    onClose?.();
  }, [onClose]);

  const requestId = request?.requestId;
  useEffect(() => {
    if (requestId !== undefined) setIsOpen(true);
  }, [requestId]);

  // Runs once the panel is visible again, so the opener can take focus.
  useEffect(() => {
    if (isOpen || !returnFocus) return;
    openerRef.current?.focus();
    setReturnFocus(false);
  }, [isOpen, returnFocus]);

  return {
    isOpen,
    guide: isOpen ? (
      <LocalAIGuide
        footer={
          <Button type="button" variant="outline" onClick={handleBack}>
            {t('onboarding.localAi.back')}
          </Button>
        }
      />
    ) : null,
    open,
    openerRef,
  };
}
