// SPDX-License-Identifier: EUPL-1.2
/**
 * ProfileGapsPanel — Story 49.3.
 *
 * Shows what the graph does NOT know about a contact, one localized item and
 * one action per gap. The panel owns no edit control: every action is a host
 * callback that opens an existing one (`ProfileGapActions`). The host bumps
 * `refreshKey` when such an action completes, because relation and note writes
 * do not broadcast a `kg:change` for the contact.
 *
 * Story 49.4: each gap can be dismissed or snoozed, with an Undo right after.
 * Hidden gaps are counted, never mistaken for a complete profile.
 */
import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertTriangle, CircleCheck, ListChecks } from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardHeader,
} from '../../ui';
import { useTranslation } from 'react-i18next';
import type {
  GapSignalView,
  GapType,
} from '../../ipc/operations/intelligenceOperations';
import type { ContactModalFocusField } from '../ContactModal/ContactModal';
import { ProfileGapItem } from './ProfileGapItem';
import { announceKeys, groupGaps } from './gapPresentation';
import { useGapFocusKeeper } from './hooks/useGapFocusKeeper';
import { GapDispositionNotice } from './GapDispositionNotice';
import type { GapDispositionHandlers } from './ProfileGapDispositionControls';
import { useGapDispositions } from './hooks/useGapDispositions';
import {
  useProfileGaps,
  type ProfileGapMemory,
  type ProfileGapsDelta,
} from './hooks/useProfileGaps';

export interface ProfileGapActions {
  /** Opens `ContactModal` in edit mode, focused on the given field. */
  onEditContactField: (field: ContactModalFocusField) => void;
  /** Opens the page-level `LinkCompanyDialog`. */
  onLinkCompany: () => void;
  /** Focuses the inline job-title field, then opens `LinkCompanyDialog`. */
  onAddRole: () => void;
  /** Switches to the Notes tab and opens its add-note dialog. */
  onLogInteraction: () => void;
  /** Called by host controls (e.g. the inline job-title save) when a gap-relevant write completes. */
  onActionCompleted: () => void;
  /** Bumped by the host whenever an action launched from the panel completes. */
  refreshKey: number;
  /** Host-held last gap set, so a remount after a tab switch still announces the delta. */
  gapMemory: ProfileGapMemory;
  /**
   * The panel registers where focus should land when a host dialog closes and
   * its trigger (a gap action) has unmounted in the meantime; null on unmount.
   */
  registerFocusFallback: (fallback: (() => void) | null) => void;
}

// Exhaustive over the union: a new gap type fails compilation here.
const GAP_ACTIONS: Record<GapType, (actions: ProfileGapActions) => void> = {
  missing_email: (a) => a.onEditContactField('email'),
  missing_phone: (a) => a.onEditContactField('phone'),
  missing_linkedin: (a) => a.onEditContactField('linkedinUrl'),
  missing_company_relation: (a) => a.onLinkCompany(),
  incomplete_role: (a) => a.onAddRole(),
  stale_interaction: (a) => a.onLogInteraction(),
  orphan: (a) => a.onLinkCompany(),
};

function useAnnouncement(delta: ProfileGapsDelta | null): string {
  const { t } = useTranslation();
  if (!delta) return '';
  const label = (gap: GapType) => t(`gaps.${gap}.label`);
  const keys = announceKeys(delta.cause);
  return [
    ...delta.resolved.map((gap) => t(keys.resolved, { gap: label(gap) })),
    ...delta.appeared.map((gap) => t(keys.appeared, { gap: label(gap) })),
  ].join('. ');
}

/**
 * Text is set after the region mounts (a region inserted with content is often
 * not announced) and keyed on the delta sequence, so an identical consecutive
 * delta still produces a new text node.
 */
const GapsLiveRegion: React.FC<{ delta: ProfileGapsDelta | null }> = ({
  delta,
}) => {
  const message = useAnnouncement(delta);
  const [live, setLive] = useState({ key: 0, text: '' });
  useEffect(() => {
    if (delta) setLive({ key: delta.sequence, text: message });
  }, [delta, message]);
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      data-testid="profile-gaps-live"
    >
      <span key={live.key}>{live.text}</span>
    </div>
  );
};

interface ProfileGapsPanelProps {
  contactId: string;
  actions: ProfileGapActions;
}

export const ProfileGapsPanel: React.FC<ProfileGapsPanelProps> = ({
  contactId,
  actions,
}) => {
  const { t } = useTranslation();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const {
    gaps,
    hiddenCount,
    status,
    refetch,
    announcement,
    markDisposition,
    settleDisposition,
  } = useProfileGaps(contactId, actions.refreshKey, actions.gapMemory);
  const {
    pendingGap,
    failure,
    lastAction,
    dismiss,
    snooze,
    undo,
    closeNotice,
  } = useGapDispositions(contactId, { markDisposition, settleDisposition });
  const dispositions = useMemo<GapDispositionHandlers>(
    () => ({
      onDismiss: (gapType) => void dismiss(gapType),
      onSnooze: (gapType, days) => void snooze(gapType, days),
      pendingGap,
    }),
    [dismiss, snooze, pendingGap]
  );
  // The undo bar unmounts on success; keep keyboard focus in the panel.
  const handleUndo = useCallback(async () => {
    if (await undo()) headingRef.current?.focus();
  }, [undo]);

  const { top, nested } = groupGaps(status === 'ready' ? gaps : []);
  const order = [...top, ...nested].map((g) => g.gapType);
  const { registerAction, onActionFocus, focusFallback } = useGapFocusKeeper(
    order,
    headingRef
  );

  const { registerFocusFallback } = actions;
  useEffect(() => {
    registerFocusFallback(focusFallback);
    return () => registerFocusFallback(null);
  }, [registerFocusFallback, focusFallback]);

  const handleAction = useCallback(
    (gapType: GapType) => GAP_ACTIONS[gapType](actions),
    [actions]
  );

  const renderItem = (gap: GapSignalView, children?: React.ReactNode) => (
    <ProfileGapItem
      key={gap.gapType}
      gap={gap}
      onAction={handleAction}
      registerAction={registerAction}
      onActionFocus={onActionFocus}
      dispositions={dispositions}
    >
      {children}
    </ProfileGapItem>
  );

  const nestedList =
    nested.length > 0 ? (
      <ul
        className="ml-7 mt-2 border-l pl-3"
        aria-label={t('gaps.nestedLabel')}
        data-testid="profile-gaps-nested"
      >
        {nested.map((gap) => renderItem(gap))}
      </ul>
    ) : undefined;

  return (
    <Card data-testid="profile-gaps-panel">
      <CardHeader>
        <h3
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-medium flex items-center outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          data-testid="profile-gaps-heading"
        >
          <ListChecks className="h-4 w-4 mr-2" aria-hidden="true" />
          {t('gaps.panelTitle')}
        </h3>
      </CardHeader>
      <CardContent>
        <GapsLiveRegion delta={announcement} />
        <GapDispositionNotice
          lastAction={lastAction}
          failure={failure}
          busy={pendingGap !== null}
          onUndo={() => void handleUndo()}
          onClose={closeNotice}
        />

        {status === 'loading' && (
          <div
            className="flex items-center py-4"
            role="status"
            data-testid="profile-gaps-loading"
          >
            <LoadingSpinner size="sm" centered={false} />
            <span className="text-sm text-muted-foreground ml-2">
              {t('gaps.loading')}
            </span>
          </div>
        )}

        {status === 'error' && (
          <Alert data-testid="profile-gaps-error">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription className="flex items-center justify-between gap-2">
              <span>{t('gaps.error')}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={refetch}
                data-testid="profile-gaps-retry"
              >
                {t('gaps.retry')}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {status === 'ready' && gaps.length === 0 && hiddenCount === 0 && (
          <p
            className="flex items-center gap-2 text-sm py-2"
            data-testid="profile-gaps-complete"
          >
            <CircleCheck
              className="h-4 w-4 text-[var(--color-success-600)]"
              aria-hidden="true"
            />
            {t('gaps.empty')}
          </p>
        )}

        {status === 'ready' && gaps.length === 0 && hiddenCount > 0 && (
          <p className="text-sm py-2" data-testid="profile-gaps-all-hidden">
            {t('gaps.disposition.allHidden')}
          </p>
        )}

        {status === 'ready' && gaps.length > 0 && (
          <ul aria-labelledby={headingId} data-testid="profile-gaps-list">
            {top.map((gap) =>
              renderItem(gap, gap.gapType === 'orphan' ? nestedList : undefined)
            )}
          </ul>
        )}

        {status === 'ready' && hiddenCount > 0 && (
          <p
            className="text-xs text-muted-foreground pt-2"
            data-testid="profile-gaps-hidden-count"
          >
            {t('gaps.disposition.hidden', { count: hiddenCount })}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default ProfileGapsPanel;
