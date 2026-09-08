// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { contactClient, workflowContactClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import { useUnifiedMutation } from './useUnifiedData';
import {
  computeEmailDiff,
  computePhoneDiff,
  toBackendStreamlinedData,
  buildWorkflowUpdateContactData,
  toSparseMethodDiff,
} from './useStreamlinedWorkflow.transforms';
import {
  routeCreateConfirmation,
  type CreateConfirmationPayload,
} from './useStreamlinedWorkflow.confirmation';
import { createContactSkippingDuplicates } from './useStreamlinedWorkflow.create';
import type {
  CompanyExtractionData,
  UseStreamlinedWorkflowReturn,
  WorkflowResult,
} from './useStreamlinedWorkflow.types';

export type {
  CompanyExtractionData,
  UseStreamlinedWorkflowReturn,
  WorkflowResult,
} from './useStreamlinedWorkflow.types';

export {
  computeEmailDiff,
  computePhoneDiff,
  toBackendStreamlinedData,
} from './useStreamlinedWorkflow.transforms';
import type {
  StreamlinedContactData,
  WorkflowOptions,
  DuplicateContact,
  ConfirmationData,
} from '../../types/streamlinedContact';

export const useStreamlinedWorkflow = (): UseStreamlinedWorkflowReturn => {
  const { t } = useTranslation();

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

  const applyConfirmationRoute = useCallback(
    (
      data: CreateConfirmationPayload | undefined,
      workflowOptions: WorkflowOptions
    ) => {
      const route = routeCreateConfirmation(data, workflowOptions);
      if (route.showCompanyDialog) {
        setCompanyExtractionData(route.companyExtraction);
        setShowCompanyDialog(true);
      } else if (route.showMergeDialog) {
        setSelectedDuplicate(route.selectedDuplicate as DuplicateContact);
        setShowMergeDialog(true);
      } else if (route.showConfirmation) {
        setShowConfirmation(true);
        if (route.startTimer) startConfirmationTimer();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- startConfirmationTimer below
    []
  );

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
        const result = await createContactMutationHook.mutate({
          entityType: 'contact',
          operation: 'create',
          data: {
            streamlinedData: toBackendStreamlinedData(formData),
            workflowOptions,
          },
        });
        if (!result) {
          throw new Error(t('contacts.workflow.failedToCreate'));
        }
        if (result.requiresConfirmation && result.confirmationData) {
          setConfirmationData(result.confirmationData);
          applyConfirmationRoute(
            result.confirmationData as CreateConfirmationPayload,
            workflowOptions
          );
        }
        return {
          success: true,
          contactId: result.contactId,
          requiresConfirmation: result.requiresConfirmation,
          confirmationData: result.confirmationData,
        };
      } catch (error: unknown) {
        const message =
          error instanceof Error
            ? error.message
            : t('contacts.workflow.failedToCreate');
        logger.error('useStreamlinedWorkflow: Contact creation failed', {
          error,
        });
        return { success: false, error: message };
      } finally {
        setIsSubmitting(false);
      }
    },
    [createContactMutationHook, applyConfirmationRoute, t]
  );

  const updateContact = useCallback(
    async (
      contactId: string,
      formData: StreamlinedContactData,
      _workflowOptions: WorkflowOptions,
      originalData?: Partial<StreamlinedContactData>
    ): Promise<WorkflowResult> => {
      setIsSubmitting(true);
      try {
        const emailDiff = originalData
          ? computeEmailDiff(originalData.emails || [], formData.emails || [])
          : { add: [], remove: [], update: [] };
        const phoneDiff = originalData
          ? computePhoneDiff(originalData.phones || [], formData.phones || [])
          : { add: [], remove: [], update: [] };
        const emails = toSparseMethodDiff(emailDiff);
        const phones = toSparseMethodDiff(phoneDiff);
        const result = await workflowContactClient.updateContact({
          contactId,
          contactData: buildWorkflowUpdateContactData(formData),
          addEmails: emails.add,
          removeEmails: emails.remove,
          updateEmails: emails.update,
          addPhones: phones.add,
          removePhones: phones.remove,
          updatePhones: phones.update,
        });
        if (!result.success) {
          throw new Error(
            result.error || t('contacts.workflow.failedToUpdate')
          );
        }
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
          } catch (companyError: unknown) {
            logger.error('useStreamlinedWorkflow: Company change failed', {
              contactId,
              error:
                companyError instanceof Error
                  ? companyError.message
                  : companyError,
            });
          }
        }
        return { success: true, contactId };
      } catch (error: unknown) {
        const message =
          error instanceof Error
            ? error.message
            : t('contacts.workflow.failedToUpdate');
        logger.error('useStreamlinedWorkflow: Contact update failed', {
          error,
        });
        return { success: false, error: message };
      } finally {
        setIsSubmitting(false);
      }
    },
    [t]
  );

  const runSkipDuplicateCreate = useCallback(
    async (
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions,
      successLog: string,
      failKey: string
    ) => {
      setIsSubmitting(true);
      try {
        const result = await createContactSkippingDuplicates({
          mutate: createContactMutationHook.mutate,
          formData,
          workflowOptions,
          successLog,
          failMessage: t(failKey),
        });
        resetWorkflow();
        return result;
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resetWorkflow below
    [createContactMutationHook.mutate, t]
  );

  const handleConfirmationProceed = useCallback(
    async (
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ) => {
      stopConfirmationTimer();
      await runSkipDuplicateCreate(
        formData,
        workflowOptions,
        'useStreamlinedWorkflow: Contact created after confirmation',
        'contacts.workflow.failedToCreateAfterConfirmation'
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runSkipDuplicateCreate]
  );

  const handleMergeComplete = useCallback(
    async (
      mergedData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ) => {
      await runSkipDuplicateCreate(
        mergedData,
        workflowOptions,
        'useStreamlinedWorkflow: Merged contact created successfully',
        'contacts.workflow.failedToCreateMerged'
      );
    },
    [runSkipDuplicateCreate]
  );

  const handleMergeSkip = useCallback(
    async (
      formData: StreamlinedContactData,
      workflowOptions: WorkflowOptions
    ) => {
      await runSkipDuplicateCreate(
        formData,
        workflowOptions,
        'useStreamlinedWorkflow: Contact created, skipping duplicates',
        'contacts.workflow.failedToCreate'
      );
    },
    [runSkipDuplicateCreate]
  );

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
        const result = await companyConfirmationMutationHook.mutate({
          entityType: 'contact',
          operation: 'companyConfirmation',
          data: {
            contactData: toBackendStreamlinedData(formData),
            companyDecision,
            workflowOptions,
          },
        });
        if (!result) {
          throw new Error(t('contacts.workflow.failedToCreateWithCompany'));
        }
        resetWorkflow();
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companyConfirmationMutationHook.mutate, t]
  );

  const startConfirmationTimer = useCallback(() => {
    stopConfirmationTimer();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopConfirmationTimer = useCallback(() => {
    if (timerRef) {
      window.clearInterval(timerRef);
      setTimerRef(null);
    }
    setConfirmationTimer(null);
  }, [timerRef]);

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
    isSubmitting,
    showConfirmation,
    showMergeDialog,
    showCompanyDialog,
    confirmationData,
    selectedDuplicate,
    companyExtractionData,
    confirmationTimer,
    createContact,
    updateContact,
    handleConfirmationProceed,
    handleMergeComplete,
    handleMergeSkip,
    handleCompanyConfirmation,
    setShowConfirmation,
    setShowMergeDialog,
    setShowCompanyDialog,
    setSelectedDuplicate,
    setCompanyExtractionData,
    startConfirmationTimer,
    stopConfirmationTimer,
    resetWorkflow,
  };
};
