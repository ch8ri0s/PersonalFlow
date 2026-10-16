// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGapHost — Story 49.3.
 *
 * Page-level state behind the Profile Gaps panel's actions: the single
 * `LinkCompanyDialog` (shared with `CompanyTab`), the `ContactModal` focus
 * field, and the grouped `profileGapActions` handed to `ContactDetailTabs`.
 * Every action opens an existing control; none is rebuilt here.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ProfileGapActions } from '../ContactIntelligence/ProfileGapsPanel';
import type { ProfileGapMemory } from '../ContactIntelligence/hooks/useProfileGaps';
import type { GapType } from '../../ipc/operations/intelligenceOperations';
import type { ContactModalFocusField } from '../ContactModal/ContactModal';

/** Test id of the inline job-title field rendered by `ContactInfoTab`. */
const JOB_TITLE_FIELD_SELECTOR = '[data-testid="contact-job-title-field"]';

interface UseProfileGapHostOptions {
  /** Host counter the panel refetches on; bumped by `onActionCompleted`. */
  refreshKey: number;
  onActionCompleted: () => void;
  setActiveTab: (tab: string) => void;
  openNoteDialog: () => void;
  openEditModal: () => void;
}

export interface ProfileGapHost {
  profileGapActions: ProfileGapActions;
  isLinkCompanyDialogOpen: boolean;
  setIsLinkCompanyDialogOpen: (open: boolean) => void;
  editFocusField: ContactModalFocusField | undefined;
  clearEditFocusField: () => void;
  /**
   * `onCloseAutoFocus` for the edit modal and LinkCompanyDialog: when the gap
   * action that opened the dialog unmounted meanwhile (its gap resolved),
   * Radix would focus a detached node and drop focus to <body>; send it to the
   * panel's next action or heading instead.
   */
  handleDialogCloseAutoFocus: (event: Event) => void;
}

export function useProfileGapHost({
  refreshKey,
  onActionCompleted,
  setActiveTab,
  openNoteDialog,
  openEditModal,
}: UseProfileGapHostOptions): ProfileGapHost {
  const [isLinkCompanyDialogOpen, setIsLinkCompanyDialogOpen] = useState(false);
  const [editFocusField, setEditFocusField] = useState<
    ContactModalFocusField | undefined
  >(undefined);

  const clearEditFocusField = useCallback(
    () => setEditFocusField(undefined),
    []
  );

  const dialogTrigger = useRef<Element | null>(null);
  const focusFallback = useRef<(() => void) | null>(null);
  const lastGapSet = useRef<{ contactId: string; gapTypes: GapType[] } | null>(
    null
  );

  const gapMemory = useMemo<ProfileGapMemory>(
    () => ({
      read: (contactId) =>
        lastGapSet.current?.contactId === contactId
          ? lastGapSet.current.gapTypes
          : null,
      write: (contactId, gapTypes) => {
        lastGapSet.current = { contactId, gapTypes };
      },
    }),
    []
  );

  const registerFocusFallback = useCallback((fallback: (() => void) | null) => {
    focusFallback.current = fallback;
  }, []);

  const handleDialogCloseAutoFocus = useCallback((event: Event) => {
    const trigger = dialogTrigger.current;
    dialogTrigger.current = null;
    if (trigger && !trigger.isConnected && focusFallback.current) {
      event.preventDefault();
      focusFallback.current();
    }
  }, []);

  const rememberTrigger = useCallback(() => {
    dialogTrigger.current = document.activeElement;
  }, []);

  const profileGapActions = useMemo<ProfileGapActions>(
    () => ({
      onEditContactField: (field) => {
        rememberTrigger();
        setEditFocusField(field);
        openEditModal();
      },
      onLinkCompany: () => {
        rememberTrigger();
        setIsLinkCompanyDialogOpen(true);
      },
      onAddRole: () => {
        // Focus the job title first: the dialog returns focus to whatever was
        // focused when it opened, so closing it lands on the title field.
        document.querySelector<HTMLElement>(JOB_TITLE_FIELD_SELECTOR)?.focus();
        rememberTrigger();
        setIsLinkCompanyDialogOpen(true);
      },
      onLogInteraction: () => {
        // Radix unmounts inactive tabs: switch first, then open the dialog.
        setActiveTab('notes');
        openNoteDialog();
      },
      onActionCompleted,
      refreshKey,
      gapMemory,
      registerFocusFallback,
    }),
    [
      refreshKey,
      onActionCompleted,
      setActiveTab,
      openNoteDialog,
      openEditModal,
      gapMemory,
      registerFocusFallback,
      rememberTrigger,
    ]
  );

  return {
    profileGapActions,
    isLinkCompanyDialogOpen,
    setIsLinkCompanyDialogOpen,
    editFocusField,
    clearEditFocusField,
    handleDialogCloseAutoFocus,
  };
}
