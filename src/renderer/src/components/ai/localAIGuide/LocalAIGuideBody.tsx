// SPDX-License-Identifier: EUPL-1.2
/**
 * The local AI guide's body (Story 91.9, UX-DR47): three setup rows from the
 * one AD-29 status (or the statement that replaces them), "Check again" and
 * "Use this model". Hosted by `LocalAIGuide` in Settings, and by Epic 93's
 * `/onboarding/local-ai` with the onboarding frame's `announce`.
 *
 * It renders no live region: every announcement goes through `announce`.
 * Focus: when the focused "Use this model" or "Check again" disappears,
 * focus goes to "Check again" if present, else to `fallbackFocusRef` (the
 * host's title). Otherwise a status change never moves focus.
 */
import { useLayoutEffect, useRef } from 'react';
import type { FocusEvent, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { RowActionButton, SetupList, SetupRow } from '../../setup';
import { getPlatform } from '../../../utils/platform';
import { deriveLocalAIGuideRows } from './localAIGuideRows';
import type { GuideText, LocalAIGuideRow } from './localAIGuideRows';
import { useLocalAIGuideStatus } from './useLocalAIGuideStatus';
import { useOnlineStatus } from './useOnlineStatus';

export interface LocalAIGuideBodyProps {
  /** Speaks one message through the host's polite live region. */
  announce: (text: string) => void;
  /** Id of the host title that names the list. */
  labelledBy?: string;
  /** Takes focus when a focused action disappears and "Check again" is gone. */
  fallbackFocusRef: RefObject<HTMLElement | null>;
}

/**
 * Remembers which action holds focus; after a render that removed it,
 * moves focus to "Check again" or the fallback.
 */
function useActionFocusFallback(
  checkAgainRef: RefObject<HTMLButtonElement | null>,
  fallbackFocusRef: RefObject<HTMLElement | null>
) {
  const focusedRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const focused = focusedRef.current;
    if (!focused || focused.isConnected) return;
    focusedRef.current = null;
    const active = document.activeElement;
    // Focus already moved somewhere real: leave it there.
    if (active && active !== document.body && active.isConnected) return;
    (checkAgainRef.current ?? fallbackFocusRef.current)?.focus();
  });

  return {
    onFocus: (event: FocusEvent<HTMLElement>) => {
      focusedRef.current = event.currentTarget;
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      // Still in the document: the user moved focus (to another element or
      // to blank space). A removal leaves it set for the fallback.
      if (event.relatedTarget || event.currentTarget.isConnected) {
        focusedRef.current = null;
      }
    },
  };
}

export const LocalAIGuideBody = ({
  announce,
  labelledBy,
  fallbackFocusRef,
}: LocalAIGuideBodyProps) => {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const { status, checkAgain, adoptFoundModel, isAdopting } =
    useLocalAIGuideStatus(announce);
  const checkAgainRef = useRef<HTMLButtonElement>(null);
  const focusHandlers = useActionFocusFallback(checkAgainRef, fallbackFocusRef);
  const view = deriveLocalAIGuideRows(status, {
    online,
    platform: getPlatform(),
  });
  const say = (text: GuideText) => t(text.key, text.values);

  if (view.kind === 'statement') {
    return (
      <p
        data-testid="local-ai-guide-statement"
        className="text-setup-row-detail text-setup-nav-fg"
      >
        {say(view.statement)}
      </p>
    );
  }

  const actionFor = (row: LocalAIGuideRow) =>
    row.action === 'useThisModel' ? (
      <RowActionButton
        onClick={() => {
          if (!isAdopting) void adoptFoundModel();
        }}
        aria-disabled={isAdopting || undefined}
        {...focusHandlers}
      >
        {t('onboarding.localAi.useThisModel')}
      </RowActionButton>
    ) : undefined;

  return (
    <div
      className="flex flex-col gap-[16px]"
      data-testid="local-ai-guide-body"
      data-state={status?.state ?? 'checking'}
    >
      <SetupList labelledBy={labelledBy}>
        {view.rows.map((row, index) => (
          <SetupRow
            key={row.id}
            id={`local-ai-row-${row.id}`}
            state={row.state}
            stepNumber={index + 1}
            title={say(row.title)}
            detail={
              row.details.length > 0
                ? row.details.map(say).join(' ')
                : undefined
            }
            chipLabel={row.chip ? say(row.chip) : undefined}
            action={actionFor(row)}
          />
        ))}
      </SetupList>
      {view.showCheckAgain && (
        <div className="flex">
          <RowActionButton
            ref={checkAgainRef}
            onClick={() => void checkAgain()}
            {...focusHandlers}
          >
            {t('onboarding.localAi.checkAgain')}
          </RowActionButton>
        </div>
      )}
    </div>
  );
};
