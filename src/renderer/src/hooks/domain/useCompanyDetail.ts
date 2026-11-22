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
import { useRecordChangeRefresh } from './useRecordChangeRefresh';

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
  handleDelete: () => Promise<void>;
  handleAddContact: () => void;
  showAddContactModal: boolean;
  setShowAddContactModal: React.Dispatch<React.SetStateAction<boolean>>;
}

interface CompanyContacts {
  contacts: ContactWithEmployment[];
  totalCurrent: number;
  totalFormer: number;
}

/** Contacts with employment data; a failure is logged and reads as none. */
async function fetchCompanyContacts(
  companyId: string
): Promise<CompanyContacts> {
  const result = await companyClient.getContacts({
    companyId,
    includeFormer: true,
  });
  if (!result.success || !result.data) {
    // Non-critical error - log but don't fail the whole page
    logger.warn('Failed to load contacts for company', {
      companyId,
      error: result.error,
    });
    return { contacts: [], totalCurrent: 0, totalFormer: 0 };
  }
  const data = result.data as unknown as Partial<CompanyContacts>;
  return {
    contacts: data.contacts || [],
    totalCurrent: data.totalCurrent || 0,
    totalFormer: data.totalFormer || 0,
  };
}

export interface UseCompanyDetailOptions {
  /** Runs after a successful delete (the page navigates back to the list). */
  onDeleted?: () => void;
}

export function useCompanyDetail(
  companyId: string | undefined,
  { onDeleted }: UseCompanyDetailOptions = {}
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

  // `silent` reloads (a `kg:change` refresh) keep the page on screen: no
  // spinner, and a failure leaves the last good data without a toast.
  const loadCompanyData = useCallback(
    async (silent = false) => {
      if (!companyId) {
        setError(new Error('No company ID provided'));
        setIsLoading(false);
        return;
      }

      try {
        if (!silent) {
          setIsLoading(true);
          setError(null);
        }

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

        const employees = await fetchCompanyContacts(companyId);
        setContacts(employees.contacts);
        setTotalCurrent(employees.totalCurrent);
        setTotalFormer(employees.totalFormer);
      } catch (err) {
        const errorObj = err instanceof Error ? err : new Error(String(err));
        logger.error('Error loading company data', {
          companyId,
          error: errorObj.message,
          stack: errorObj.stack,
        });
        if (silent) return;
        setError(errorObj);
        toast.error(errorObj.message);
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [companyId, t, toast]
  );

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

  useRecordChangeRefresh('company', companyId, () => {
    void loadCompanyData(true);
  });

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const handleDelete = useCallback(async () => {
    if (!companyId) return;
    try {
      const result = await entityDirectClient.delete({ id: companyId });
      if (!result.success) {
        throw new Error(result.error || t('companies.deleteError'));
      }
      toast.success(t('companies.companyDeleted'));
      onDeleted?.();
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error deleting company', {
        companyId,
        error: errorObj.message,
      });
      toast.error(errorObj.message);
    }
  }, [companyId, onDeleted, t, toast]);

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
    refetch: () => void loadCompanyData(),
    refetchNotes: loadNotes,
    handleDelete,
    handleAddContact,
    showAddContactModal,
    setShowAddContactModal,
  };
}
