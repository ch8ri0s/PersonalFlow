// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { contactClient, workflowContactClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import { useUnifiedMutation } from './useUnifiedData';
import {
  detectCountry,
  getRendererDefaultCountry,
} from '../../utils/phoneFormatter';
import type {
  StreamlinedContactData,
  WorkflowOptions,
  DuplicateContact,
  ConfirmationData,
} from '../../types/streamlinedContact';
import type { EmailEntry, PhoneEntry } from '../../types/domain/contact';

// =============================================================================
// Contact Method Diff Utilities
// =============================================================================

interface EmailDiff {
  add: Array<{ address: string; is_primary: boolean; type: string }>;
  remove: string[];
  update: Array<{
    id: string;
    address: string;
    is_primary: boolean;
    type: string;
  }>;
}

interface PhoneDiff {
  add: Array<{
    number: string;
    is_primary: boolean;
    type: string;
    country_code: string;
  }>;
  remove: string[];
  update: Array<{
    id: string;
    number: string;
    is_primary: boolean;
    type: string;
  }>;
}

/**
 * Compute diff between original and current email arrays.
 * - Items with id in original but not current → remove
 * - Items without id (new) → add
 * - Items with id in both, with changes → update
 */
export function computeEmailDiff(
  original: EmailEntry[],
  current: EmailEntry[]
): EmailDiff {
  const origById = new Map(original.filter((e) => e.id).map((e) => [e.id!, e]));
  const currById = new Map(current.filter((e) => e.id).map((e) => [e.id!, e]));

  const add = current
    .filter((e) => !e.id)
    .filter((e) => e.value)
    .map((e) => ({
      address: e.value,
      is_primary: e.isPrimary || false,
      type: e.type || 'work',
    }));

  const remove = original
    .filter((e) => e.id && !currById.has(e.id!))
    .map((e) => e.id!);

  const update = current
    .filter((e) => e.id && origById.has(e.id!))
    .filter((e) => {
      const orig = origById.get(e.id!)!;
      return (
        e.value !== orig.value ||
        e.isPrimary !== orig.isPrimary ||
        e.type !== orig.type
      );
    })
    .map((e) => ({
      id: e.id!,
      address: e.value,
      is_primary: e.isPrimary || false,
      type: e.type || 'work',
    }));

  return { add, remove, update };
}

/**
 * Compute diff between original and current phone arrays.
 * Same logic as computeEmailDiff but uses 'number' instead of 'address'.
 */
export function computePhoneDiff(
  original: PhoneEntry[],
  current: PhoneEntry[]
): PhoneDiff {
  const origById = new Map(original.filter((p) => p.id).map((p) => [p.id!, p]));
  const currById = new Map(current.filter((p) => p.id).map((p) => [p.id!, p]));

  // For brand-new phone rows the form doesn't stamp countryCode onto
  // the entry, so fall back to a best-effort detection from the typed
  // value (respects the + prefix) and ultimately to the user's
  // preferred region set on the formatter.
  const add = current
    .filter((p) => !p.id)
    .filter((p) => p.value)
    .map((p) => {
      const country =
        p.countryCode ||
        detectCountry(p.value || '') ||
        getRendererDefaultCountry();
      return {
        number: p.value,
        is_primary: p.isPrimary || false,
        type: p.type || 'mobile',
        country_code: country || '',
      };
    });

  const remove = original
    .filter((p) => p.id && !currById.has(p.id!))
    .map((p) => p.id!);

  const update = current
    .filter((p) => p.id && origById.has(p.id!))
    .filter((p) => {
      const orig = origById.get(p.id!)!;
      return (
        p.value !== orig.value ||
        p.isPrimary !== orig.isPrimary ||
        p.type !== orig.type
      );
    })
    .map((p) => ({
      id: p.id!,
      number: p.value,
      is_primary: p.isPrimary || false,
      type: p.type || 'mobile',
    }));

  return { add, remove, update };
}

// =============================================================================
// Backend Payload Transform
// =============================================================================

interface BackendStreamlinedContactData {
  first_name: string;
  last_name: string;
  job_title: string;
  company: string;
  notes: string;
  linkedin_url: string;
  emails: Array<{
    address: string;
    is_primary: boolean;
    type: string;
    is_verified: boolean;
  }>;
  phones: Array<{
    number: string;
    is_primary: boolean;
    type: string;
    country_code: string;
  }>;
}

/**
 * Transform renderer camelCase form data into the backend snake_case
 * shape expected by contact:streamlined:create
 * (schemas.workflow.streamlinedCreate): emails as {address, is_primary,
 * type, is_verified}, phones as {number, is_primary, type,
 * country_code}, empty rows filtered out.
 *
 * EVERY submit path through the streamlined pipeline MUST go through
 * this helper — submitting raw form data ({value, isPrimary} entries)
 * fails backend Zod validation and the contact is never created.
 */
export function toBackendStreamlinedData(
  formData: StreamlinedContactData
): BackendStreamlinedContactData {
  return {
    first_name: formData.firstName,
    last_name: formData.lastName,
    job_title: formData.jobTitle || '',
    company: formData.companyName || '',
    notes: formData.notes || '',
    linkedin_url: formData.linkedinUrl || '',
    emails: (formData.emails || [])
      .filter((e) => e.value)
      .map((e) => ({
        address: e.value,
        is_primary: e.isPrimary || false,
        type: e.type || 'work',
        is_verified: false,
      })),
    phones: (formData.phones || [])
      .filter((p) => p.value)
      .map((p) => ({
        number: p.value,
        is_primary: p.isPrimary || false,
        type: p.type || 'mobile',
        country_code: '',
      })),
  };
}

export interface WorkflowResult {
  success: boolean;
  contactId?: string;
  requiresConfirmation?: boolean;
  confirmationData?: ConfirmationData;
  error?: string;
}

export interface CompanyExtractionData {
  extractedCompanies: Array<{
    id?: string;
    name: string;
    domain?: string;
    confidence: number;
    source: 'domain' | 'signature' | 'ai_inference';
    isExisting: boolean;
  }>;
  selectedCompany?: {
    id?: string;
    name: string;
    isNew: boolean;
  };
}

export interface UseStreamlinedWorkflowReturn {
  // State
  isSubmitting: boolean;
  showConfirmation: boolean;
  showMergeDialog: boolean;
  showCompanyDialog: boolean;
  confirmationData: ConfirmationData | null;
  selectedDuplicate: DuplicateContact | null;
  companyExtractionData: CompanyExtractionData | null;
  confirmationTimer: number | null;

  // Actions
  createContact: (
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<WorkflowResult>;
  updateContact: (
    contactId: string,
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions,
    originalData?: Partial<StreamlinedContactData>
  ) => Promise<WorkflowResult>;
  handleConfirmationProceed: (
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<void>;
  handleMergeComplete: (
    mergedData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<void>;
  handleMergeSkip: (
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<void>;
  handleCompanyConfirmation: (
    formData: StreamlinedContactData,
    companyDecision: {
      action: 'create' | 'select' | 'skip';
      companyId?: string;
      companyName?: string;
    },
    workflowOptions: WorkflowOptions
  ) => Promise<void>;

  // State management
  setShowConfirmation: (show: boolean) => void;
  setShowMergeDialog: (show: boolean) => void;
  setShowCompanyDialog: (show: boolean) => void;
  setSelectedDuplicate: (duplicate: DuplicateContact | null) => void;
  setCompanyExtractionData: (data: CompanyExtractionData | null) => void;
  startConfirmationTimer: () => void;
  stopConfirmationTimer: () => void;

  // Cleanup
  resetWorkflow: () => void;
}

export const useStreamlinedWorkflow = (): UseStreamlinedWorkflowReturn => {
  const { t } = useTranslation();

  // State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [showCompanyDialog, setShowCompanyDialog] = useState(false);
  const [confirmationData, setConfirmationData] =
    useState<ConfirmationData | null>(null);
  const [selectedDuplicate, setSelectedDuplicate] =
    useState<DuplicateContact | null>(null);
  const [companyExtractionData, setCompanyExtractionData] =
    useState<CompanyExtractionData | null>(null);
  const [confirmationTimer, setConfirmationTimer] = useState<number | null>(
    null
  );
  const [timerRef, setTimerRef] = useState<number | null>(null);

  const createContactMutationHook = useUnifiedMutation();
  const companyConfirmationMutationHook = useUnifiedMutation();

  // Create contact through streamlined workflow
  const createContact = useCallback(
    async (
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ): Promise<WorkflowResult> => {
      setIsSubmitting(true);

      try {
        logger.info('useStreamlinedWorkflow: Creating contact', {
          name: `${formData.firstName} ${formData.lastName}`,
          options: workflowOptions,
        });

        // Transform frontend camelCase to backend snake_case
        // Schema expects: address (not value), number (not value), company (not company_name)
        const backendData = toBackendStreamlinedData(formData);

        const result = await createContactMutationHook.mutate({
          entityType: 'contact',
          operation: 'create',
          data: {
            streamlinedData: backendData,
            workflowOptions: workflowOptions,
          },
        });

        if (result) {
          // Check if confirmation is required
          if (result.requiresConfirmation && result.confirmationData) {
            setConfirmationData(result.confirmationData);

            // If company extraction requires confirmation, show company dialog
            if (
              result.confirmationData.companyExtraction?.extractedCompanies
                ?.length
            ) {
              setCompanyExtractionData(
                result.confirmationData.companyExtraction
              );
              setShowCompanyDialog(true);
            }
            // If duplicates found, show merge dialog instead of simple confirmation
            else if (result.confirmationData.duplicates?.length) {
              const bestDuplicate = result.confirmationData.duplicates.reduce(
                (best: any, current: any) =>
                  current.confidence > best.confidence ? current : best
              );
              setSelectedDuplicate(bestDuplicate);
              setShowMergeDialog(true);
            }
            // Show general confirmation dialog
            else {
              setShowConfirmation(true);

              // Start confirmation timer if in background mode
              if (workflowOptions.backgroundMode) {
                startConfirmationTimer();
              }
            }
          }

          return {
            success: true,
            contactId: result.contactId,
            requiresConfirmation: result.requiresConfirmation,
            confirmationData: result.confirmationData,
          };
        } else {
          throw new Error(t('contacts.workflow.failedToCreate'));
        }
      } catch (error: any) {
        logger.error('useStreamlinedWorkflow: Contact creation failed', {
          error,
        });
        return {
          success: false,
          error: error.message || t('contacts.workflow.failedToCreate'),
        };
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutation hook is stable, startConfirmationTimer defined below
    [createContactMutationHook.mutate]
  );

  // Update contact through streamlined workflow
  const updateContact = useCallback(
    async (
      contactId: string,
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions,
      originalData?: Partial<StreamlinedContactData>
    ): Promise<WorkflowResult> => {
      setIsSubmitting(true);

      try {
        logger.info('useStreamlinedWorkflow: Updating contact', {
          contactId,
          name: `${formData.firstName} ${formData.lastName}`,
          options: workflowOptions,
        });

        // Convert camelCase formData to snake_case contact_data for the workflow API
        const contactData: Record<string, any> = {};
        if (formData.firstName !== undefined)
          contactData.first_name = formData.firstName;
        if (formData.lastName !== undefined)
          contactData.last_name = formData.lastName;
        if (formData.jobTitle !== undefined)
          contactData.job_title = formData.jobTitle;
        if (formData.companyName !== undefined)
          contactData.company = formData.companyName;
        if (formData.notes !== undefined) contactData.notes = formData.notes;
        if (formData.linkedinUrl !== undefined)
          contactData.linkedin_url = formData.linkedinUrl;

        // Compute email/phone diffs if original data is available
        const emailDiff = originalData
          ? computeEmailDiff(originalData.emails || [], formData.emails || [])
          : { add: [], remove: [], update: [] };
        const phoneDiff = originalData
          ? computePhoneDiff(originalData.phones || [], formData.phones || [])
          : { add: [], remove: [], update: [] };

        // Call the workflow update contact API which properly handles all updates
        const result = await workflowContactClient.updateContact({
          contactId,
          contactData,
          addEmails: emailDiff.add.length ? emailDiff.add : undefined,
          removeEmails: emailDiff.remove.length ? emailDiff.remove : undefined,
          updateEmails: emailDiff.update.length ? emailDiff.update : undefined,
          addPhones: phoneDiff.add.length ? phoneDiff.add : undefined,
          removePhones: phoneDiff.remove.length ? phoneDiff.remove : undefined,
          updatePhones: phoneDiff.update.length ? phoneDiff.update : undefined,
        });

        if (!result.success) {
          throw new Error(
            result.error || t('contacts.workflow.failedToUpdate')
          );
        }

        // If company changed, trigger the changeCompany workflow
        // This closes previous employment (worked_at) and creates new (works_at)
        const companyChanged =
          originalData &&
          (formData.companyName !== originalData.companyName ||
            formData.companyId !== originalData.companyId);

        if (companyChanged && formData.companyName?.trim()) {
          try {
            await contactClient.changeCompany({
              contactId,
              companyId: formData.companyId || undefined,
              companyName: !formData.companyId
                ? formData.companyName
                : undefined,
            });
            logger.info('useStreamlinedWorkflow: Company change processed', {
              contactId,
              newCompany: formData.companyName,
              newCompanyId: formData.companyId,
            });
          } catch (companyError: any) {
            logger.error('useStreamlinedWorkflow: Company change failed', {
              contactId,
              error: companyError.message,
            });
            // Don't fail the entire update — contact data was saved successfully
          }
        }

        return {
          success: true,
          contactId: contactId,
        };
      } catch (error: any) {
        logger.error('useStreamlinedWorkflow: Contact update failed', {
          error,
        });
        return {
          success: false,
          error: error.message || t('contacts.workflow.failedToUpdate'),
        };
      } finally {
        setIsSubmitting(false);
      }
    },

    [t]
  );

  // Handle confirmation proceed (create anyway, ignoring duplicates)
  const handleConfirmationProceed = useCallback(
    async (
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ) => {
      setIsSubmitting(true);

      try {
        stopConfirmationTimer();

        const result = await createContactMutationHook.mutate({
          entityType: 'contact',
          operation: 'create',
          data: {
            streamlinedData: toBackendStreamlinedData(formData),
            workflowOptions: {
              ...workflowOptions,
              skipDuplicateCheck: true, // Skip duplicate check this time
            },
          },
        });

        if (result) {
          logger.info(
            'useStreamlinedWorkflow: Contact created after confirmation',
            {
              contactId: result.contactId,
            }
          );
          resetWorkflow();
          return result;
        } else {
          throw new Error(
            t('contacts.workflow.failedToCreateAfterConfirmation')
          );
        }
      } catch (error: any) {
        logger.error(
          'useStreamlinedWorkflow: Contact creation failed after confirmation',
          { error }
        );
        throw error;
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutation hook is stable, stopConfirmationTimer and resetWorkflow defined below
    [createContactMutationHook.mutate]
  );

  // Handle merge completion (create with merged data)
  const handleMergeComplete = useCallback(
    async (
      mergedData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ) => {
      setIsSubmitting(true);

      try {
        logger.info(
          'useStreamlinedWorkflow: Creating contact with merged data',
          {
            mergedContact: `${mergedData.firstName} ${mergedData.lastName}`,
          }
        );

        const result = await createContactMutationHook.mutate({
          entityType: 'contact',
          operation: 'create',
          data: {
            streamlinedData: toBackendStreamlinedData(mergedData),
            workflowOptions: {
              ...workflowOptions,
              skipDuplicateCheck: true, // Skip since we already handled duplicates
            },
          },
        });

        if (result) {
          logger.info(
            'useStreamlinedWorkflow: Merged contact created successfully',
            {
              contactId: result.contactId,
            }
          );
          resetWorkflow();
          return result;
        } else {
          throw new Error(t('contacts.workflow.failedToCreateMerged'));
        }
      } catch (error: any) {
        logger.error('useStreamlinedWorkflow: Merged contact creation failed', {
          error,
        });
        throw error;
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutation hook is stable, resetWorkflow defined below
    [createContactMutationHook.mutate]
  );

  // Handle merge skip (create new anyway)
  const handleMergeSkip = useCallback(
    async (
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ) => {
      setIsSubmitting(true);

      try {
        const result = await createContactMutationHook.mutate({
          entityType: 'contact',
          operation: 'create',
          data: {
            streamlinedData: toBackendStreamlinedData(formData),
            workflowOptions: {
              ...workflowOptions,
              skipDuplicateCheck: true,
            },
          },
        });

        if (result) {
          logger.info(
            'useStreamlinedWorkflow: Contact created, skipping duplicates',
            {
              contactId: result.contactId,
            }
          );
          resetWorkflow();
          return result;
        } else {
          throw new Error(t('contacts.workflow.failedToCreate'));
        }
      } catch (error: any) {
        logger.error(
          'useStreamlinedWorkflow: Contact creation failed after skipping duplicates',
          { error }
        );
        throw error;
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutation hook is stable, resetWorkflow defined below
    [createContactMutationHook.mutate]
  );

  // Handle company confirmation (create/select/skip company)
  const handleCompanyConfirmation = useCallback(
    async (
      formData: StreamlinedContactData,
      companyDecision: {
        action: 'create' | 'select' | 'skip';
        companyId?: string;
        companyName?: string;
      },
      workflowOptions: WorkflowOptions
    ) => {
      setIsSubmitting(true);

      try {
        logger.info('useStreamlinedWorkflow: Processing company confirmation', {
          companyAction: companyDecision.action,
          companyName: companyDecision.companyName,
        });

        const result = await companyConfirmationMutationHook.mutate({
          entityType: 'contact',
          operation: 'companyConfirmation',
          data: {
            contactData: toBackendStreamlinedData(formData),
            companyDecision,
            workflowOptions,
          },
        });

        if (result) {
          logger.info(
            'useStreamlinedWorkflow: Contact created with company confirmation',
            {
              contactId: result.contactId,
              companyAction: companyDecision.action,
            }
          );
          resetWorkflow();
          return result;
        } else {
          throw new Error(t('contacts.workflow.failedToCreateWithCompany'));
        }
      } catch (error: any) {
        logger.error('useStreamlinedWorkflow: Company confirmation failed', {
          error,
        });
        throw error;
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutation hook is stable, resetWorkflow defined below
    [companyConfirmationMutationHook.mutate]
  );

  // Timer management
  const startConfirmationTimer = useCallback(() => {
    stopConfirmationTimer(); // Clear any existing timer
    setConfirmationTimer(5);

    const interval = window.setInterval(() => {
      setConfirmationTimer((prev) => {
        if (prev === null || prev <= 1) {
          window.clearInterval(interval);
          setTimerRef(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    setTimerRef(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stopConfirmationTimer defined below
  }, []);

  const stopConfirmationTimer = useCallback(() => {
    if (timerRef) {
      window.clearInterval(timerRef);
      setTimerRef(null);
    }
    setConfirmationTimer(null);
  }, [timerRef]);

  // Reset all workflow state
  const resetWorkflow = useCallback(() => {
    setShowConfirmation(false);
    setShowMergeDialog(false);
    setShowCompanyDialog(false);
    setConfirmationData(null);
    setSelectedDuplicate(null);
    setCompanyExtractionData(null);
    stopConfirmationTimer();
  }, [stopConfirmationTimer]);

  return {
    // State
    isSubmitting,
    showConfirmation,
    showMergeDialog,
    showCompanyDialog,
    confirmationData,
    selectedDuplicate,
    companyExtractionData,
    confirmationTimer,

    // Actions
    createContact,
    updateContact,
    handleConfirmationProceed,
    handleMergeComplete,
    handleMergeSkip,
    handleCompanyConfirmation,

    // State management
    setShowConfirmation,
    setShowMergeDialog,
    setShowCompanyDialog,
    setSelectedDuplicate,
    setCompanyExtractionData,
    startConfirmationTimer,
    stopConfirmationTimer,

    // Cleanup
    resetWorkflow,
  };
};
