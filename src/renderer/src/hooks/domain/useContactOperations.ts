// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactOperations Hook
 *
 * React hook for contact operations. Provides a convenient interface
 * for components to interact with the ContactService while managing
 * loading states, errors, and React lifecycle.
 *
 * Usage:
 *   const { getContact, createContact, isLoading, error } = useContactOperations();
 *   const contact = await getContact(id);
 */

import { useState, useCallback } from 'react';
import { ContactService } from '../../services/domain';
import type {
  Contact,
  CreateContactInput,
  UpdateContactInput,
  ListQueryParams,
  PaginatedResult,
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
  EntityId,
} from '../../services/domain/types';
import { logger } from '../../utils/logger';

export interface UseContactOperationsReturn {
  // State
  isLoading: boolean;
  error: string | null;

  // CRUD Operations
  getContact: (id: EntityId) => Promise<Contact | null>;
  getAllContacts: (
    params?: ListQueryParams
  ) => Promise<PaginatedResult<Contact> | null>;
  createContact: (data: CreateContactInput) => Promise<Contact | null>;
  updateContact: (
    id: EntityId,
    data: UpdateContactInput
  ) => Promise<Contact | null>;
  deleteContact: (id: EntityId) => Promise<boolean>;

  // Search Operations
  searchContacts: (query: string, limit?: number) => Promise<Contact[]>;
  searchByEmail: (email: string) => Promise<Contact[]>;
  searchByPhone: (phone: string) => Promise<Contact[]>;
  findDuplicates: (contactId: EntityId) => Promise<Contact[]>;

  // Relationship Operations
  getByCompany: (companyId: EntityId) => Promise<Contact[]>;

  // Import/Export
  exportContacts: (options: ExportOptions) => Promise<ExportResult | null>;
  importContacts: (
    filePath: string,
    options: ImportOptions
  ) => Promise<ImportResult | null>;

  // Navigation
  getNavigation: (
    contactId: EntityId
  ) => Promise<{ previousId?: string; nextId?: string } | null>;

  // Intelligence
  autoTag: (contactId: EntityId) => Promise<string[]>;

  // Utility
  clearError: () => void;
}

/**
 * Hook for contact operations with loading state management
 */
export function useContactOperations(): UseContactOperationsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // CRUD Operations
  const getContact = useCallback(
    async (id: EntityId): Promise<Contact | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.getById(id);
        if (!result.success) {
          setError(result.error || 'Failed to fetch contact');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.getContact failed', {
          id,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const getAllContacts = useCallback(
    async (
      params?: ListQueryParams
    ): Promise<PaginatedResult<Contact> | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.getAll(params);
        if (!result.success) {
          setError(result.error || 'Failed to fetch contacts');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.getAllContacts failed', {
          params,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const createContact = useCallback(
    async (data: CreateContactInput): Promise<Contact | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.create(data);
        if (!result.success) {
          setError(result.error || 'Failed to create contact');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.createContact failed', {
          data,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const updateContact = useCallback(
    async (id: EntityId, data: UpdateContactInput): Promise<Contact | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.update(id, data);
        if (!result.success) {
          setError(result.error || 'Failed to update contact');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.updateContact failed', {
          id,
          data,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const deleteContact = useCallback(async (id: EntityId): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await ContactService.delete(id);
      if (!result.success) {
        setError(result.error || 'Failed to delete contact');
        return false;
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useContactOperations.deleteContact failed', {
        id,
        error: message,
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Search Operations
  const searchContacts = useCallback(
    async (query: string, limit?: number): Promise<Contact[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.search(query, limit);
        if (!result.success) {
          setError(result.error || 'Search failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.searchContacts failed', {
          query,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const searchByEmail = useCallback(
    async (email: string): Promise<Contact[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.searchByEmail(email);
        if (!result.success) {
          setError(result.error || 'Email search failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.searchByEmail failed', {
          email,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const searchByPhone = useCallback(
    async (phone: string): Promise<Contact[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.searchByPhone(phone);
        if (!result.success) {
          setError(result.error || 'Phone search failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.searchByPhone failed', {
          phone,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const findDuplicates = useCallback(
    async (contactId: EntityId): Promise<Contact[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.findDuplicates(contactId);
        if (!result.success) {
          setError(result.error || 'Duplicate search failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.findDuplicates failed', {
          contactId,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Relationship Operations
  const getByCompany = useCallback(
    async (companyId: EntityId): Promise<Contact[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.getByCompany(companyId);
        if (!result.success) {
          setError(result.error || 'Failed to fetch company contacts');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.getByCompany failed', {
          companyId,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Import/Export
  const exportContacts = useCallback(
    async (options: ExportOptions): Promise<ExportResult | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.export(options);
        if (!result.success) {
          setError(result.error || 'Export failed');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.exportContacts failed', {
          options,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const importContacts = useCallback(
    async (
      filePath: string,
      options: ImportOptions
    ): Promise<ImportResult | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.import(filePath, options);
        if (!result.success) {
          setError(result.error || 'Import failed');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.importContacts failed', {
          filePath,
          options,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Navigation
  const getNavigation = useCallback(
    async (
      contactId: EntityId
    ): Promise<{ previousId?: string; nextId?: string } | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.getNavigation(contactId);
        if (!result.success) {
          setError(result.error || 'Failed to get navigation');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.getNavigation failed', {
          contactId,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Intelligence
  const autoTag = useCallback(
    async (contactId: EntityId): Promise<string[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await ContactService.autoTag(contactId);
        if (!result.success) {
          setError(result.error || 'Auto-tagging failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useContactOperations.autoTag failed', {
          contactId,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return {
    isLoading,
    error,
    getContact,
    getAllContacts,
    createContact,
    updateContact,
    deleteContact,
    searchContacts,
    searchByEmail,
    searchByPhone,
    findDuplicates,
    getByCompany,
    exportContacts,
    importContacts,
    getNavigation,
    autoTag,
    clearError,
  };
}

export default useContactOperations;
