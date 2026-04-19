// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { Contact } from '../../../types/contacts';

export interface FieldSuggestion {
  field: string;
  currentValue: string | null;
  suggestedValue: string | null;
  confidence: number;
  source: 'google' | 'linkedin' | 'ai';
  reasoning?: string;
}

export interface EnhancementData {
  suggestions: FieldSuggestion[];
  sources: string[];
  confidence: number;
  rawOutput?: string;
}

interface FieldMapping {
  linkedInPath: string;
  contactField: string;
  label: string;
  validator: (value: any) => boolean;
}

const FIELD_MAPPINGS: FieldMapping[] = [
  {
    linkedInPath: 'headline',
    contactField: 'job_title',
    label: 'Job Title',
    validator: (value: any) =>
      typeof value === 'string' && value.trim().length > 0,
  },
  {
    linkedInPath: 'company.name',
    contactField: 'company',
    label: 'Company',
    validator: (value: any) =>
      typeof value === 'string' && value.trim().length > 0,
  },
  {
    linkedInPath: 'location.name',
    contactField: 'location',
    label: 'Location',
    validator: (value: any) =>
      typeof value === 'string' && value.trim().length > 0,
  },
  {
    linkedInPath: 'profileUrl',
    contactField: 'linkedin',
    label: 'LinkedIn URL',
    validator: (value: any) =>
      typeof value === 'string' && value.includes('linkedin.com'),
  },
];

const getNestedValue = (obj: any, path: string): any => {
  return path.split('.').reduce((current, key) => current?.[key], obj);
};

const createSuggestions = (
  linkedInData: any,
  contact: Contact
): FieldSuggestion[] => {
  const suggestions: FieldSuggestion[] = [];

  FIELD_MAPPINGS.forEach((mapping) => {
    const suggestedValue = getNestedValue(linkedInData, mapping.linkedInPath);
    const currentValue = contact[mapping.contactField as keyof Contact] as
      | string
      | null;

    if (mapping.validator(suggestedValue) && suggestedValue !== currentValue) {
      suggestions.push({
        field: mapping.contactField,
        currentValue: currentValue || null,
        suggestedValue: suggestedValue,
        confidence: 0.85,
        source: 'linkedin',
        reasoning: `Found on LinkedIn profile: ${mapping.label.toLowerCase()}`,
      });
    }
  });

  return suggestions;
};

export const useContactEnhancement = (contact: Contact) => {
  const [enhancementData, setEnhancementData] =
    useState<EnhancementData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enhanceContact = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.publicLinkedIn?.enhanceContact(contact);

      if (result?.success && result.data) {
        const suggestions = createSuggestions(result.data, contact);

        setEnhancementData({
          suggestions,
          sources: ['LinkedIn'],
          confidence: 0.85,
          rawOutput: JSON.stringify(result.data, null, 2),
        });

        if (suggestions.length === 0) {
          setError('No new information found on LinkedIn profile');
        }
      } else {
        setError(result?.message || 'Failed to enhance contact');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to enhance contact'
      );
    } finally {
      setLoading(false);
    }
  }, [contact]);

  useEffect(() => {
    if (contact) {
      enhanceContact();
    }
  }, [contact, enhanceContact]);

  return {
    enhancementData,
    loading,
    error,
    enhanceContact,
  };
};
