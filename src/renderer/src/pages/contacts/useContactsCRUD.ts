// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactsCRUD - contact mutations owned by the Contacts page (delete).
 * Create and update run inside ContactModal itself.
 * Extracted from useContactsLogic to reduce complexity
 */

import { useCallback, useState } from 'react';
import { useUnifiedMutation } from '../../hooks/domain/useUnifiedData';
import { useToast } from '../../hooks/app/useToast';
import { useTranslation } from '../../hooks';
import { executeDeleteContact } from './helpers/contactOperations';

interface UseContactsCRUDProps {
  refetch: () => void;
  clearCache: () => void;
  trackFeatureUsage: (event: string, data?: any) => void;
}

export function useContactsCRUD({
  refetch,
  clearCache,
  trackFeatureUsage,
}: UseContactsCRUDProps) {
  const { mutate: deleteContact } = useUnifiedMutation();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const toast = useToast();
  const { tContacts } = useTranslation();

  const handleDeleteContact = useCallback(
    async (contactId: string) => {
      await executeDeleteContact(contactId, deleteContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        clearCache,
        refetch,
        notifyError: () => toast.error(tContacts('deleteFailed')),
      });
    },
    [deleteContact, clearCache, refetch, trackFeatureUsage, toast, tContacts]
  );

  return {
    submitting,
    localError,
    handleDeleteContact,
  };
}
