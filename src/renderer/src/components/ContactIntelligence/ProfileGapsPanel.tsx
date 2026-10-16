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
} from 'react';
import { ListChecks } from 'lucide-react';
import { Card, CardContent, CardHeader } from '../../ui';
import { useTranslation } from 'react-i18next';
import type {
  GapSignalView,
  GapType,
} from '../../ipc/operations/intelligenceOperations';
import type { ContactModalFocusField } from '../ContactModal/ContactModal';
import { ProfileGapItem } from './ProfileGapItem';
import { GapDispositionNotice } from './GapDispositionNotice';
import type { GapDispositionHandlers } from './ProfileGapDispositionControls';
import { useGapDispositions } from './hooks/useGapDispositions';
import { useProfileGaps, type ProfileGapMemory } from './hooks/useProfileGaps';
import { useGapFocusKeeper } from './useGapFocusKeeper';
import {
  GapsAllHidden,
  GapsComplete,
  GapsError,
  GapsHiddenCount,
  GapsLiveRegion,
  GapsLoading,
  GapsRefreshError,
} from './ProfileGapsStates';

export interface ProfileGapActions {
  /** Opens `ContactModal` in edit mode, focused on the given field. */
  onEditContactField: (field: ContactModalFocusField) => void;
  /** Opens the page-level `LinkCompanyDialog`. */
  onLinkCompany: () => void;
  /**
   * Focuses the inline job-title field, then opens `LinkCompanyDialog`; after
   * a successful link, an empty job title enters edit mode.
   */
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

/** Orphan groups the contact's other gaps under it (Design Principle 5). */
function groupGaps(gaps: GapSignalView[]): {
  top: GapSignalView[];
  nested: GapSignalView[];
} {
  const orphan = gaps.find((g) => g.gapType === 'orphan');
  if (!orphan) return { top: gaps, nested: [] };
  return { top: [orphan], nested: gaps.filter((g) => g !== orphan) };
}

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
  const panelRef = useRef<HTMLDivElement>(null);
  const {
    gaps,
    hiddenCount,
    status,
    refreshError,
    refetch,
    announcement,
    markDisposition,
    settleDisposition,
  } = useProfileGaps(contactId, actions.refreshKey, actions.gapMemory);
  const { pendingGap, failure, lastAction, dismiss, snooze, undo, closeNotice } =
    useGapDispositions(contactId, { markDisposition, settleDisposition });
  const dispositions = useMemo<GapDispositionHandlers>(
    () => ({
      onDismiss: (gapType) => void dismiss(gapType),
      onSnooze: (gapType, days) => void snooze(gapType, days),
      pendingGap,
    }),
    [dismiss, snooze, pendingGap]
  );

  const { top, nested } = groupGaps(status === 'ready' ? gaps : []);
  const order = [...top, ...nested].map((g) => g.gapType);
  const { registerAction, onActionFocus, onActionBlur, focusFallback } =
    useGapFocusKeeper({ order, headingRef, panelRef });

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
      onActionBlur={onActionBlur}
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

  const focusHeading = useCallback(() => headingRef.current?.focus(), []);
  // The undo bar unmounts on success; keep keyboard focus in the panel.
  const handleUndo = useCallback(async () => {
    if (await undo()) focusHeading();
  }, [undo, focusHeading]);
  const ready = status === 'ready';
  return (
    <Card ref={panelRef} data-testid="profile-gaps-panel">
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
        {status === 'loading' && <GapsLoading />}
        {status === 'error' && (
          <GapsError onRetry={refetch} onFocusLost={focusHeading} />
        )}
        {ready && refreshError && (
          <GapsRefreshError onRetry={refetch} onFocusLost={focusHeading} />
        )}
        {ready && gaps.length === 0 && hiddenCount === 0 && <GapsComplete />}
        {ready && gaps.length === 0 && hiddenCount > 0 && <GapsAllHidden />}
        {ready && gaps.length > 0 && (
          <ul aria-labelledby={headingId} data-testid="profile-gaps-list">
            {top.map((gap) =>
              renderItem(gap, gap.gapType === 'orphan' ? nestedList : undefined)
            )}
          </ul>
        )}
        {ready && hiddenCount > 0 && <GapsHiddenCount count={hiddenCount} />}
      </CardContent>
    </Card>
  );
};

export default ProfileGapsPanel;
