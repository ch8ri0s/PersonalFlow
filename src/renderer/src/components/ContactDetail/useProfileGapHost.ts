// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGapHost — Story 49.3.
 *
 * Page-level state behind the Profile Gaps panel's actions: the single
 * `LinkCompanyDialog` (shared with `CompanyTab`), the `ContactModal` focus
 * field, and the grouped `profileGapActions` handed to `ContactDetailTabs`.
 * Every action opens an existing control; none is rebuilt here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProfileGapActions } from '../ContactIntelligence/ProfileGapsPanel';
import type { ProfileGapMemory } from '../ContactIntelligence/hooks/useProfileGaps';
import type { GapSignalView } from '../../ipc/operations/intelligenceOperations';
import type { ContactModalFocusField } from '../ContactModal/ContactModal';

/** Test id of the inline job-title field rendered by `ContactInfoTab`. */
const JOB_TITLE_FIELD_SELECTOR = '[data-testid="contact-job-title-field"]';
/** The Notes tab's "Add note" button (`EntityNotesTab`) and the tab trigger. */
const NOTES_ADD_BUTTON_SELECTOR = '[data-testid="entity-notes-add-button"]';
const NOTES_TAB_SELECTOR = '[data-testid="contact-tab-notes"]';

interface UseProfileGapHostOptions {
  /** Host counter the panel refetches on; bumped by `onActionCompleted`. */
  refreshKey: number;
  onActionCompleted: () => void;
  setActiveTab: (tab: string) => void;
  openNoteDialog: () => void;
  openEditModal: () => void;
  /** The contact's current job title, as the inline field shows it. */
  jobTitle: string;
  /** Notes are reloading: the Notes tab shows no "Add note" button meanwhile. */
  isLoadingNotes: boolean;
  /** Page refresh run after `LinkCompanyDialog` links a company. */
  refreshAfterLink: () => Promise<void>;
}

export interface ProfileGapHost {
  profileGapActions: ProfileGapActions;
  isLinkCompanyDialogOpen: boolean;
  setIsLinkCompanyDialogOpen: (open: boolean) => void;
  editFocusField: ContactModalFocusField | undefined;
  clearEditFocusField: () => void;
  /**
   * `onCloseAutoFocus` for the edit modal and LinkCompanyDialog. Radix only
   * returns focus to a `DialogTrigger`, which these dialogs lack, so focus goes
   * back to the control that opened them; when that gap action unmounted
   * meanwhile (its gap resolved), or nothing was focused when it opened, to the
   * panel's next action or heading. Exception: `onAddRole` focuses the inline
   * job-title field before opening, so that field, not the gap action, is the
   * remembered control. After a company linked from the
   * role gap, an empty job title enters edit mode (D1).
   */
  handleDialogCloseAutoFocus: (event: Event) => void;
  /** `onLinked` for LinkCompanyDialog: records the link, then refreshes. */
  handleCompanyLinked: () => Promise<void>;
  /**
   * `onCloseAutoFocus` for the note dialog: opened from the stale gap, it
   * returns focus to the Notes tab's "Add note" button (D2).
   */
  handleNoteDialogCloseAutoFocus: (event: Event) => void;
}

function focusNotesAddButton(): boolean {
  const button = document.querySelector<HTMLElement>(NOTES_ADD_BUTTON_SELECTOR);
  button?.focus();
  return !!button;
}

/**
 * The note dialog opened from the stale gap returns focus to "Add note". After
 * a save the notes reload and the button is briefly absent: focus holds on the
 * Notes tab and moves to the button once the reload ends, unless the user
 * moved it meanwhile.
 */
function useNoteDialogFocusReturn(isLoadingNotes: boolean) {
  const armed = useRef(false);
  const pending = useRef(false);
  const loadingRef = useRef(isLoadingNotes);
  loadingRef.current = isLoadingNotes;

  const handleNoteDialogCloseAutoFocus = useCallback((event: Event) => {
    if (!armed.current) return;
    armed.current = false;
    event.preventDefault();
    if (focusNotesAddButton()) return;
    document.querySelector<HTMLElement>(NOTES_TAB_SELECTOR)?.focus();
    // Only a running reload brings the button back; otherwise stay on the tab.
    pending.current = loadingRef.current;
  }, []);

  useEffect(() => {
    if (isLoadingNotes || !pending.current) return;
    pending.current = false;
    const active = document.activeElement;
    const tab = document.querySelector(NOTES_TAB_SELECTOR);
    if (active && active !== document.body && active !== tab) return;
    focusNotesAddButton();
  }, [isLoadingNotes]);

  const armNoteFocusReturn = useCallback(() => {
    armed.current = true;
  }, []);

  return { handleNoteDialogCloseAutoFocus, armNoteFocusReturn };
}

/**
 * Host memory of the last gap list (see `ProfileGapMemory`): one slot, so a
 * newly opened contact reads null.
 */
function useGapMemory(): ProfileGapMemory {
  const lastGapSet = useRef<{
    contactId: string;
    gaps: GapSignalView[];
  } | null>(null);
  return useMemo<ProfileGapMemory>(
    () => ({
      read: (contactId) =>
        lastGapSet.current?.contactId === contactId
          ? lastGapSet.current.gaps
          : null,
      write: (contactId, gaps) => {
        lastGapSet.current = { contactId, gaps };
      },
    }),
    []
  );
}

/**
 * Focus return for the edit modal and LinkCompanyDialog (see
 * `ProfileGapHost.handleDialogCloseAutoFocus`), plus the role gap follow-up
 * (D1) that decides it.
 */
function useGapDialogFocusReturn(jobTitle: string) {
  const dialogTrigger = useRef<Element | null>(null);
  const focusFallback = useRef<(() => void) | null>(null);
  // Role gap follow-up (D1): armed by onAddRole, 'linked' once a company links.
  const roleFollowUp = useRef<'armed' | 'linked' | null>(null);
  const jobTitleRef = useRef(jobTitle);
  jobTitleRef.current = jobTitle;

  const registerFocusFallback = useCallback((fallback: (() => void) | null) => {
    focusFallback.current = fallback;
  }, []);

  const handleDialogCloseAutoFocus = useCallback((event: Event) => {
    const trigger = dialogTrigger.current;
    dialogTrigger.current = null;
    const followUp = roleFollowUp.current;
    roleFollowUp.current = null;
    if (followUp === 'linked' && !jobTitleRef.current.trim()) {
      const field = document.querySelector<HTMLElement>(
        JOB_TITLE_FIELD_SELECTOR
      );
      if (field) {
        event.preventDefault();
        field.click(); // enters edit mode; the input takes focus
        return;
      }
    }
    if (!trigger) return;
    // Opened with nothing focused: no control to return to, use the panel.
    if (trigger !== document.body && trigger.isConnected) {
      // Radix only restores focus to its own DialogTrigger, which these
      // page-level dialogs do not have: without this, focus drops to <body>.
      event.preventDefault();
      (trigger as HTMLElement).focus();
      return;
    }
    if (focusFallback.current) {
      event.preventDefault();
      focusFallback.current();
    }
  }, []);

  const rememberTrigger = useCallback(() => {
    dialogTrigger.current = document.activeElement;
  }, []);

  return {
    roleFollowUp,
    rememberTrigger,
    registerFocusFallback,
    handleDialogCloseAutoFocus,
  };
}

export function useProfileGapHost({
  refreshKey,
  onActionCompleted,
  setActiveTab,
  openNoteDialog,
  openEditModal,
  jobTitle,
  isLoadingNotes,
  refreshAfterLink,
}: UseProfileGapHostOptions): ProfileGapHost {
  const [isLinkCompanyDialogOpen, setIsLinkCompanyDialogOpen] = useState(false);
  const [editFocusField, setEditFocusField] = useState<
    ContactModalFocusField | undefined
  >(undefined);

  const clearEditFocusField = useCallback(
    () => setEditFocusField(undefined),
    []
  );

  const gapMemory = useGapMemory();
  const {
    roleFollowUp,
    rememberTrigger,
    registerFocusFallback,
    handleDialogCloseAutoFocus,
  } = useGapDialogFocusReturn(jobTitle);
  const { handleNoteDialogCloseAutoFocus, armNoteFocusReturn } =
    useNoteDialogFocusReturn(isLoadingNotes);

  const handleCompanyLinked = useCallback(async () => {
    // Runs before the dialog's close focus, so the follow-up sees the link.
    if (roleFollowUp.current === 'armed') roleFollowUp.current = 'linked';
    await refreshAfterLink();
  }, [refreshAfterLink, roleFollowUp]);

  const profileGapActions = useMemo<ProfileGapActions>(
    () => ({
      onEditContactField: (field) => {
        roleFollowUp.current = null;
        rememberTrigger();
        setEditFocusField(field);
        openEditModal();
      },
      onLinkCompany: () => {
        roleFollowUp.current = null;
        rememberTrigger();
        setIsLinkCompanyDialogOpen(true);
      },
      onAddRole: () => {
        // Focus the job title first: the dialog returns focus to whatever was
        // focused when it opened, so closing it lands on the title field.
        document.querySelector<HTMLElement>(JOB_TITLE_FIELD_SELECTOR)?.focus();
        roleFollowUp.current = 'armed';
        rememberTrigger();
        setIsLinkCompanyDialogOpen(true);
      },
      onLogInteraction: () => {
        // Radix unmounts inactive tabs: switch first, then open the dialog.
        armNoteFocusReturn();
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
      armNoteFocusReturn,
      roleFollowUp,
    ]
  );

  return {
    profileGapActions,
    isLinkCompanyDialogOpen,
    setIsLinkCompanyDialogOpen,
    editFocusField,
    clearEditFocusField,
    handleDialogCloseAutoFocus,
    handleCompanyLinked,
    handleNoteDialogCloseAutoFocus,
  };
}
