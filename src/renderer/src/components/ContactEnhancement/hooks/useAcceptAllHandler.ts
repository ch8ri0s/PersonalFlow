// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import type { Contact } from '../../../types/contacts';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface UseAcceptAllHandlerOptions {
  contact: Contact;
  enrichedContact: Contact | undefined;
  enhancementResults: EnhancementResult[];
  acceptedFields: Record<string, boolean>;
  rejectedFields: Record<string, boolean>;
  setAcceptedFields: (
    fields:
      | Record<string, boolean>
      | ((prev: Record<string, boolean>) => Record<string, boolean>)
  ) => void;
  onAccept: (contact: Contact) => void;
}

export function useAcceptAllHandler(options: UseAcceptAllHandlerOptions) {
  const {
    contact,
    enrichedContact,
    enhancementResults,
    acceptedFields,
    rejectedFields,
    setAcceptedFields,
    onAccept,
  } = options;

  return useCallback(() => {
    if (!enrichedContact) return;

    const changedFields = enhancementResults.map((result) => result.field);
    const newAccepted: Record<string, boolean> = {};

    changedFields.forEach((field) => {
      if (!acceptedFields[field] && !rejectedFields[field]) {
        newAccepted[field] = true;
      }
    });

    setAcceptedFields((prev) => ({ ...prev, ...newAccepted }));

    const merged = { ...contact };
    enhancementResults.forEach((result) => {
      if (acceptedFields[result.field] || newAccepted[result.field]) {
        (merged as any)[result.field] = result.newValue;
      }
    });

    onAccept(merged);
  }, [
    contact,
    enrichedContact,
    enhancementResults,
    acceptedFields,
    rejectedFields,
    setAcceptedFields,
    onAccept,
  ]);
}
