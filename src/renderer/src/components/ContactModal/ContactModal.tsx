// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactModal - Unified contact creation/editing modal
 *
 * Single FormVariant for both create and edit workflows.
 * Features built-in dedup/merge/company dialogs.
 *
 * Usage:
 * ```tsx
 * <ContactModal mode="create" open={true} onOpenChange={setOpen} onSubmit={handleSubmit} />
 * <ContactModal mode="update" displayMode="simple" contactId="abc" open={true} onOpenChange={setOpen} onSubmit={handleSubmit} />
 * ```
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { Dialog, DialogContent } from '../ui';
import { FormVariant } from './variants/FormVariant';
import type {
  ContactFormData,
  ContactSubmissionData,
  BackendContactData,
  WorkflowOptions as ContactModalWorkflowOptions,
} from './types';
import type {
  StreamlinedContactData,
  WorkflowOptions as StreamlinedWorkflowOptions,
} from '../../types/streamlinedContact';

// =============================================================================
// Types
// =============================================================================

/** Display mode for form variant */
export type FormDisplayMode = 'simple' | 'background' | 'full';

/** Story 49.3 — a field the edit form can focus once open. */
export type ContactModalFocusField = 'email' | 'phone' | 'linkedinUrl';

/** Unified callback type that accepts both signatures */
type UnifiedOnSubmit =
  | ((data: ContactSubmissionData) => void | Promise<void>)
  | ((
      data: StreamlinedContactData,
      options: StreamlinedWorkflowOptions
    ) => void | Promise<void>);

/** Props for the ContactModal component */
export interface ContactModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Mode: create new contact or update existing */
  mode: 'create' | 'update';
  /** Display mode for form complexity */
  displayMode?: FormDisplayMode;
  /** Initial data to populate the form */
  initialData?: Partial<ContactFormData>;
  /** Contact ID for edit mode */
  contactId?: string;
  /**
   * Callback fired AFTER FormVariant's workflow has already created/updated
   * the contact (useStreamlinedWorkflow) — a post-submit notification for
   * refresh/close only. Do NOT issue another create from this callback:
   * that double-submits the contact (regression pinned by
   * tests/e2e/navigation/keyboard-only-crud.spec.ts). Both the 1-arg
   * (ContactSubmissionData) and 2-arg (StreamlinedContactData, options)
   * signatures are notifications — arity only selects the payload shape.
   */
  onSubmit: UnifiedOnSubmit;
  /** External submitting state (optional) */
  isSubmitting?: boolean;
  /** @deprecated No longer used — kept for backward compatibility */
  variant?: string;
  /** @deprecated No longer used — kept for backward compatibility */
  initialStep?: number;
  /**
   * Story 49.3 — focus this field once the modal opens (Profile Gaps actions).
   * `linkedinUrl` lives in the advanced section, which is shown for it.
   */
  focusField?: ContactModalFocusField;
  /** Story 49.3 — lets the host redirect focus when the opening trigger unmounted. */
  onCloseAutoFocus?: (event: Event) => void;
}

// =============================================================================
// Component
// =============================================================================

const ContactModalInternal = (props: ContactModalProps): React.ReactElement => {
  const {
    open,
    onOpenChange,
    mode,
    displayMode = 'simple',
    initialData,
    contactId,
    onSubmit,
    isSubmitting,
    focusField,
    onCloseAutoFocus,
  } = props;

  const triggerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (open) {
      triggerRef.current = document.activeElement;
    } else if (triggerRef.current instanceof HTMLElement) {
      triggerRef.current.focus();
      triggerRef.current = null;
    }
  }, [open]);

  const handleClose = useCallback(() => {
    if (!isSubmitting) {
      onOpenChange(false);
    }
  }, [isSubmitting, onOpenChange]);

  const handleCancel = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const handleOpenAutoFocus = useCallback(
    (event: Event) => {
      if (!focusField || !(event.target instanceof HTMLElement)) return;
      const target = findFocusFieldInput(event.target, focusField);
      if (target) {
        event.preventDefault();
        target.focus();
      }
    },
    [focusField]
  );

  // Convert ContactFormData to StreamlinedContactData if needed
  const streamlinedInitialData = initialData
    ? convertToStreamlinedData(initialData)
    : undefined;

  const handleFormSubmit = useCallback(
    async (
      data: StreamlinedContactData,
      options: StreamlinedWorkflowOptions
    ) => {
      if (onSubmit.length === 2) {
        await (
          onSubmit as (
            data: StreamlinedContactData,
            options: StreamlinedWorkflowOptions
          ) => void | Promise<void>
        )(data, options);
      } else {
        // Legacy single-parameter signature - convert to ContactSubmissionData
        await (
          onSubmit as (data: ContactSubmissionData) => void | Promise<void>
        )({
          streamlinedData: convertStreamlinedToBackend(data),
          workflowOptions:
            convertStreamlinedToContactModalWorkflowOptions(options),
        });
      }
    },
    [onSubmit]
  );

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        data-testid="contact-modal-dialog"
        className="max-w-2xl max-h-[90vh] flex flex-col overflow-hidden rounded-xl bg-background! border border-border/50 shadow-2xl"
        overlayClassName="bg-black/20 backdrop-blur-[2px]"
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <FormVariant
          mode={mode}
          displayMode={focusField === 'linkedinUrl' ? 'full' : displayMode}
          initialData={streamlinedInitialData}
          contactId={contactId}
          onSubmit={handleFormSubmit}
          onCancel={handleCancel}
          isSubmitting={isSubmitting}
        />
      </DialogContent>
    </Dialog>
  );
};

export const ContactModal = ContactModalInternal;

// =============================================================================
// Helpers
// =============================================================================

/** The first empty input for the field (the row to fill), else its first input. */
function findFocusFieldInput(
  container: HTMLElement,
  field: ContactModalFocusField
): HTMLInputElement | null {
  const inputs = Array.from(
    container.querySelectorAll<HTMLInputElement>(
      `input[data-focus-field="${field}"]`
    )
  );
  return inputs.find((input) => input.value === '') ?? inputs[0] ?? null;
}

function convertEmails(
  emails: ContactFormData['emails']
): StreamlinedContactData['emails'] {
  if (!emails) return [];
  // Preserve `id` so the form can tell the update diff which rows are
  // existing (to keep/update/remove) vs new. Dropping it causes the diff
  // to classify every row as new and send `add_emails` for all of them,
  // doubling the count on every save.
  return emails
    .map((e) => ({
      id: e.id,
      value: e.value || '',
      isPrimary: e.isPrimary || false,
      type: e.type || 'work',
    }))
    .filter((e) => e.value || e.id);
}

function convertPhones(
  phones: ContactFormData['phones']
): StreamlinedContactData['phones'] {
  if (!phones) return [];
  return phones
    .map((p) => ({
      id: p.id,
      value: p.value || '',
      isPrimary: p.isPrimary || false,
      type: p.type || 'mobile',
    }))
    .filter((p) => p.value || p.id);
}

function extractCompanyName(
  data: Partial<ContactFormData>
): string | undefined {
  if (data.companyName) return data.companyName;
  if (typeof data.company === 'string') return data.company;
  return data.company?.name;
}

function convertToStreamlinedData(
  data: Partial<ContactFormData>
): Partial<StreamlinedContactData> {
  return {
    firstName: data.firstName || data.first_name || '',
    lastName: data.lastName || data.last_name || '',
    jobTitle: data.jobTitle || data.job_title,
    companyName: extractCompanyName(data),
    notes: data.notes,
    linkedinUrl: data.linkedinUrl,
    emails: convertEmails(data.emails),
    phones: convertPhones(data.phones),
  };
}

/** Convert StreamlinedContactData to BackendContactData */
function convertStreamlinedToBackend(
  data: StreamlinedContactData
): BackendContactData {
  return {
    first_name: data.firstName || '',
    last_name: data.lastName || '',
    job_title: data.jobTitle || '',
    notes: data.notes || '',
    emails: (data.emails || []).map((e) => ({
      address: e.value,
      type: e.type || 'work',
      is_primary: e.isPrimary || false,
      is_verified: false,
    })),
    phones: (data.phones || []).map((p) => ({
      number: p.value,
      type: p.type || 'mobile',
      is_primary: p.isPrimary || false,
      country_code: '',
    })),
    meeting_ids: [],
    linkedin_url: data.linkedinUrl,
    company: data.companyName,
  };
}

/** Convert StreamlinedWorkflowOptions to ContactModalWorkflowOptions */
function convertStreamlinedToContactModalWorkflowOptions(
  options: StreamlinedWorkflowOptions
): ContactModalWorkflowOptions {
  return {
    skipDuplicateCheck: options.skipDuplicateCheck,
    skipCompanyExtraction: options.skipCompanyExtraction,
    backgroundMode: options.backgroundMode || false,
  };
}

// =============================================================================
// Exports
// =============================================================================

// Re-export types for external consumers
export type {
  ContactFormData,
  ContactSubmissionData,
  WorkflowStep,
  WorkflowData,
  EmailEntry,
  PhoneEntry,
} from './types';
