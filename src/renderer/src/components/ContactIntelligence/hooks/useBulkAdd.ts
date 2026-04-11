// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import type { ContactFormData } from '../utils/bulkAddHelpers';
import type { DuplicateCheckResult } from '../../../../../types/contactModal';
import {
  initializeContactData,
  createContactFromFormData,
  submitSuggestionFeedback,
  validateContactData,
} from '../utils/bulkAddHelpers';
import { logger } from '../../../utils/logger';
import { useTranslation, usePreSaveDuplicateCheck } from '../../../hooks';
import { entityDirectClient, relationDirectClient } from '../../../ipc/clients';

/**
 * Pending duplicate info for a contact during bulk add
 */
export interface PendingDuplicate {
  suggestionId: string;
  suggestion: ContactSuggestion;
  contactData: ContactFormData;
  duplicateResult: DuplicateCheckResult;
}

export const useBulkAdd = (suggestions: ContactSuggestion[]) => {
  const { tIntelligence } = useTranslation();
  const [contactsData, setContactsData] = useState<
    Record<string, ContactFormData>
  >({});
  const [excludedSuggestions, setExcludedSuggestions] = useState<Set<string>>(
    new Set()
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Duplicate detection state
  const [pendingDuplicate, setPendingDuplicate] =
    useState<PendingDuplicate | null>(null);
  const [selectedMergeTargetId, setSelectedMergeTargetId] = useState<
    string | undefined
  >(undefined);
  const [isMerging, setIsMerging] = useState(false);
  const [duplicatesSkipped, setDuplicatesSkipped] = useState<string[]>([]);

  // Pre-save duplicate check hook
  const { checkDuplicates, isChecking, hasCheckableData } =
    usePreSaveDuplicateCheck();

  useEffect(() => {
    if (suggestions.length > 0) {
      setContactsData(initializeContactData(suggestions, tIntelligence));
      setExcludedSuggestions(new Set());
      setDuplicatesSkipped([]);
      setPendingDuplicate(null);
    }
  }, [suggestions, tIntelligence]);

  /**
   * Convert bulk add ContactFormData to format expected by duplicate check
   */
  const convertToCheckableFormat = useCallback((data: ContactFormData) => {
    return {
      firstName: data.firstName,
      lastName: data.lastName,
      emails: data.email
        ? [{ id: 'email-0', value: data.email, isPrimary: true }]
        : [],
      phones: data.phone
        ? [{ id: 'phone-0', value: data.phone, isPrimary: true }]
        : [],
      addresses: [],
      meetingIds: [],
      company: data.company,
      jobTitle: data.jobTitle,
      linkedinUrl: '',
      notes: data.notes,
      skipDuplicateCheck: false,
    };
  }, []);

  const handleInputChange = (
    suggestionId: string,
    field: keyof ContactFormData,
    value: string
  ) => {
    setContactsData((prev) => ({
      ...prev,
      [suggestionId]: {
        ...prev[suggestionId],
        [field]: value,
      },
    }));
  };

  const handleExcludeToggle = (suggestionId: string, excluded: boolean) => {
    setExcludedSuggestions((prev) => {
      const newSet = new Set(prev);
      if (excluded) {
        newSet.add(suggestionId);
      } else {
        newSet.delete(suggestionId);
      }
      return newSet;
    });
  };

  /**
   * Create a single contact (called after duplicate check passes or user confirms)
   */
  const createContact = async (
    suggestion: ContactSuggestion,
    contactData: ContactFormData
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const result = await createContactFromFormData(contactData);

      if (result.success) {
        await submitSuggestionFeedback(suggestion);
        return { success: true };
      }

      return {
        success: false,
        error: `${suggestion.name}: ${(result as any).error || 'Failed to create contact'}`,
      };
    } catch (error) {
      logger.error('Error creating contact:', { error: error as Error });
      return {
        success: false,
        error: `${suggestion.name}: Failed to create contact`,
      };
    }
  };

  /**
   * Process a single contact with validation and duplicate checking
   * Returns 'duplicate' if a duplicate was found and user needs to decide
   */
  const processSingleContact = async (
    suggestion: ContactSuggestion,
    contactData: ContactFormData
  ): Promise<{ success: boolean; error?: string; duplicate?: boolean }> => {
    const validationError = validateContactData(
      contactData,
      suggestion.name,
      tIntelligence
    );
    if (validationError) {
      return { success: false, error: validationError };
    }

    // Check for duplicates before creating
    const checkableData = convertToCheckableFormat(contactData);
    if (hasCheckableData(checkableData)) {
      const duplicateResult = await checkDuplicates(checkableData);

      if (duplicateResult?.isDuplicate) {
        // Pause processing and show duplicate modal
        setPendingDuplicate({
          suggestionId: suggestion.id,
          suggestion,
          contactData,
          duplicateResult,
        });
        return { success: false, duplicate: true };
      }
    }

    return createContact(suggestion, contactData);
  };

  // Track processing state for resuming after duplicate decision
  const [processingQueue, setProcessingQueue] = useState<ContactSuggestion[]>(
    []
  );
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [processingErrors, setProcessingErrors] = useState<string[]>([]);

  /**
   * Continue processing after duplicate decision is made
   */
  const continueProcessing = useCallback(async () => {
    if (processingQueue.length === 0) {
      // Done processing
      if (processingErrors.length > 0) {
        setError(
          tIntelligence('someContactsFailed', {
            errors: processingErrors.join('\n'),
          })
        );
      }
      setLoading(false);
      return addedIds;
    }

    const [nextSuggestion, ...remaining] = processingQueue;
    setProcessingQueue(remaining);

    const contactData = contactsData[nextSuggestion.id];
    const result = await processSingleContact(nextSuggestion, contactData);

    if (result.success) {
      setAddedIds((prev) => [...prev, nextSuggestion.id]);
    } else if (result.duplicate) {
      // Stop processing - waiting for user decision
      return addedIds;
    } else if (result.error) {
      setProcessingErrors((prev) => [...prev, result.error!]);
    }

    // Continue with next contact (recursive via state update)
    return continueProcessing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    processingQueue,
    contactsData,
    addedIds,
    processingErrors,
    tIntelligence,
  ]);

  /**
   * Handle user choosing to skip a duplicate contact
   */
  const handleSkipDuplicate = useCallback(() => {
    if (!pendingDuplicate) return;

    setDuplicatesSkipped((prev) => [...prev, pendingDuplicate.suggestionId]);
    setPendingDuplicate(null);
    setSelectedMergeTargetId(undefined);

    // Continue processing remaining contacts
    continueProcessing();
  }, [pendingDuplicate, continueProcessing]);

  /**
   * Handle user choosing to create contact anyway (ignoring duplicate)
   */
  const handleCreateAnyway = useCallback(async () => {
    if (!pendingDuplicate) return;

    const result = await createContact(
      pendingDuplicate.suggestion,
      pendingDuplicate.contactData
    );

    if (result.success) {
      setAddedIds((prev) => [...prev, pendingDuplicate.suggestionId]);
    } else if (result.error) {
      setProcessingErrors((prev) => [...prev, result.error!]);
    }

    setPendingDuplicate(null);
    setSelectedMergeTargetId(undefined);

    // Continue processing remaining contacts
    continueProcessing();
  }, [pendingDuplicate, continueProcessing]);

  /**
   * Handle user choosing to merge with existing contact
   */
  const handleMergeWithExisting = useCallback(
    async (targetContactId: string) => {
      if (!pendingDuplicate) return;

      setIsMerging(true);

      try {
        // Merge the new data into the existing contact
        const { contactData } = pendingDuplicate;

        // Update the existing contact with new data (only non-empty values)
        const updates: Record<string, string | undefined> = {};
        if (contactData.firstName.trim())
          updates.first_name = contactData.firstName.trim();
        if (contactData.lastName.trim())
          updates.last_name = contactData.lastName.trim();
        if (contactData.company.trim())
          updates.company = contactData.company.trim();
        if (contactData.jobTitle.trim())
          updates.job_title = contactData.jobTitle.trim();
        if (contactData.notes.trim()) updates.notes = contactData.notes.trim();

        if (Object.keys(updates).length > 0) {
          await entityDirectClient.update({ id: targetContactId, updates });
        }

        // Add email if provided - create Email entity and link it
        if (contactData.email.trim()) {
          try {
            const emailResult = (await entityDirectClient.create({
              type: 'Email',
              data: { email: contactData.email.trim(), is_primary: false },
            })) as any;
            if (emailResult.success && emailResult.data?.id) {
              await relationDirectClient.create({
                from: targetContactId,
                to: emailResult.data.id,
                type: 'has_email',
                properties: { is_primary: false },
              });
            }
          } catch {
            // Email might already exist - that's ok
          }
        }

        // Add phone if provided - create Phone entity and link it
        if (contactData.phone.trim()) {
          try {
            const phoneResult = (await entityDirectClient.create({
              type: 'Phone',
              data: { phone: contactData.phone.trim(), is_primary: false },
            })) as any;
            if (phoneResult.success && phoneResult.data?.id) {
              await relationDirectClient.create({
                from: targetContactId,
                to: phoneResult.data.id,
                type: 'has_phone',
                properties: { is_primary: false },
              });
            }
          } catch {
            // Phone might already exist - that's ok
          }
        }

        // Submit feedback for the suggestion
        await submitSuggestionFeedback(pendingDuplicate.suggestion);

        // Consider it successful (merged)
        setAddedIds((prev) => [...prev, pendingDuplicate.suggestionId]);

        logger.info('Merged contact with existing', {
          suggestionId: pendingDuplicate.suggestionId,
          targetContactId,
        });
      } catch (error) {
        logger.error('Error merging contact:', { error: error as Error });
        setProcessingErrors((prev) => [
          ...prev,
          `${pendingDuplicate.suggestion.name}: Failed to merge with existing contact`,
        ]);
      }

      setIsMerging(false);
      setPendingDuplicate(null);
      setSelectedMergeTargetId(undefined);

      // Continue processing remaining contacts
      continueProcessing();
    },
    [pendingDuplicate, continueProcessing]
  );

  /**
   * Handle selecting a merge target
   */
  const handleSelectMergeTarget = useCallback((matchId: string) => {
    setSelectedMergeTargetId(matchId);
  }, []);

  /**
   * Handle canceling the duplicate modal (cancel entire operation)
   */
  const handleCancelDuplicate = useCallback(() => {
    setPendingDuplicate(null);
    setSelectedMergeTargetId(undefined);
    setProcessingQueue([]);
    setLoading(false);
  }, []);

  const handleAddAll = async (): Promise<string[]> => {
    setLoading(true);
    setError(null);
    setAddedIds([]);
    setProcessingErrors([]);
    setDuplicatesSkipped([]);

    const contactsToAdd = suggestions.filter(
      (s) => !excludedSuggestions.has(s.id)
    );

    if (contactsToAdd.length === 0) {
      setLoading(false);
      return [];
    }

    // Start processing the first contact
    const [firstSuggestion, ...remaining] = contactsToAdd;
    setProcessingQueue(remaining);

    const contactData = contactsData[firstSuggestion.id];
    const result = await processSingleContact(firstSuggestion, contactData);

    if (result.success) {
      setAddedIds([firstSuggestion.id]);
      // Continue with remaining
      return continueProcessing();
    } else if (result.duplicate) {
      // Waiting for user decision - return empty for now
      return [];
    } else if (result.error) {
      setProcessingErrors([result.error]);
      return continueProcessing();
    }

    return continueProcessing();
  };

  const includedCount = suggestions.length - excludedSuggestions.size;

  return {
    // Form state
    contactsData,
    excludedSuggestions,
    loading,
    error,
    includedCount,
    // Form handlers
    handleInputChange,
    handleExcludeToggle,
    handleAddAll,
    // Duplicate detection state
    pendingDuplicate,
    selectedMergeTargetId,
    isMerging,
    isCheckingDuplicates: isChecking,
    duplicatesSkipped,
    // Duplicate handlers
    handleSelectMergeTarget,
    handleSkipDuplicate,
    handleCreateAnyway,
    handleMergeWithExisting,
    handleCancelDuplicate,
    // Processing state (for UI feedback)
    processingQueue,
    addedIds,
  };
};
