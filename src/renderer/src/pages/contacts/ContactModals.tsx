// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useLayoutEffect, useRef } from 'react';
import {
  ContactModal,
  type ContactSubmissionData,
} from '../../components/ContactModal';
import { Contact } from '../../types';
import type { ContactFormData } from '../../components/ContactModal/types';
import { mapContactToModalData } from './helpers/contactDataMapper';
import { logger } from '../../utils/logger';

/** Convert nullable Contact fields to a clean Partial<ContactFormData> */
function toFormData(contact: Partial<Contact>): Partial<ContactFormData> {
  const result: Partial<ContactFormData> = {};
  if (contact.firstName) result.firstName = contact.firstName;
  if (contact.lastName) result.lastName = contact.lastName;
  if (contact.jobTitle) result.jobTitle = contact.jobTitle;
  if (contact.companyName ?? contact.company) {
    result.companyName = (contact.companyName ?? contact.company) as string;
  }
  if (contact.notes) result.notes = contact.notes;
  if (contact.linkedinUrl) result.linkedinUrl = contact.linkedinUrl;
  return result;
}

interface ContactModalsProps {
  showAddModal: boolean;
  showEditModal: boolean;
  editingContact: Contact | null;
  submitting: boolean;
  onCloseModals: () => void;
  onCreateContact: (data: Partial<Contact>) => Promise<void>;
  onUpdateContact: (id: string, data: Partial<Contact>) => Promise<void>;
  refetch?: () => void;
  /** Initial data for contact creation (from search-to-create flow) */
  initialContactData?: Partial<Contact>;
}

export const ContactModals: React.FC<ContactModalsProps> = ({
  showAddModal,
  showEditModal,
  editingContact,
  submitting: _submitting,
  onCloseModals,
  onCreateContact: _onCreateContact,
  onUpdateContact: _onUpdateContact,
  refetch,
  initialContactData,
}) => {
  const handleEditSubmit = useCallback(
    async (_submissionData: ContactSubmissionData) => {
      onCloseModals();
    },
    [onCloseModals]
  );

  // FormVariant already creates the contact via useStreamlinedWorkflow.createContact()
  // This callback is called AFTER the workflow succeeds — just refresh and close
  const handleCreateSubmit = useCallback(
    async (_data: ContactSubmissionData) => {
      logger.debug(
        'ContactModals: Contact created by workflow hook, refreshing list'
      );
      refetch?.();
      onCloseModals();
    },
    [onCloseModals, refetch]
  );

  // Focus-restoration for modals that are conditionally mounted.
  //
  // ContactModal is only rendered when `showAddModal` / `showEditModal`
  // is true, so the modal's own React effects cannot observe the
  // true→false transition — by the time `false` would be seen, the
  // component has already unmounted. Radix's built-in focus-restore
  // path ALSO requires a <DialogTrigger> parent, which this
  // state-driven open flow bypasses. Net result: after Escape, focus
  // lands on <body> and fails WCAG 2.4.3 (Focus Order). See
  // tests/e2e/accessibility/focus-management.spec.ts:57.
  //
  // Handle it at the wrapper level, where we DO see the transition:
  //
  //   1. When a modal opens (false→true), capture the currently-focused
  //      element. It is the trigger button that was just clicked — the
  //      click handler synchronously called setShow*Modal(true), React
  //      re-renders us with the new prop, and this effect fires during
  //      the same commit where the button still holds focus (neither
  //      React nor Radix has blurred it yet at this point).
  //
  //   2. When the modal closes (true→false), the child unmounts. Use
  //      a double requestAnimationFrame to defer the restore past
  //      Radix's DialogPortal unmount, then focus the captured trigger.
  const addModalTriggerRef = useRef<HTMLElement | null>(null);
  const editModalTriggerRef = useRef<HTMLElement | null>(null);
  const prevShowAddModal = useRef(showAddModal);
  const prevShowEditModal = useRef(showEditModal);

  // useLayoutEffect fires synchronously during React's commit phase — before
  // the browser paints and before Playwright can observe the DOM. This means:
  //   open  (false→true): captures document.activeElement before Radix's
  //     useEffect moves focus into the dialog.
  //   close (true→false): restores focus to the trigger synchronously, so
  //     Playwright's waitFor({ state: 'hidden' }) resolves with focus already
  //     on the trigger rather than on <body>.
  useLayoutEffect(() => {
    const opened = !prevShowAddModal.current && showAddModal;
    const closed = prevShowAddModal.current && !showAddModal;
    prevShowAddModal.current = showAddModal;

    if (opened) {
      addModalTriggerRef.current = document.activeElement as HTMLElement | null;
      return;
    }
    if (closed && addModalTriggerRef.current) {
      const trigger = addModalTriggerRef.current;
      addModalTriggerRef.current = null;
      if (trigger.isConnected) {
        trigger.focus();
      }
    }
  }, [showAddModal]);

  useLayoutEffect(() => {
    const opened = !prevShowEditModal.current && showEditModal;
    const closed = prevShowEditModal.current && !showEditModal;
    prevShowEditModal.current = showEditModal;

    if (opened) {
      editModalTriggerRef.current =
        document.activeElement as HTMLElement | null;
      return;
    }
    if (closed && editModalTriggerRef.current) {
      const trigger = editModalTriggerRef.current;
      editModalTriggerRef.current = null;
      if (trigger.isConnected) {
        trigger.focus();
      }
    }
  }, [showEditModal]);

  return (
    <>
      {showAddModal && (
        <ContactModal
          mode="create"
          open={showAddModal}
          onOpenChange={(open) => !open && onCloseModals()}
          onSubmit={handleCreateSubmit}
          initialData={initialContactData ? toFormData(initialContactData) : {}}
        />
      )}
      {showEditModal && editingContact && (
        <ContactModal
          mode="update"
          open={showEditModal}
          onOpenChange={(open) => !open && onCloseModals()}
          contactId={editingContact.id}
          displayMode="simple"
          initialData={mapContactToModalData(editingContact)}
          onSubmit={handleEditSubmit}
        />
      )}
    </>
  );
};
