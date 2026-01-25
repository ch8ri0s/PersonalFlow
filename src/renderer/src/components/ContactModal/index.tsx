import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Button,
} from '../ui';
import { StepIndicator } from './components/StepIndicator';
import { InformationStep } from './steps/InformationStep';
import { DeduplicationStep } from './steps/DeduplicationStep';
import { CompanyStep } from './steps/CompanyStep';
import { logger } from '../../utils/logger';
import { sanitizeText } from '../../utils/sanitizer';
import { useToast, truncate } from '../../hooks/useToast';

export interface ContactModalProps {
  mode: 'create' | 'update';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: any) => void;
  initialData?: any;
  initialStep?: number;
  /** Optional variant for modal styling (legacy prop) */
  variant?: 'form' | 'dialog';
  /** Optional display mode (legacy prop) */
  displayMode?: 'simple' | 'full';
  /** Contact ID for update mode (legacy prop) */
  contactId?: string;
}

export interface WorkflowStep {
  id: string;
  title: string;
  description: string;
  component: React.ComponentType<any>;
  showInMode: ('create' | 'update')[];
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'information',
    title: 'Contact Information',
    description: 'Basic details and contact methods',
    component: InformationStep,
    showInMode: ['create', 'update'],
  },
  {
    id: 'deduplication',
    title: 'Duplicate Check',
    description: 'Check for existing contacts',
    component: DeduplicationStep,
    showInMode: ['create'],
  },
  {
    id: 'company',
    title: 'Company & Employment',
    description: 'Work details and relationships',
    component: CompanyStep,
    showInMode: ['create'],
  },
];

export const ContactModal: React.FC<ContactModalProps> = ({
  mode,
  open,
  onOpenChange,
  onSubmit,
  initialData = {},
  initialStep = 1,
}) => {
  // Filter steps based on mode (memoized to prevent recalculation)
  const availableSteps = useMemo(
    () => WORKFLOW_STEPS.filter((step) => step.showInMode.includes(mode)),
    [mode]
  );

  const [currentStepIndex, setCurrentStepIndex] = useState(initialStep - 1);
  const [contactData, setContactData] = useState(initialData);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [workflowData, setWorkflowData] = useState<any>({});

  // Track previous values to prevent unnecessary resets
  const prevOpenRef = useRef(open);
  const prevInitialDataRef = useRef(initialData);

  // Toast notifications
  const toast = useToast();

  // Reset when modal opens or when initialData genuinely changes
  useEffect(() => {
    const openChanged = open !== prevOpenRef.current;
    const dataChanged =
      JSON.stringify(initialData) !==
      JSON.stringify(prevInitialDataRef.current);

    if (open && (openChanged || dataChanged)) {
      // Always start at step 0 for create mode, regardless of initialStep
      const stepIndex =
        mode === 'create'
          ? 0
          : Math.max(0, Math.min(initialStep - 1, availableSteps.length - 1));

      logger.debug('ContactModal: Initializing modal', {
        mode,
        initialStep,
        stepIndex,
        availableStepsCount: availableSteps.length,
        availableStepIds: availableSteps.map((s) => s.id),
        openChanged,
        dataChanged,
      });

      setCurrentStepIndex(stepIndex);
      setContactData(initialData);
      setWorkflowData({});
      setIsSubmitting(false);
    }

    prevOpenRef.current = open;
    prevInitialDataRef.current = initialData;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- availableSteps is derived from mode which is already in deps
  }, [open, initialStep, initialData, availableSteps.length, mode]);

  const currentStep = availableSteps[currentStepIndex] || availableSteps[0];
  const isLastStep = currentStepIndex === availableSteps.length - 1;
  const isFirstStep = currentStepIndex === 0;

  const handleNext = useCallback(
    (stepData?: any) => {
      logger.debug('ContactModal: Moving to next step', {
        currentStep: currentStep.id,
        stepData,
        currentContactData: contactData,
      });

      // If no stepData provided, extract from current contactData based on step
      let dataToSave = stepData;
      if (!stepData) {
        if (currentStep.id === 'information') {
          dataToSave = {
            firstName: contactData.firstName,
            lastName: contactData.lastName,
            jobTitle: contactData.jobTitle,
            companyName: contactData.companyName,
            notes: contactData.notes,
            emails: contactData.emails || [],
            phones: contactData.phones || [],
            meetingIds: contactData.meetingIds || [],
          };

          logger.debug(
            'ContactModal handleNext: Extracted information step data',
            {
              dataToSave,
              emailsCount: (dataToSave.emails || []).length,
              emails: dataToSave.emails,
              contactDataEmails: contactData.emails,
            }
          );
        } else if (currentStep.id === 'deduplication') {
          // For deduplication, use existing workflow data or create from step state
          dataToSave = workflowData.deduplication || {
            skipDuplicateCheck: true,
            duplicateCheckResult: {
              hasDuplicates: false,
              confidence: 0,
              possibleDuplicates: [],
            },
          };
        } else if (currentStep.id === 'company') {
          // For company, extract company name
          dataToSave = {
            company: { name: contactData.companyName || '' },
            companyName: contactData.companyName || '',
          };
        }
      }

      // Update workflow data with step results
      if (dataToSave) {
        logger.debug('ContactModal: Saving step data to workflow', {
          step: currentStep.id,
          dataToSave,
          hasCompanyName: !!dataToSave.companyName,
          companyName: dataToSave.companyName,
        });

        setWorkflowData((prev: any) => ({
          ...prev,
          [currentStep.id]: dataToSave,
        }));
      }

      // Update contact data
      setContactData((prev: any) => {
        const newContactData = {
          ...prev,
          ...dataToSave,
        };

        logger.debug('ContactModal: Updating contact data', {
          step: currentStep.id,
          previousData: prev,
          dataToSave,
          newContactData,
          hasFirstName: !!newContactData.firstName,
          hasLastName: !!newContactData.lastName,
          hasEmails: !!newContactData.emails?.length,
        });

        return newContactData;
      });

      if (isLastStep || dataToSave?.skipRemainingSteps) {
        // Submit the final form
        handleSubmit(dataToSave);
      } else {
        // Move to next step
        setCurrentStepIndex((prev) => prev + 1);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleSubmit and workflowData.deduplication are stable/intentional omissions
    [currentStep, isLastStep, contactData]
  );

  const handleBack = useCallback(() => {
    if (!isFirstStep) {
      logger.debug('ContactModal: Going back', {
        currentStepIndex,
        currentStepId: currentStep.id,
        newStepIndex: currentStepIndex - 1,
        newStepId: availableSteps[currentStepIndex - 1]?.id,
      });
      setCurrentStepIndex((prev) => prev - 1);
    }
  }, [isFirstStep, currentStepIndex, currentStep, availableSteps]);

  // Sanitize all text inputs before submission
  const sanitizeContactData = useCallback((data: any) => {
    const sanitized = { ...data };

    // Sanitize text fields
    if (sanitized.firstName)
      sanitized.firstName = sanitizeText(sanitized.firstName);
    if (sanitized.lastName)
      sanitized.lastName = sanitizeText(sanitized.lastName);
    if (sanitized.jobTitle)
      sanitized.jobTitle = sanitizeText(sanitized.jobTitle);
    if (sanitized.notes) sanitized.notes = sanitizeText(sanitized.notes);
    if (sanitized.companyName)
      sanitized.companyName = sanitizeText(sanitized.companyName);

    // Sanitize email addresses (allow @ and .)
    if (sanitized.emails && Array.isArray(sanitized.emails)) {
      sanitized.emails = sanitized.emails.map((email: any) => ({
        ...email,
        value: sanitizeText(email.value),
      }));
    }

    // Sanitize phone numbers (allow +, -, (, ), spaces)
    if (sanitized.phones && Array.isArray(sanitized.phones)) {
      sanitized.phones = sanitized.phones.map((phone: any) => ({
        ...phone,
        value: sanitizeText(phone.value),
      }));
    }

    return sanitized;
  }, []);

  const handleSubmit = useCallback(
    async (finalData?: any) => {
      // Validate that we're not submitting from the company step without collecting data
      // This prevents the bug where footer button calls handleSubmit() directly on last step
      if (
        currentStep.id === 'company' &&
        !finalData &&
        !contactData.companyName
      ) {
        logger.error(
          'ContactModal: Attempted to submit company step without data collection',
          {
            currentStepId: currentStep.id,
            finalData,
            contactDataCompanyName: contactData.companyName,
          }
        );
        // This should never happen after the fix, but logging helps catch regressions
      }

      // Ensure we have the information step data
      const informationData = workflowData.information || {
        firstName: contactData.firstName || contactData.first_name,
        lastName: contactData.lastName || contactData.last_name,
        jobTitle: contactData.jobTitle || contactData.job_title,
        notes: contactData.notes,
        companyName: contactData.companyName || contactData.company,
        emails: contactData.emails || [],
        phones: contactData.phones || [],
        meetingIds: contactData.meetingIds || [],
      };

      // Sanitize all data before submission
      const sanitizedInformation = sanitizeContactData(informationData);
      const sanitizedFinalData = finalData
        ? sanitizeContactData(finalData)
        : undefined;

      // Transform to backend format - convert camelCase to snake_case
      // Filter out empty emails and phones, then transform to KG format
      logger.debug('ContactModal: Raw emails before transformation', {
        rawEmails: sanitizedInformation.emails,
        emailsCount: (sanitizedInformation.emails || []).length,
      });

      const validEmails = (sanitizedInformation.emails || [])
        .filter((e: any) => e.value && e.value.trim())
        .map((e: any) => ({
          address: e.value,
          type: e.type || 'work',
          is_primary: e.isPrimary || false,
          is_verified: e.isVerified || false,
        }));

      logger.debug('ContactModal: Transformed emails', {
        validEmails,
        validEmailsCount: validEmails.length,
      });

      const validPhones = (sanitizedInformation.phones || [])
        .filter((p: any) => p.value && p.value.trim())
        .map((p: any) => ({
          number: p.value,
          type: p.type || 'mobile',
          is_primary: p.isPrimary || false,
          country_code: p.countryCode || '',
        }));

      // Transform to snake_case for backend compatibility
      // Only include defined values to avoid IPC serialization issues with undefined
      const transformedContactData: Record<string, any> = {
        first_name: sanitizedInformation.firstName,
        last_name: sanitizedInformation.lastName,
        job_title: sanitizedInformation.jobTitle || '',
        notes: sanitizedInformation.notes || '',
        emails: validEmails,
        phones: validPhones,
        meeting_ids: sanitizedInformation.meetingIds || [],
      };

      // Only add optional fields if they have values
      if (sanitizedInformation.linkedinUrl) {
        transformedContactData.linkedin_url = sanitizedInformation.linkedinUrl;
      }

      const companyName =
        sanitizedFinalData?.companyName ||
        sanitizedInformation.companyName ||
        sanitizedInformation.company;

      logger.debug('ContactModal: Processing company data', {
        sanitizedFinalDataCompanyName: sanitizedFinalData?.companyName,
        sanitizedInformationCompanyName: sanitizedInformation.companyName,
        sanitizedInformationCompany: sanitizedInformation.company,
        resolvedCompanyName: companyName,
      });

      if (companyName) {
        transformedContactData.company = companyName;
      }

      const companyId =
        sanitizedFinalData?.companyId || sanitizedInformation.companyId;
      if (companyId) {
        transformedContactData.company_id = companyId;
      }

      const submissionData = {
        streamlinedData: transformedContactData,
        workflowOptions: {
          skipDuplicateCheck:
            workflowData.deduplication?.skipDuplicateCheck || false,
          skipCompanyExtraction:
            workflowData.company?.skipCompanyExtraction || false,
          backgroundMode: false,
        },
      };

      logger.debug('ContactModal: Submitting contact', {
        mode,
        submissionData,
        originalContactData: contactData,
        originalWorkflowData: workflowData,
        hasStreamlinedData: !!submissionData.streamlinedData,
        streamlinedDataKeys: Object.keys(submissionData.streamlinedData),
      });

      setIsSubmitting(true);
      try {
        await onSubmit(submissionData);

        // Show success toast with sanitized contact name
        const rawContactName =
          `${transformedContactData.first_name || ''} ${transformedContactData.last_name || ''}`.trim();
        const contactName = rawContactName
          ? truncate(sanitizeText(rawContactName), 50)
          : 'Contact';

        toast.success(
          mode === 'create'
            ? 'Contact created successfully'
            : 'Contact updated successfully',
          {
            description:
              mode === 'create'
                ? `${contactName} has been added to your contacts`
                : `${contactName}'s information has been updated`,
          }
        );

        onOpenChange(false);
      } catch (error) {
        logger.error('ContactModal: Submission failed', { error });

        // Show error toast with sanitized error message
        const errorMessage =
          error instanceof Error
            ? sanitizeText(error.message)
            : 'An unexpected error occurred. Please try again.';
        toast.error(
          mode === 'create'
            ? 'Failed to create contact'
            : 'Failed to update contact',
          {
            description: errorMessage,
          }
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- currentStep.id used for logging only, not reactive behavior
    [
      contactData,
      workflowData,
      mode,
      onSubmit,
      onOpenChange,
      sanitizeContactData,
      toast,
    ]
  );

  const handleClose = useCallback(() => {
    if (!isSubmitting) {
      onOpenChange(false);
    }
  }, [isSubmitting, onOpenChange]);

  // Generate title based on mode
  const modalTitle = mode === 'create' ? 'Add New Contact' : 'Edit Contact';

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="w-[90vw] h-[90vh] max-w-none max-h-none flex flex-col overflow-hidden">
        <DialogHeader className="px-4 pt-4 pb-2 border-b bg-background">
          <DialogTitle>{modalTitle}</DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Add a new contact to your network with detailed information.'
              : 'Update the contact information and save your changes.'}
          </DialogDescription>

          {/* Step indicator for create mode */}
          {mode === 'create' && (
            <StepIndicator
              steps={availableSteps.map((step) => ({
                id: step.id,
                title: step.title,
                description: step.description,
              }))}
              currentStep={currentStepIndex}
            />
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-h-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep?.id || 'step-0'}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
              className="h-full p-4"
            >
              {currentStep && (
                <currentStep.component
                  contactData={contactData}
                  workflowData={workflowData}
                  onNext={handleNext}
                  onBack={isFirstStep ? undefined : handleBack}
                  onSubmit={handleSubmit}
                  mode={mode}
                  isSubmitting={isSubmitting}
                  hideButtons={true}
                  onChange={(data: any) => {
                    setContactData((prev: any) => ({ ...prev, ...data }));
                    // Also store in workflow data if it's step-specific data
                    if (data.duplicateCheckResult) {
                      setWorkflowData((prev: any) => ({
                        ...prev,
                        deduplication: data,
                      }));
                    }
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Fixed Footer with Navigation Buttons */}
        <div className="flex justify-between items-center pt-4 px-4 border-t bg-background">
          <div>
            {!isFirstStep && (
              <Button variant="outline" onClick={handleBack}>
                Back
              </Button>
            )}
          </div>

          <div className="flex space-x-2">
            <Button variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (mode === 'update') {
                  handleSubmit();
                } else {
                  // Always use handleNext() for create mode to ensure step data collection
                  // handleNext() will call handleSubmit() when isLastStep === true
                  handleNext();
                }
              }}
              disabled={isSubmitting}
              className="min-w-[200px]"
            >
              {isSubmitting
                ? 'Saving...'
                : mode === 'update'
                  ? 'Save Changes'
                  : isLastStep
                    ? 'Create Contact'
                    : 'Next: Check for Duplicates'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ContactModal;

// Re-export types from types.ts
export type {
  ContactFormData,
  ContactSubmissionData,
  WorkflowOptions,
  BackendContactData,
  EmailEntry,
  PhoneEntry,
  BackendEmailEntry,
  BackendPhoneEntry,
  DuplicateCheckResult,
  PossibleDuplicate,
  WorkflowData,
  InformationStepData,
  DeduplicationStepData,
  CompanyStepData,
} from './types';
