// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useState } from 'react';
import { validateContactForm } from '../../utils/contactValidation';
import { logger } from '../../utils/logger';
import {
  checkForDuplicates,
  getHighestConfidenceDuplicate,
  shouldShowMergeDialog,
} from '../../utils/duplicateDetection';
import type {
  UnifiedContactFormData,
  ContactMethodEntry,
  MeetingIDEntry,
  ContactModalState,
  ValidationError,
  DuplicateContact,
} from '../../types/UnifiedContactModal';

export interface UseContactFormArgs {
  mode: ContactModalState['mode'];
  initialData?: Partial<UnifiedContactFormData>;
  enrichmentData?: any;
  suggestionData?: any;
  open: boolean;
  onSubmit: (data: UnifiedContactFormData) => Promise<void>;
  onOpenChange: (open: boolean) => void;
  onDraftSave?: (data: UnifiedContactFormData) => void;
}

export interface UseContactFormResult {
  state: ContactModalState;
  setState: React.Dispatch<React.SetStateAction<ContactModalState>>;
  updateFormField: (field: keyof UnifiedContactFormData, value: any) => void;
  addContactMethod: (type: 'emails' | 'phones' | 'addresses') => void;
  removeContactMethod: (
    type: 'emails' | 'phones' | 'addresses',
    id: string
  ) => void;
  updateContactMethod: (
    type: 'emails' | 'phones' | 'addresses',
    id: string,
    value: string
  ) => void;
  addMeetingId: () => void;
  removeMeetingId: (id: string) => void;
  updateMeetingId: (
    id: string,
    field: keyof MeetingIDEntry,
    value: any
  ) => void;
  handleSubmitInternal: (skipDuplicateCheck?: boolean) => Promise<void>;
  duplicateUI: {
    isChecking: boolean;
    setIsChecking: (v: boolean) => void;
    showMergeDialog: boolean;
    setShowMergeDialog: (v: boolean) => void;
    selectedDuplicateForMerge: DuplicateContact | null;
    setSelectedDuplicateForMerge: (d: DuplicateContact | null) => void;
    serverDedupNotice: string | null;
    setServerDedupNotice: (s: string | null) => void;
  };
}

export function useContactForm(args: UseContactFormArgs): UseContactFormResult {
  const {
    mode,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Reserved for future pre-fill functionality
    initialData = {},
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Reserved for future enrichment features
    enrichmentData,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Reserved for future suggestion features
    suggestionData,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Used by parent component for modal control
    open,
    onSubmit,
    onOpenChange,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Reserved for future draft save functionality
    onDraftSave,
  } = args;

  const createInitialFormData = useCallback(
    (): ContactModalState['formData'] => ({
      firstName: '',
      lastName: '',
      displayName: '',
      emails: [{ id: 'email-0', value: '', isPrimary: true }],
      phones: [{ id: 'phone-0', value: '', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
      notes: '',
    }),
    []
  );

  const [state, setState] = useState<ContactModalState>({
    mode,
    formData: createInitialFormData(),
    validation: { errors: {}, isValid: false, isValidating: false },
    duplicateCheck: null,
    isDirty: false,
    isSubmitting: false,
    showAddAnother: false,
    isEnrichmentLoading: false,
  });

  const [isChecking, setIsChecking] = useState(false);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [selectedDuplicateForMerge, setSelectedDuplicateForMerge] =
    useState<DuplicateContact | null>(null);
  const [serverDedupNotice, setServerDedupNotice] = useState<string | null>(
    null
  );

  const updateFormField = useCallback(
    (field: keyof UnifiedContactFormData, value: any) => {
      setState((prev) => {
        const newFormData = { ...prev.formData, [field]: value };
        const validationResult = validateContactForm(newFormData);
        const errors: Record<string, ValidationError> = {};

        Object.entries(validationResult.errors).forEach(([key, error]) => {
          errors[key] = {
            field: error.field,
            message: error.message,
            severity: error.severity,
          };
        });
        return {
          ...prev,
          formData: newFormData,
          isDirty: true,
          validation: {
            errors,
            isValid: validationResult.isValid,
            isValidating: false,
          },
        };
      });
    },
    []
  );

  const addContactMethod = useCallback(
    (type: 'emails' | 'phones' | 'addresses') => {
      setState((prev) => {
        const currentArray = prev.formData[type] || [];
        const newEntry: ContactMethodEntry = {
          id: `${type}-${currentArray.length}`,
          value: '',

          isPrimary: currentArray.length === 0,
        };
        const newFormData = {
          ...prev.formData,

          [type]: [...currentArray, newEntry],
        };
        const validationResult = validateContactForm(newFormData);
        const errors: Record<string, ValidationError> = {};

        Object.entries(validationResult.errors).forEach(([key, error]) => {
          errors[key] = {
            field: error.field,
            message: error.message,
            severity: error.severity,
          };
        });
        return {
          ...prev,
          formData: newFormData,
          isDirty: true,
          validation: {
            errors,
            isValid: validationResult.isValid,
            isValidating: false,
          },
        };
      });
    },
    []
  );

  const removeContactMethod = useCallback(
    (type: 'emails' | 'phones' | 'addresses', id: string) => {
      setState((prev) => {
        const currentArray = prev.formData[type] || [];
        const items = currentArray.filter((item) => item.id !== id);

        if (items.length > 0 && !items.some((item) => item.isPrimary))
          items[0] = { ...items[0], isPrimary: true };
        const newFormData = { ...prev.formData, [type]: items };
        const validationResult = validateContactForm(newFormData);
        const errors: Record<string, ValidationError> = {};

        Object.entries(validationResult.errors).forEach(([key, error]) => {
          errors[key] = {
            field: error.field,
            message: error.message,
            severity: error.severity,
          };
        });
        return {
          ...prev,
          formData: newFormData,
          isDirty: true,
          validation: {
            errors,
            isValid: validationResult.isValid,
            isValidating: false,
          },
        };
      });
    },
    []
  );

  const updateContactMethod = useCallback(
    (type: 'emails' | 'phones' | 'addresses', id: string, value: string) => {
      setState((prev) => {
        const currentArray = prev.formData[type] || [];
        const items = currentArray.map((item) =>
          item.id === id ? { ...item, value } : item
        );
        const newFormData = { ...prev.formData, [type]: items };
        const validationResult = validateContactForm(newFormData);
        const errors: Record<string, ValidationError> = {};

        Object.entries(validationResult.errors).forEach(([key, error]) => {
          errors[key] = {
            field: error.field,
            message: error.message,
            severity: error.severity,
          };
        });
        return {
          ...prev,
          formData: newFormData,
          isDirty: true,
          validation: {
            errors,
            isValid: validationResult.isValid,
            isValidating: false,
          },
        };
      });
    },
    []
  );

  const addMeetingId = useCallback(() => {
    setState((prev) => {
      const currentMeetingIds = prev.formData.meetingIds || [];
      const newEntry: MeetingIDEntry = {
        id: `meeting-${currentMeetingIds.length}`,
        platform: 'zoom',
        meetingId: '',
        isPrimary: currentMeetingIds.length === 0,
      };
      return {
        ...prev,
        formData: {
          ...prev.formData,
          meetingIds: [...currentMeetingIds, newEntry],
        },
        isDirty: true,
      };
    });
  }, []);

  const removeMeetingId = useCallback((id: string) => {
    setState((prev) => {
      const currentMeetingIds = prev.formData.meetingIds || [];
      const items = currentMeetingIds.filter((m) => m.id !== id);

      if (items.length > 0 && !items.some((i) => i.isPrimary))
        items[0] = { ...items[0], isPrimary: true };
      return {
        ...prev,
        formData: { ...prev.formData, meetingIds: items },
        isDirty: true,
      };
    });
  }, []);

  const updateMeetingId = useCallback(
    (id: string, field: keyof MeetingIDEntry, value: any) => {
      setState((prev) => {
        const currentMeetingIds = prev.formData.meetingIds || [];
        const items = currentMeetingIds.map((m) =>
          m.id === id ? { ...m, [field]: value } : m
        );
        return {
          ...prev,
          formData: { ...prev.formData, meetingIds: items },
          isDirty: true,
        };
      });
    },
    []
  );

  const checkForDuplicatesInternal = useCallback(async (): Promise<boolean> => {
    setIsChecking(true);
    try {
      logger.info('🔍 FRONTEND: About to check duplicates with data:', {
        firstName: state.formData.firstName,
        lastName: state.formData.lastName,
        emails: state.formData.emails,
        phones: state.formData.phones,
        company: state.formData.company,
      });
      const duplicateResult = await checkForDuplicates(state.formData);
      setState((prev) => ({ ...prev, duplicateCheck: duplicateResult }));
      if (shouldShowMergeDialog(duplicateResult)) {
        const bestMatch = getHighestConfidenceDuplicate(
          duplicateResult.possibleDuplicates
        );
        if (bestMatch) {
          setSelectedDuplicateForMerge(bestMatch);
          setShowMergeDialog(true);
          return false;
        }
      }
      return true;
    } catch (error) {
      logger.error('Duplicate check failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        formData: state.formData,
      });
      return true;
    } finally {
      setIsChecking(false);
    }
  }, [state.formData]);

  const handleSubmitInternal = useCallback(
    async (skipDuplicateCheck = false) => {
      const validationResult = validateContactForm(state.formData);
      const errors: Record<string, ValidationError> = {};
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity,
        };
      });
      setState((prev) => ({
        ...prev,
        validation: {
          errors,
          isValid: validationResult.isValid,
          isValidating: false,
        },
      }));
      if (!validationResult.isValid) return;
      if (!skipDuplicateCheck) {
        const canProceed = await checkForDuplicatesInternal();
        if (!canProceed) return;
      }
      setState((prev) => ({ ...prev, isSubmitting: true }));
      try {
        await onSubmit(state.formData);
        if (state.showAddAnother) {
          setState((prev) => ({
            ...prev,
            formData: createInitialFormData(),
            isDirty: false,
            isSubmitting: false,
            validation: { errors: {}, isValid: false, isValidating: false },
            duplicateCheck: null,
          }));
        } else {
          onOpenChange(false);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error('Error submitting contact:', { message });
        if (/duplicate/i.test(message)) {
          setServerDedupNotice(
            'A similar contact was detected by the server. Review and merge to avoid duplicates.'
          );
          try {
            const duplicateResult = await checkForDuplicates(state.formData);
            setState((prev) => ({ ...prev, duplicateCheck: duplicateResult }));
            const bestMatch = getHighestConfidenceDuplicate(
              duplicateResult.possibleDuplicates
            );
            if (bestMatch) {
              setSelectedDuplicateForMerge(bestMatch);
              setShowMergeDialog(true);
            }
          } catch (dupErr) {
            logger.error(
              'Failed to fetch duplicate candidates after server dedup block',
              {
                error:
                  dupErr instanceof Error ? dupErr.message : String(dupErr),
              }
            );
          }
        }
        setState((prev) => ({ ...prev, isSubmitting: false }));
      }
    },
    [
      state.formData,
      state.showAddAnother,
      checkForDuplicatesInternal,
      onSubmit,
      onOpenChange,
      createInitialFormData,
    ]
  );

  return {
    state,
    setState,
    updateFormField,
    addContactMethod,
    removeContactMethod,
    updateContactMethod,
    addMeetingId,
    removeMeetingId,
    updateMeetingId,
    handleSubmitInternal,
    duplicateUI: {
      isChecking,
      setIsChecking,
      showMergeDialog,
      setShowMergeDialog,
      selectedDuplicateForMerge,
      setSelectedDuplicateForMerge,
      serverDedupNotice,
      setServerDedupNotice,
    },
  };
}

export default useContactForm;
