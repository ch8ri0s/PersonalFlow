// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactDetail Hook (Feature: 006-contact-details-page)
 *
 * Fetches and manages contact detail data including:
 * - Hydrated contact with emails, phones
 * - Employment history
 * - Notes (lazy loaded)
 *
 * Uses native React state management pattern (matching project conventions).
 */
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import {
  contactClient,
  entityDirectClient,
  workflowContactClient,
} from '../../ipc/clients';
import type {
  Contact,
  Employment,
  ContactNote,
} from '../../types/domain/contact';
import { logger } from '../../utils/logger';

/**
 * Hook options
 */
interface UseContactDetailOptions {
  /** Include employment history (default: true) */
  includeEmployment?: boolean;
  /** Include notes in initial fetch (default: false - lazy load) */
  includeNotes?: boolean;
  /** Enable the query (default: true) */
  enabled?: boolean;
}

/**
 * Hook return type
 */
interface UseContactDetailResult {
  /** Contact data (camelCase format) */
  contact: Contact | null;
  /** Employment history */
  employment: Employment[];
  /** Contact notes */
  notes: ContactNote[];
  /** Loading state */
  isLoading: boolean;
  /** Error state */
  error: Error | null;
  /** Refetch contact data */
  refetch: () => void;
  /** Update contact fields */
  updateContact: (updates: Partial<Contact>) => Promise<void>;
  /** Delete contact */
  deleteContact: () => Promise<void>;
  /** Update in progress */
  isUpdating: boolean;
  /** Delete in progress */
  isDeleting: boolean;
  /** Load notes (lazy loading) */
  loadNotes: () => Promise<void>;
  /** Notes loading state */
  isLoadingNotes: boolean;
}

/**
 * Query keys for contact detail (for external cache invalidation)
 */
export const contactDetailKeys = {
  all: ['contact-detail'] as const,
  detail: (id: string) => [...contactDetailKeys.all, id] as const,
  notes: (id: string) => [...contactDetailKeys.detail(id), 'notes'] as const,
};

/**
 * useContactDetail - Fetch and manage contact detail data
 *
 * @param contactId - Contact UUID
 * @param options - Hook options
 * @returns Contact detail data and operations
 */
export function useContactDetail(
  contactId: string | undefined,
  options: UseContactDetailOptions = {}
): UseContactDetailResult {
  const { t } = useTranslation();
  const toast = useToast();
  const {
    includeEmployment = true,
    includeNotes = false,
    enabled = true,
  } = options;

  // State
  const [contact, setContact] = useState<Contact | null>(null);
  const [employment, setEmployment] = useState<Employment[]>([]);
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  /**
   * Fetch contact detail from IPC
   */
  const loadContactDetail = useCallback(async () => {
    if (!contactId || !enabled) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = await contactClient.getDetail({
        id: contactId,
        includeEmployment,
        includeNotes,
      });

      if (!result.success || !result.data) {
        const errorObj = new Error(
          result.error || 'Failed to fetch contact detail'
        );
        logger.error('Failed to load contact detail', {
          contactId,
          error: errorObj.message,
        });
        setError(errorObj);
        toast.error(errorObj.message);
        return;
      }

      setContact(result.data.contact as Contact);
      setEmployment((result.data.employment as Employment[]) || []);
      if (result.data.notes) {
        setNotes(result.data.notes as ContactNote[]);
      }

      logger.debug('Contact detail loaded', {
        contactId,
        hasEmployment: (result.data.employment?.length ?? 0) > 0,
        hasNotes: (result.data.notes?.length ?? 0) > 0,
      });
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Unexpected error loading contact detail', {
        contactId,
        error: errorObj.message,
      });
      setError(errorObj);
      toast.error(errorObj.message);
    } finally {
      setIsLoading(false);
    }
  }, [contactId, enabled, includeEmployment, includeNotes, toast]);

  /**
   * Load notes separately (lazy loading)
   */
  const loadNotes = useCallback(async () => {
    if (!contactId) {
      return;
    }

    setIsLoadingNotes(true);

    try {
      const result = await contactClient.getDetail({
        id: contactId,
        includeEmployment: false,
        includeNotes: true,
      });

      if (!result.success || !result.data?.notes) {
        logger.error('Failed to load notes', {
          contactId,
          error: result.error || 'No notes in response',
        });
        // Non-critical - don't show toast for notes
        return;
      }

      setNotes(result.data.notes as ContactNote[]);
      logger.debug('Contact notes loaded', {
        contactId,
        noteCount: result.data.notes.length,
      });
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Unexpected error loading notes', {
        contactId,
        error: errorObj.message,
      });
      // Non-critical - don't show toast for notes
    } finally {
      setIsLoadingNotes(false);
    }
  }, [contactId]);

  /**
   * Update contact fields
   */
  const updateContact = useCallback(
    async (updates: Partial<Contact>) => {
      if (!contactId) {
        throw new Error('No contact ID');
      }

      setIsUpdating(true);

      try {
        // Transform camelCase to snake_case for backend
        const backendUpdates: Record<string, unknown> = {};
        if (updates.firstName !== undefined)
          backendUpdates.first_name = updates.firstName;
        if (updates.lastName !== undefined)
          backendUpdates.last_name = updates.lastName;
        if (updates.jobTitle !== undefined)
          backendUpdates.job_title = updates.jobTitle;
        if (updates.bio !== undefined) backendUpdates.bio = updates.bio;
        if (updates.linkedin !== undefined)
          backendUpdates.linkedin_url = updates.linkedin;
        if (updates.twitter !== undefined)
          backendUpdates.twitter_handle = updates.twitter;
        if (updates.github !== undefined)
          backendUpdates.github = updates.github;
        if (updates.website !== undefined)
          backendUpdates.website = updates.website;
        if (updates.location !== undefined)
          backendUpdates.location = updates.location;
        if (updates.notes !== undefined) backendUpdates.notes = updates.notes;
        if (updates.tags !== undefined) backendUpdates.tags = updates.tags;

        const result = await workflowContactClient.updateContact({
          contactId,
          contactData: backendUpdates,
        });

        if (!result.success) {
          const errorMsg =
            result.error ||
            t('contacts.updateError', 'Failed to update contact');
          logger.error('Failed to update contact', {
            contactId,
            error: errorMsg,
          });
          toast.error(errorMsg);
          throw new Error(errorMsg);
        }

        // Refetch to get updated data
        await loadContactDetail();

        toast.success(
          t('contacts.updateSuccess', 'Contact updated successfully')
        );
        logger.debug('Contact updated', {
          contactId,
          updates: Object.keys(backendUpdates),
        });
      } catch (err) {
        const errorObj = err instanceof Error ? err : new Error(String(err));
        logger.error('Failed to update contact', {
          contactId,
          error: errorObj.message,
        });
        toast.error(
          errorObj.message ||
            t('contacts.updateError', 'Failed to update contact')
        );
        throw errorObj;
      } finally {
        setIsUpdating(false);
      }
    },
    [contactId, loadContactDetail, t, toast]
  );

  /**
   * Delete contact
   */
  const deleteContact = useCallback(async () => {
    if (!contactId) {
      throw new Error('No contact ID');
    }

    setIsDeleting(true);

    try {
      const result = await entityDirectClient.delete({ id: contactId });

      if (!result.success) {
        const errorMsg =
          result.error || t('contacts.deleteError', 'Failed to delete contact');
        logger.error('Failed to delete contact', {
          contactId,
          error: errorMsg,
        });
        toast.error(errorMsg);
        throw new Error(errorMsg);
      }

      toast.success(
        t('contacts.deleteSuccess', 'Contact deleted successfully')
      );
      logger.debug('Contact deleted', { contactId });

      // Clear local state
      setContact(null);
      setEmployment([]);
      setNotes([]);
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Failed to delete contact', {
        contactId,
        error: errorObj.message,
      });
      toast.error(
        errorObj.message ||
          t('contacts.deleteError', 'Failed to delete contact')
      );
      throw errorObj;
    } finally {
      setIsDeleting(false);
    }
  }, [contactId, t, toast]);

  // Load contact detail on mount and when contactId changes
  useEffect(() => {
    loadContactDetail();
  }, [loadContactDetail]);

  return {
    contact,
    employment,
    notes,
    isLoading,
    error,
    refetch: loadContactDetail,
    updateContact,
    deleteContact,
    isUpdating,
    isDeleting,
    loadNotes,
    isLoadingNotes,
  };
}
