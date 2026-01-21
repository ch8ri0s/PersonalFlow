import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-hot-toast';
import { logger } from '../utils/logger';
import { Company, Contact, Note } from '../types/entities';

interface UseCompanyDetailResult {
  company: Company | null;
  contacts: Contact[];
  notes: Note[];
  isLoading: boolean;
  isLoadingNotes: boolean;
  error: Error | null;
  refetch: () => void;
  refetchNotes: () => void;
  handleEdit: () => void;
  handleDelete: () => Promise<void>;
  handleAddContact: () => void;
}

// eslint-disable-next-line max-lines-per-function
export function useCompanyDetail(companyId: string | undefined): UseCompanyDetailResult {
  const { t } = useTranslation();
  const [company, setCompany] = useState<Company | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const loadCompanyData = useCallback(async () => {
    if (!companyId) {
      setError(new Error('No company ID provided'));
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      // Load company details using typed API
      const companyResult = await window.kg.entity.get({ id: companyId });

      if (!companyResult.success) {
        throw new Error(companyResult.error || t('companies.errorLoadingDetails'));
      }

      if (!companyResult.data) {
        throw new Error(t('companies.notFound'));
      }

      const companyData = companyResult.data as Company;
      setCompany(companyData);

      // Load contacts using relationship traversal (proper Knowledge Graph approach)
      const relationResult = await window.kg.relation.traverse(companyId, {
        depth: 1,
        relation_type: 'works_at',
        direction: 'incoming' // Contacts point to Company
      });

      if (relationResult.success && relationResult.data) {
        // The traverse result contains the related entities
        const relatedContacts = relationResult.data as Contact[];
        setContacts(relatedContacts);
      } else {
        // Non-critical error - log but don't fail the whole page
        logger.warn('Failed to load contacts for company', {
          companyId,
          error: relationResult.error
        });
        setContacts([]);
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error loading company data', {
        companyId,
        error: errorObj.message,
        stack: errorObj.stack
      });
      setError(errorObj);
      toast.error(errorObj.message);
    } finally {
      setIsLoading(false);
    }
  }, [companyId, t]);

  const loadNotes = useCallback(async () => {
    if (!companyId) return;

    try {
      setIsLoadingNotes(true);

      // Load notes using relationship traversal
      const relationResult = await window.kg.relation.traverse(companyId, {
        depth: 1,
        relation_type: 'has_note',
        direction: 'outgoing', // Company points to Note
      });

      if (relationResult.success && relationResult.data) {
        const relatedNotes = relationResult.data as Note[];
        setNotes(relatedNotes);
      } else {
        logger.warn('Failed to load notes for company', {
          companyId,
          error: relationResult.error,
        });
        setNotes([]);
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error loading notes', {
        companyId,
        error: errorObj.message,
      });
      // Non-critical - don't show toast
      setNotes([]);
    } finally {
      setIsLoadingNotes(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadCompanyData();
  }, [loadCompanyData]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const handleEdit = useCallback(() => {
    // TODO: Implement edit functionality
    toast.success(t('companies.editFunctionalityComingSoon'));
  }, [t]);

  const handleDelete = useCallback(async () => {
    // TODO: Implement delete functionality with confirmation
    toast.error(t('companies.deleteFunctionalityComingSoon'));
  }, [t]);

  const handleAddContact = useCallback(() => {
    // TODO: Navigate to contact creation with company pre-filled
    toast.success(t('contacts.addContact'));
  }, [t]);

  return {
    company,
    contacts,
    notes,
    isLoading,
    isLoadingNotes,
    error,
    refetch: loadCompanyData,
    refetchNotes: loadNotes,
    handleEdit,
    handleDelete,
    handleAddContact,
  };
}
