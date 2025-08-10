import { useCallback, useMemo, useState } from 'react';
import type {
  UnifiedContactFormData,
  ValidationState,
} from '../../types/UnifiedContactModal';
import { validateContactForm } from '../../utils/contactValidation';

export interface UseUnifiedContactFormOptions {
  initial?: Partial<UnifiedContactFormData>;
  suggestionData?: any;
  enrichmentData?: any;
}

export interface UseUnifiedContactFormReturn {
  formData: UnifiedContactFormData;
  setFormData: (updates: Partial<UnifiedContactFormData>) => void;
  validation: ValidationState;
  reset: (next?: Partial<UnifiedContactFormData>) => void;
}

export function useUnifiedContactForm(
  options: UseUnifiedContactFormOptions = {}
): UseUnifiedContactFormReturn {
  const createInitial = useCallback(
    (): UnifiedContactFormData => ({
      firstName: '',
      lastName: '',
      displayName: '',
      emails: [],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
      notes: '',
    }),
    []
  );

  const [formData, _setFormData] = useState<UnifiedContactFormData>(() => {
    const base = createInitial();
    const merged = {
      ...base,
      ...(options.initial || {}),
    } as UnifiedContactFormData;
    return merged;
  });

  const validation = useMemo(() => validateContactForm(formData), [formData]);

  const setFormData = useCallback(
    (updates: Partial<UnifiedContactFormData>) => {
      _setFormData((prev) => ({ ...prev, ...updates }));
    },
    []
  );

  const reset = useCallback(
    (next?: Partial<UnifiedContactFormData>) => {
      _setFormData({ ...createInitial(), ...(next || {}) });
    },
    [createInitial]
  );

  return { formData, setFormData, validation, reset };
}
