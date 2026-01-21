import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { useUnifiedMutation } from './useUnifiedData';
import type {
  StreamlinedContactData,
  WorkflowOptions,
  DuplicateContact,
  ConfirmationData,
} from '../../types/streamlinedContact';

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
    workflowOptions: WorkflowOptions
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
        const backendData = {
          first_name: formData.firstName,
          last_name: formData.lastName,
          job_title: formData.jobTitle || '',
          company_name: formData.companyName || '',
          notes: formData.notes || '',
          linkedin_url: formData.linkedinUrl || '',
          emails: formData.emails || [],
          phones: formData.phones || [],
        };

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
          throw new Error('Failed to create contact');
        }
      } catch (error: any) {
        logger.error('useStreamlinedWorkflow: Contact creation failed', {
          error,
        });
        return {
          success: false,
          error: error.message || 'Failed to create contact',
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
      workflowOptions: WorkflowOptions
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

        // Call the workflow update contact API which properly handles all updates
        const result = await window.kg.workflow.updateContact({
          contactId,
          contact_data: contactData,
          // TODO: Add email/phone diff logic when needed
          // add_emails, remove_emails, update_emails
          // add_phones, remove_phones, update_phones
        });

        if (result.success) {
          return {
            success: true,
            contactId: contactId,
          };
        } else {
          throw new Error(result.error || 'Failed to update contact');
        }
      } catch (error: any) {
        logger.error('useStreamlinedWorkflow: Contact update failed', {
          error,
        });
        return {
          success: false,
          error: error.message || 'Failed to update contact',
        };
      } finally {
        setIsSubmitting(false);
      }
    },
    []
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
            streamlinedData: formData,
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
          throw new Error('Failed to create contact after confirmation');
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
            streamlinedData: mergedData,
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
          throw new Error('Failed to create merged contact');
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
            streamlinedData: formData,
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
          throw new Error('Failed to create contact');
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
            contactData: formData,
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
          throw new Error('Failed to create contact with company confirmation');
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
