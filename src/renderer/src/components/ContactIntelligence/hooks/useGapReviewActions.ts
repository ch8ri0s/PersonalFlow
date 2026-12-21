// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapReviewActions — Story 49.5.
 *
 * Inline actions of the "What to Fix" list, opening the same controls as the
 * 49.3 Profile Gaps panel for the selected contact:
 * - email, phone, LinkedIn → `ContactModal` in edit mode with `focusField`
 *   (the contact's detail is loaded first to fill the form);
 * - company link, orphan, role → the `LinkCompanyDialog` (the inline
 *   job-title field of 49.3 lives on the profile, so the company half is the
 *   action here);
 * - stale interaction → the contact's Notes tab, by deep link.
 *
 * A completed edit or link calls `onCompleted` so the list recomputes that
 * contact. An action that cannot open (the detail load failed) is reported
 * as `failedAction` and the item stays (AC8); a later completion or recompute
 * of that contact clears it. One edit opens at a time: a second action while
 * the detail loads is ignored, and a response for a superseded or unmounted
 * request is dropped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { contactClient } from '../../../ipc/clients';
import type { GapType } from '../../../ipc/operations/intelligenceOperations';
import type { ContactModalFocusField } from '../../ContactModal/ContactModal';
import { buildContactModalInitialData } from '../../ContactDetail/buildContactModalInitialData';
import type { Contact } from '../../../types/contacts';

type ReviewActionTarget =
  | { kind: 'edit'; field: ContactModalFocusField }
  | { kind: 'linkCompany' }
  | { kind: 'notes' };

// Exhaustive over the union: a new gap type fails compilation here.
const REVIEW_GAP_ACTIONS: Record<GapType, ReviewActionTarget> = {
  missing_email: { kind: 'edit', field: 'email' },
  missing_phone: { kind: 'edit', field: 'phone' },
  missing_linkedin: { kind: 'edit', field: 'linkedinUrl' },
  missing_company_relation: { kind: 'linkCompany' },
  incomplete_role: { kind: 'linkCompany' },
  orphan: { kind: 'linkCompany' },
  stale_interaction: { kind: 'notes' },
};

export interface GapReviewEditState {
  contactId: string;
  focusField: ContactModalFocusField;
  initialData: ReturnType<typeof buildContactModalInitialData>;
}

export interface GapReviewFailedAction {
  entityId: string;
  gapType: GapType;
}

export interface UseGapReviewActionsResult {
  runAction: (entityId: string, gapType: GapType) => void;
  /** The contact whose edit form is loading; its actions wait. */
  openingFor: string | null;
  failedAction: GapReviewFailedAction | null;
  edit: GapReviewEditState | null;
  closeEdit: () => void;
  completeEdit: () => void;
  linkCompanyFor: string | null;
  setLinkCompanyOpen: (open: boolean) => void;
  completeLink: () => Promise<void>;
  /**
   * `onCloseAutoFocus` for both dialogs: when the action that opened one
   * unmounted meanwhile, focus `fallbackFocus` instead of a detached node.
   */
  handleDialogCloseAutoFocus: (event: Event) => void;
  /** Clears `failedAction` once that contact was recomputed or completed. */
  clearFailure: (entityId: string) => void;
}

function companyNameOf(employment: unknown[] | undefined): string | undefined {
  const first = employment?.[0] as { company?: { name?: unknown } } | undefined;
  const name = first?.company?.name;
  return typeof name === 'string' ? name : undefined;
}

/**
 * The edit form of one action: loads the contact's detail, then opens
 * `ContactModal` on `field`. While it loads, `opening` blocks other actions;
 * a failed load reports `failedAction`. A response for a superseded or
 * unmounted request is dropped.
 */
function useGapReviewEdit(
  setFailedAction: (failed: GapReviewFailedAction | null) => void
) {
  const [edit, setEdit] = useState<GapReviewEditState | null>(null);
  const [openingFor, setOpeningFor] = useState<string | null>(null);
  const opening = useRef(false);
  const requestSeq = useRef(0);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  const openEdit = useCallback(
    async (
      entityId: string,
      gapType: GapType,
      field: ContactModalFocusField
    ) => {
      const seq = ++requestSeq.current;
      opening.current = true;
      setOpeningFor(entityId);
      let result: Awaited<ReturnType<typeof contactClient.getDetail>>;
      try {
        result = await contactClient.getDetail({
          id: entityId,
          includeEmployment: true,
        });
      } catch {
        result = { success: false };
      }
      if (!mounted.current || seq !== requestSeq.current) return;
      opening.current = false;
      setOpeningFor(null);
      if (!result.success || !result.data?.contact) {
        setFailedAction({ entityId, gapType });
        return;
      }
      setEdit({
        contactId: entityId,
        focusField: field,
        initialData: buildContactModalInitialData(
          result.data.contact as unknown as Contact,
          companyNameOf(result.data.employment)
        ),
      });
    },
    [setFailedAction]
  );

  return { edit, setEdit, openingFor, opening, openEdit };
}

export function useGapReviewActions({
  onCompleted,
  fallbackFocus,
}: {
  onCompleted: (entityId: string) => void;
  fallbackFocus: () => void;
}): UseGapReviewActionsResult {
  const navigate = useNavigate();
  const [linkCompanyFor, setLinkCompanyFor] = useState<string | null>(null);
  const [failedAction, setFailedAction] =
    useState<GapReviewFailedAction | null>(null);
  const { edit, setEdit, openingFor, opening, openEdit } =
    useGapReviewEdit(setFailedAction);
  const trigger = useRef<Element | null>(null);
  // The dialog closes before it reports the link, so the target outlives the
  // open state.
  const linkTarget = useRef<string | null>(null);

  const clearFailure = useCallback((entityId: string) => {
    setFailedAction((prev) => (prev?.entityId === entityId ? null : prev));
  }, []);

  const runAction = useCallback(
    (entityId: string, gapType: GapType) => {
      if (opening.current) return;
      setFailedAction(null);
      trigger.current = document.activeElement;
      const target = REVIEW_GAP_ACTIONS[gapType];
      if (target.kind === 'notes') {
        navigate(`/contacts/${entityId}?tab=notes`);
      } else if (target.kind === 'linkCompany') {
        linkTarget.current = entityId;
        setLinkCompanyFor(entityId);
      } else {
        void openEdit(entityId, gapType, target.field);
      }
    },
    [navigate, openEdit, opening]
  );

  const closeEdit = useCallback(() => setEdit(null), [setEdit]);

  const completeEdit = useCallback(() => {
    const contactId = edit?.contactId;
    setEdit(null);
    if (contactId) {
      clearFailure(contactId);
      onCompleted(contactId);
    }
  }, [edit, setEdit, onCompleted, clearFailure]);

  const setLinkCompanyOpen = useCallback((open: boolean) => {
    if (!open) setLinkCompanyFor(null);
  }, []);

  // LinkCompanyDialog awaits onLinked, so keep the Promise contract.
  const completeLink = useCallback((): Promise<void> => {
    const contactId = linkTarget.current;
    if (contactId) {
      clearFailure(contactId);
      onCompleted(contactId);
    }
    return Promise.resolve();
  }, [onCompleted, clearFailure]);

  const handleDialogCloseAutoFocus = useCallback(
    (event: Event) => {
      const opener = trigger.current;
      trigger.current = null;
      if (opener && !opener.isConnected) {
        event.preventDefault();
        fallbackFocus();
      }
    },
    [fallbackFocus]
  );

  return {
    runAction,
    openingFor,
    failedAction,
    edit,
    closeEdit,
    completeEdit,
    linkCompanyFor,
    setLinkCompanyOpen,
    completeLink,
    handleDialogCloseAutoFocus,
    clearFailure,
  };
}
