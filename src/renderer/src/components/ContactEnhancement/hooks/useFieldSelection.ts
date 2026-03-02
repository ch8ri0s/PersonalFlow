// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { EnhancementData } from './useContactEnhancement';

export const useFieldSelection = (
  onFieldAccept?: (field: string, value: any) => void,
  onFieldReject?: (field: string) => void
) => {
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>(
    {}
  );
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>(
    {}
  );

  const handleFieldAccept = useCallback(
    (fieldName: string, value?: any) => {
      setAcceptedFields((prev) => ({ ...prev, [fieldName]: true }));
      setRejectedFields((prev) => {
        const updated = { ...prev };
        delete updated[fieldName];
        return updated;
      });
      onFieldAccept?.(fieldName, value);
    },
    [onFieldAccept]
  );

  const handleFieldReject = useCallback(
    (fieldName: string) => {
      setRejectedFields((prev) => ({ ...prev, [fieldName]: true }));
      setAcceptedFields((prev) => {
        const updated = { ...prev };
        delete updated[fieldName];
        return updated;
      });
      onFieldReject?.(fieldName);
    },
    [onFieldReject]
  );

  const acceptAllFields = useCallback((enhancementData: EnhancementData) => {
    const allFields: Record<string, boolean> = {};
    enhancementData.suggestions.forEach((s) => {
      allFields[s.field] = true;
    });
    setAcceptedFields(allFields);
    setRejectedFields({});
  }, []);

  const buildChanges = useCallback(
    (enhancementData: EnhancementData): Record<string, any> => {
      const changes: Record<string, any> = {};
      enhancementData.suggestions.forEach((suggestion) => {
        if (acceptedFields[suggestion.field]) {
          changes[suggestion.field] = suggestion.suggestedValue;
        }
      });
      return changes;
    },
    [acceptedFields]
  );

  return {
    acceptedFields,
    rejectedFields,
    setAcceptedFields,
    handleFieldAccept,
    handleFieldReject,
    acceptAllFields,
    buildChanges,
  };
};
