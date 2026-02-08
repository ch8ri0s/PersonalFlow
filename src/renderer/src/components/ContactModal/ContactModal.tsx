/**
 * ContactModal - Unified contact creation/editing modal
 *
 * This facade component provides a single entry point for contact workflows:
 * - WizardVariant: Multi-step wizard (Information → Deduplication → Company)
 * - FormVariant: Single-form quick creation/editing
 *
 * Usage:
 * ```tsx
 * // Wizard mode (default for create)
 * <ContactModal variant="wizard" mode="create" open={true} onOpenChange={setOpen} onSubmit={handleSubmit} />
 *
 * // Form mode (streamlined)
 * <ContactModal variant="form" mode="create" displayMode="simple" open={true} onOpenChange={setOpen} onSubmit={handleSubmit} />
 * ```
 */

import React, { useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../ui';
import { WizardVariant } from './variants/WizardVariant';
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

/** Variant selection for the modal */
export type ContactModalVariant = 'wizard' | 'form';

/** Display mode for form variant */
export type FormDisplayMode = 'simple' | 'background' | 'full';

/** Base props shared by all variants */
interface BaseContactModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Mode: create new contact or update existing */
  mode: 'create' | 'update';
  /** Initial data to populate the form */
  initialData?: Partial<ContactFormData>;
  /** External submitting state (optional) */
  isSubmitting?: boolean;
}

/** Unified callback type that accepts both signatures */
type UnifiedOnSubmit =
  | ((data: ContactSubmissionData) => void | Promise<void>)
  | ((
      data: StreamlinedContactData,
      options: StreamlinedWorkflowOptions
    ) => void | Promise<void>);

/** Props for wizard variant (default when no variant specified) */
export interface WizardContactModalProps extends BaseContactModalProps {
  variant?: 'wizard' | undefined;
  /** Initial step for wizard (1-based) */
  initialStep?: number;
  /** Display mode (ignored in wizard variant) */
  displayMode?: FormDisplayMode;
  /** Contact ID (ignored in wizard variant) */
  contactId?: string;
  /** Callback when form is submitted */
  onSubmit: UnifiedOnSubmit;
}

/** Props for form variant */
export interface FormContactModalProps extends BaseContactModalProps {
  variant?: 'form';
  /** Initial step (ignored in form variant) */
  initialStep?: number;
  /** Display mode for form complexity */
  displayMode?: FormDisplayMode;
  /** Contact ID for edit mode */
  contactId?: string;
  /** Callback when form is submitted */
  onSubmit: UnifiedOnSubmit;
}

/** Union type for all ContactModal props */
export type ContactModalProps = WizardContactModalProps | FormContactModalProps;

// =============================================================================
// Component
// =============================================================================

// Component implementation with union type props
const ContactModalInternal = (props: ContactModalProps): React.ReactElement => {
  const { open, onOpenChange, isSubmitting, onSubmit } = props;

  const handleClose = useCallback(() => {
    if (!isSubmitting) {
      onOpenChange(false);
    }
  }, [isSubmitting, onOpenChange]);

  const handleCancel = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  // Determine variant (default to wizard for backward compatibility)
  const variant =
    'variant' in props && props.variant ? props.variant : 'wizard';

  // Type-narrow for proper variant rendering
  const renderContent = () => {
    if (variant === 'form' && 'variant' in props && props.variant === 'form') {
      // For form variant, onSubmit accepts 2 parameters
      const handleFormSubmit = async (
        data: StreamlinedContactData,
        options: StreamlinedWorkflowOptions
      ) => {
        // Call onSubmit with 2 parameters (it may be either signature, so try both)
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
      };

      return (
        <FormContent
          mode={props.mode}
          displayMode={props.displayMode}
          initialData={props.initialData}
          contactId={props.contactId}
          onSubmit={handleFormSubmit}
          onCancel={handleCancel}
          isSubmitting={props.isSubmitting}
        />
      );
    }
    // Default to wizard
    const wizardProps = props as WizardContactModalProps;
    const handleWizardSubmit = async (data: ContactSubmissionData) => {
      // Call onSubmit with 1 parameter (it may be either signature)
      if (onSubmit.length === 1) {
        await (
          onSubmit as (data: ContactSubmissionData) => void | Promise<void>
        )(data);
      } else {
        // Two-parameter signature - extract and call with both
        await (
          onSubmit as (
            data: StreamlinedContactData,
            options: StreamlinedWorkflowOptions
          ) => void | Promise<void>
        )(
          convertBackendToStreamlined(data.streamlinedData),
          convertContactModalToStreamlinedWorkflowOptions(data.workflowOptions)
        );
      }
    };

    return (
      <WizardContent
        mode={wizardProps.mode}
        initialData={wizardProps.initialData}
        initialStep={wizardProps.initialStep}
        onSubmit={handleWizardSubmit}
        onCancel={handleCancel}
        isSubmitting={wizardProps.isSubmitting}
      />
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        data-testid="contact-modal-dialog"
        className={getDialogClassName(variant)}
      >
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
};

export const ContactModal = ContactModalInternal;

// =============================================================================
// Variant Content Components
// =============================================================================

interface WizardContentProps {
  mode: 'create' | 'update';
  initialData?: Partial<ContactFormData>;
  initialStep?: number;
  onSubmit: (data: ContactSubmissionData) => void | Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

const WizardContent: React.FC<WizardContentProps> = ({
  mode,
  initialData,
  initialStep,
  onSubmit,
  onCancel,
  isSubmitting,
}) => {
  const modalTitle = mode === 'create' ? 'Add New Contact' : 'Edit Contact';
  const modalDescription =
    mode === 'create'
      ? 'Add a new contact to your network with detailed information.'
      : 'Update the contact information and save your changes.';

  return (
    <>
      <DialogHeader className="px-4 pt-4 pb-2 border-b bg-background">
        <DialogTitle>{modalTitle}</DialogTitle>
        <DialogDescription>{modalDescription}</DialogDescription>
      </DialogHeader>
      <div className="flex-1 overflow-y-auto min-h-0">
        <WizardVariant
          mode={mode}
          initialData={initialData}
          initialStep={initialStep}
          onSubmit={onSubmit}
          onCancel={onCancel}
          isSubmitting={isSubmitting}
        />
      </div>
    </>
  );
};

interface FormContentProps {
  mode: 'create' | 'update';
  displayMode?: FormDisplayMode;
  initialData?: Partial<ContactFormData>;
  contactId?: string;
  onSubmit: (
    data: StreamlinedContactData,
    options: StreamlinedWorkflowOptions
  ) => void | Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

const FormContent: React.FC<FormContentProps> = ({
  mode,
  displayMode = 'simple',
  initialData,
  contactId,
  onSubmit,
  onCancel,
  isSubmitting,
}) => {
  // Convert ContactFormData to StreamlinedContactData if needed
  const streamlinedInitialData = initialData
    ? convertToStreamlinedData(initialData)
    : undefined;

  return (
    <FormVariant
      mode={mode}
      displayMode={displayMode}
      initialData={streamlinedInitialData}
      contactId={contactId}
      onSubmit={onSubmit}
      onCancel={onCancel}
      isSubmitting={isSubmitting}
    />
  );
};

// =============================================================================
// Helpers
// =============================================================================

function getDialogClassName(variant: ContactModalVariant): string {
  if (variant === 'wizard') {
    return 'w-[90vw] h-[90vh] max-w-none max-h-none flex flex-col overflow-hidden';
  }
  return 'max-w-2xl max-h-[90vh] overflow-y-auto';
}

function convertEmails(
  emails: ContactFormData['emails']
): StreamlinedContactData['emails'] {
  if (!emails) return [];
  return emails
    .map((e) => ({
      value: e.value || '',
      isPrimary: e.isPrimary || false,
      type: e.type || 'work',
    }))
    .filter((e) => e.value);
}

function convertPhones(
  phones: ContactFormData['phones']
): StreamlinedContactData['phones'] {
  if (!phones) return [];
  return phones
    .map((p) => ({
      value: p.value || '',
      isPrimary: p.isPrimary || false,
      type: p.type || 'mobile',
    }))
    .filter((p) => p.value);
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

/** Convert BackendContactData to StreamlinedContactData */
function convertBackendToStreamlined(
  data: BackendContactData
): StreamlinedContactData {
  return {
    firstName: data.first_name,
    lastName: data.last_name,
    jobTitle: data.job_title,
    companyName: data.company,
    notes: data.notes,
    linkedinUrl: data.linkedin_url,
    emails: data.emails.map((e) => ({
      value: e.address,
      type: e.type,
      isPrimary: e.is_primary,
    })),
    phones: data.phones.map((p) => ({
      value: p.number,
      type: p.type,
      isPrimary: p.is_primary,
    })),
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

/** Convert ContactModalWorkflowOptions to StreamlinedWorkflowOptions */
function convertContactModalToStreamlinedWorkflowOptions(
  options: ContactModalWorkflowOptions
): StreamlinedWorkflowOptions {
  return {
    skipDuplicateCheck: options.skipDuplicateCheck,
    skipCompanyExtraction: options.skipCompanyExtraction,
    backgroundMode: options.backgroundMode,
    skipEnrichment: false,
    autoConfirm: false,
    enableNotifications: true,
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
