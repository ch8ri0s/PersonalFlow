import { useState, useCallback, useMemo, useRef } from 'react';
import {
  UnifiedContactFormData,
  ContactMethodEntry,
  MeetingIDEntry,
  ValidationError,
} from '../../../types/UnifiedContactModal';
import { validateContactForm } from '../../../utils/contactValidation';
import { convertSuggestionToFormData } from '../../../utils/suggestionDataConverter';

export interface ModalState {
  formData: UnifiedContactFormData;
  validation: {
    errors: Record<string, ValidationError>;
    isValid: boolean;
  };
  isSubmitting: boolean;
  showAddAnother: boolean;
}

export const useModalState = (
  mode: 'create' | 'edit' | 'quick-add' = 'create',
  initialData: Partial<UnifiedContactFormData> = {},
  enrichmentData?: Partial<UnifiedContactFormData>,
  suggestionData?: any
) => {
  const createInitialFormData = useCallback(
    (): UnifiedContactFormData => ({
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

  const [modalState, setModalState] = useState<ModalState>(() => {
    let formData = createInitialFormData();

    if (suggestionData && Object.keys(suggestionData).length > 0) {
      const suggestionResult = convertSuggestionToFormData(suggestionData, {
        source: 'suggestion',
      });
      formData = { ...formData, ...suggestionResult };
    } else if (enrichmentData && Object.keys(enrichmentData).length > 0) {
      formData = { ...formData, ...enrichmentData };
    } else if (initialData && Object.keys(initialData).length > 0) {
      formData = { ...formData, ...initialData };
    }

    const validation = validateContactForm(formData);

    return {
      formData,
      validation,
      isSubmitting: false,
      showAddAnother: false,
    };
  });

  const updateFormField = useCallback(
    (field: keyof UnifiedContactFormData, value: any) => {
      setModalState((prev) => {
        const newFormData = { ...prev.formData, [field]: value };
        const validation = validateContactForm(newFormData);

        return {
          ...prev,
          formData: newFormData,
          validation,
        };
      });
    },
    []
  );

  const generateUniqueId = useCallback((prefix: string): string => {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }, []);

  // Contact method management
  const addEmail = useCallback(() => {
    const newEmail: ContactMethodEntry = {
      id: generateUniqueId('email'),
      value: '',
      isPrimary: false,
    };
    updateFormField('emails', [...modalState.formData.emails, newEmail]);
  }, [modalState.formData.emails, updateFormField, generateUniqueId]);

  const updateEmail = useCallback(
    (
      index: number,
      field: keyof ContactMethodEntry,
      value: string | boolean
    ) => {
      const newEmails = [...modalState.formData.emails];
      if (field === 'isPrimary' && value) {
        // Ensure only one primary email
        newEmails.forEach((email, i) => {
          email.isPrimary = i === index;
        });
      } else {
        newEmails[index] = { ...newEmails[index], [field]: value };
      }
      updateFormField('emails', newEmails);
    },
    [modalState.formData.emails, updateFormField]
  );

  const removeEmail = useCallback(
    (index: number) => {
      const newEmails = modalState.formData.emails.filter(
        (_, i) => i !== index
      );
      if (newEmails.length === 0) {
        newEmails.push({
          id: generateUniqueId('email'),
          value: '',
          isPrimary: true,
        });
      }
      updateFormField('emails', newEmails);
    },
    [modalState.formData.emails, updateFormField, generateUniqueId]
  );

  const reorderEmails = useCallback(
    (newOrder: ContactMethodEntry[]) => {
      updateFormField('emails', newOrder);
    },
    [updateFormField]
  );

  // Similar methods for phones
  const addPhone = useCallback(() => {
    const newPhone: ContactMethodEntry = {
      id: generateUniqueId('phone'),
      value: '',
      isPrimary: false,
    };
    updateFormField('phones', [...modalState.formData.phones, newPhone]);
  }, [modalState.formData.phones, updateFormField, generateUniqueId]);

  const updatePhone = useCallback(
    (
      index: number,
      field: keyof ContactMethodEntry,
      value: string | boolean
    ) => {
      const newPhones = [...modalState.formData.phones];
      if (field === 'isPrimary' && value) {
        newPhones.forEach((phone, i) => {
          phone.isPrimary = i === index;
        });
      } else {
        newPhones[index] = { ...newPhones[index], [field]: value };
      }
      updateFormField('phones', newPhones);
    },
    [modalState.formData.phones, updateFormField]
  );

  const removePhone = useCallback(
    (index: number) => {
      const newPhones = modalState.formData.phones.filter(
        (_, i) => i !== index
      );
      if (newPhones.length === 0) {
        newPhones.push({
          id: generateUniqueId('phone'),
          value: '',
          isPrimary: true,
        });
      }
      updateFormField('phones', newPhones);
    },
    [modalState.formData.phones, updateFormField, generateUniqueId]
  );

  const reorderPhones = useCallback(
    (newOrder: ContactMethodEntry[]) => {
      updateFormField('phones', newOrder);
    },
    [updateFormField]
  );

  // Meeting ID methods
  const addMeetingId = useCallback(() => {
    const newMeetingId: MeetingIDEntry = {
      id: generateUniqueId('meeting'),
      meetingId: '',
      platform: 'other',
      isPrimary: false,
    };
    updateFormField('meetingIds', [
      ...modalState.formData.meetingIds,
      newMeetingId,
    ]);
  }, [modalState.formData.meetingIds, updateFormField, generateUniqueId]);

  const updateMeetingId = useCallback(
    (index: number, field: keyof MeetingIDEntry, value: string | boolean) => {
      const newMeetingIds = [...modalState.formData.meetingIds];
      if (field === 'isPrimary' && value) {
        newMeetingIds.forEach((meeting, i) => {
          meeting.isPrimary = i === index;
        });
      } else {
        newMeetingIds[index] = { ...newMeetingIds[index], [field]: value };
      }
      updateFormField('meetingIds', newMeetingIds);
    },
    [modalState.formData.meetingIds, updateFormField]
  );

  const removeMeetingId = useCallback(
    (index: number) => {
      const newMeetingIds = modalState.formData.meetingIds.filter(
        (_, i) => i !== index
      );
      updateFormField('meetingIds', newMeetingIds);
    },
    [modalState.formData.meetingIds, updateFormField]
  );

  const reorderMeetingIds = useCallback(
    (newOrder: MeetingIDEntry[]) => {
      updateFormField('meetingIds', newOrder);
    },
    [updateFormField]
  );

  const resetForm = useCallback(() => {
    const formData = createInitialFormData();
    const validation = validateContactForm(formData);

    setModalState({
      formData,
      validation,
      isSubmitting: false,
      showAddAnother: false,
    });
  }, [createInitialFormData]);

  const setSubmitting = useCallback((isSubmitting: boolean) => {
    setModalState((prev) => ({ ...prev, isSubmitting }));
  }, []);

  const setShowAddAnother = useCallback((showAddAnother: boolean) => {
    setModalState((prev) => ({ ...prev, showAddAnother }));
  }, []);

  return {
    modalState,
    setModalState,
    updateFormField,
    resetForm,
    setSubmitting,
    setShowAddAnother,
    // Contact method management
    addEmail,
    updateEmail,
    removeEmail,
    reorderEmails,
    addPhone,
    updatePhone,
    removePhone,
    reorderPhones,
    addMeetingId,
    updateMeetingId,
    removeMeetingId,
    reorderMeetingIds,
  };
};
