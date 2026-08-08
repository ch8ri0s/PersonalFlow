// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import { logger } from '../../utils/logger';
import {
  entityDirectClient,
  companyClient,
  contactClient,
} from '../../ipc/clients';
import {
  mapNoteEntityToNote,
  type NoteEntityLike,
} from '../../utils/noteTransformers';
import type { Company } from '../../types/domain/company';
import type { Note } from '../../types/entities';

/**
 * Contact with employment data (camelCase for frontend)
 */
export interface ContactWithEmployment {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email?: string;
  phone?: string;
  position?: string;
  employment: {
    isCurrent: boolean;
    title?: string;
    startDate?: string;
    endDate?: string;
  };
}

interface UseCompanyDetailResult {
  company: Company | null;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  contacts: ContactWithEmployment[];
  currentContacts: ContactWithEmployment[];
  formerContacts: ContactWithEmployment[];
  totalCurrent: number;
  totalFormer: number;
  notes: Note[];
  isLoading: boolean;
  isLoadingNotes: boolean;
  error: Error | null;
  refetch: () => void;
  refetchNotes: () => void;
  handleEdit: () => void;
  handleDelete: () => Promise<void>;
  handleAddContact: () => void;
  showAddContactModal: boolean;
  setShowAddContactModal: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useCompanyDetail(
  companyId: string | undefined
): UseCompanyDetailResult {
  const { t } = useTranslation();
  const toast = useToast();
  const [company, setCompany] = useState<Company | null>(null);
  const [contacts, setContacts] = useState<ContactWithEmployment[]>([]);
  const [totalCurrent, setTotalCurrent] = useState(0);
  const [totalFormer, setTotalFormer] = useState(0);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [showAddContactModal, setShowAddContactModal] = useState(false);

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
      const companyResult = await entityDirectClient.get({ id: companyId });

      if (!companyResult.success) {
        throw new Error(
          companyResult.error || t('companies.errorLoadingDetails')
        );
      }

      if (!companyResult.data) {
        throw new Error(t('companies.notFound'));
      }

      const companyData = companyResult.data as Company;
      setCompany(companyData);

      // Load contacts with employment data using dedicated handler
      const contactsResult = await companyClient.getContacts({
        companyId,
        includeFormer: true,
      });

      if (contactsResult.success && contactsResult.data) {
        const contactData = contactsResult.data as any;
        const {
          contacts: contactList,
          totalCurrent: current,
          totalFormer: former,
        } = contactData;
        setContacts(contactList || []);
        setTotalCurrent(current || 0);
        setTotalFormer(former || 0);
      } else {
        // Non-critical error - log but don't fail the whole page
        logger.warn('Failed to load contacts for company', {
          companyId,
          error: contactsResult.error,
        });
        setContacts([]);
        setTotalCurrent(0);
        setTotalFormer(0);
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error loading company data', {
        companyId,
        error: errorObj.message,
        stack: errorObj.stack,
      });
      setError(errorObj);
      toast.error(errorObj.message);
    } finally {
      setIsLoading(false);
    }
  }, [companyId, t, toast]);

  const loadNotes = useCallback(async () => {
    if (!companyId) return;

    try {
      setIsLoadingNotes(true);

      // Load notes via the dedicated notes handler — one IPC call that does
      // the has_note relation query, batch entity fetch, and content
      // hydration from the on-disk .md files. (The generic
      // kg:relation:traverse endpoint returns raw graph entities: title and
      // content stay nested in `properties`, content is never hydrated, and
      // its Date-typed timestamps are mangled into empty objects by the
      // IPC camelCase deep transform — rendering "Untitled"/"Invalid Date".)
      const result = await contactClient.getNotes({ contactId: companyId });

      if (result.success && result.data) {
        const noteEntities = result.data as NoteEntityLike[];
        setNotes(noteEntities.map(mapNoteEntityToNote));
      } else {
        logger.warn('Failed to load notes for company', {
          companyId,
          error: result.error,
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
  }, [t, toast]);

  const handleDelete = useCallback(async () => {
    if (!companyId) return;
    try {
      const result = await entityDirectClient.delete({ id: companyId });
      if (!result.success) {
        throw new Error(result.error || t('companies.deleteError'));
      }
      toast.success(t('companies.companyDeleted'));
      // Navigate back to companies list
      window.location.hash = '#/companies';
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error deleting company', {
        companyId,
        error: errorObj.message,
      });
      toast.error(errorObj.message);
    }
  }, [companyId, t, toast]);

  const handleAddContact = useCallback(() => {
    setShowAddContactModal(true);
  }, []);

  // Separate current and former contacts
  const currentContacts = contacts.filter((c) => c.employment?.isCurrent);
  const formerContacts = contacts.filter((c) => !c.employment?.isCurrent);

  return {
    company,
    setCompany,
    contacts,
    currentContacts,
    formerContacts,
    totalCurrent,
    totalFormer,
    notes,
    isLoading,
    isLoadingNotes,
    error,
    refetch: loadCompanyData,
    refetchNotes: loadNotes,
    handleEdit,
    handleDelete,
    handleAddContact,
    showAddContactModal,
    setShowAddContactModal,
  };
}
