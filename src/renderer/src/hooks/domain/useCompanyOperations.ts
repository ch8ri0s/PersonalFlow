// SPDX-License-Identifier: EUPL-1.2
/**
 * useCompanyOperations Hook
 *
 * React hook for company operations. Provides a convenient interface
 * for components to interact with the CompanyService while managing
 * loading states, errors, and React lifecycle.
 *
 * Usage:
 *   const { getCompany, createCompany, isLoading, error } = useCompanyOperations();
 *   const company = await getCompany(id);
 */

import { useState, useCallback } from 'react';
import { CompanyService } from '../../services/domain';
import type {
  Company,
  Contact,
  Note,
  CreateCompanyInput,
  UpdateCompanyInput,
  ListQueryParams,
  PaginatedResult,
  EntityId,
} from '../../services/domain/types';
import type {
  CompanyDashboardItem,
  CompanyDashboardOptions,
} from '../../services/domain/CompanyService';
import { logger } from '../../utils/logger';

export interface UseCompanyOperationsReturn {
  // State
  isLoading: boolean;
  error: string | null;

  // CRUD Operations
  getCompany: (id: EntityId) => Promise<Company | null>;
  getAllCompanies: (
    params?: ListQueryParams
  ) => Promise<PaginatedResult<Company> | null>;
  getDashboard: (
    options?: CompanyDashboardOptions
  ) => Promise<CompanyDashboardItem[]>;
  createCompany: (data: CreateCompanyInput) => Promise<Company | null>;
  updateCompany: (
    id: EntityId,
    data: UpdateCompanyInput
  ) => Promise<Company | null>;
  deleteCompany: (id: EntityId) => Promise<boolean>;

  // Search
  searchCompanies: (query: string, limit?: number) => Promise<Company[]>;

  // Relationships
  getContacts: (companyId: EntityId) => Promise<Contact[]>;
  getNotes: (companyId: EntityId) => Promise<Note[]>;
  addNote: (
    companyId: EntityId,
    content: string,
    title?: string
  ) => Promise<Note | null>;
  deleteNote: (noteId: EntityId) => Promise<boolean>;

  // Batch Operations
  processAllContacts: () => Promise<{
    processed: number;
    updated: number;
  } | null>;
  autoTagContacts: (companyId: EntityId) => Promise<{ tagged: number } | null>;

  // Extraction
  extractFromContacts: (params?: {
    checkExisting?: boolean;
    limit?: number;
  }) => Promise<Array<{ name: string; domain?: string; contactCount: number }>>;
  createFromSuggestions: (
    suggestions: Array<{ name: string; domain?: string }>
  ) => Promise<{ created: number; skipped: number } | null>;

  // Utility
  clearError: () => void;
}

/**
 * Hook for company operations with loading state management
 */
export function useCompanyOperations(): UseCompanyOperationsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // CRUD Operations
  const getCompany = useCallback(
    async (id: EntityId): Promise<Company | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.getById(id);
        if (!result.success) {
          setError(result.error || 'Failed to fetch company');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.getCompany failed', {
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

  const getAllCompanies = useCallback(
    async (
      params?: ListQueryParams
    ): Promise<PaginatedResult<Company> | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.getAll(params);
        if (!result.success) {
          setError(result.error || 'Failed to fetch companies');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.getAllCompanies failed', {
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

  const getDashboard = useCallback(
    async (
      options?: CompanyDashboardOptions
    ): Promise<CompanyDashboardItem[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.getDashboard(options);
        if (!result.success) {
          setError(result.error || 'Failed to fetch company dashboard');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.getDashboard failed', {
          options,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const createCompany = useCallback(
    async (data: CreateCompanyInput): Promise<Company | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.create(data);
        if (!result.success) {
          setError(result.error || 'Failed to create company');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.createCompany failed', {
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

  const updateCompany = useCallback(
    async (id: EntityId, data: UpdateCompanyInput): Promise<Company | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.update(id, data);
        if (!result.success) {
          setError(result.error || 'Failed to update company');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.updateCompany failed', {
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

  const deleteCompany = useCallback(async (id: EntityId): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await CompanyService.delete(id);
      if (!result.success) {
        setError(result.error || 'Failed to delete company');
        return false;
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useCompanyOperations.deleteCompany failed', {
        id,
        error: message,
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Search
  const searchCompanies = useCallback(
    async (query: string, limit?: number): Promise<Company[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.search(query, limit);
        if (!result.success) {
          setError(result.error || 'Search failed');
          return [];
        }
        return result.data?.companies || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.searchCompanies failed', {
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

  // Relationships
  const getContacts = useCallback(
    async (companyId: EntityId): Promise<Contact[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.getContacts(companyId);
        if (!result.success) {
          setError(result.error || 'Failed to fetch contacts');
          return [];
        }
        return result.data?.contacts || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.getContacts failed', {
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

  const getNotes = useCallback(async (companyId: EntityId): Promise<Note[]> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await CompanyService.getNotes(companyId);
      if (!result.success) {
        setError(result.error || 'Failed to fetch notes');
        return [];
      }
      return result.data || [];
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useCompanyOperations.getNotes failed', {
        companyId,
        error: message,
      });
      return [];
    } finally {
      setIsLoading(false);
    }
  }, []);

  const addNote = useCallback(
    async (
      companyId: EntityId,
      content: string,
      title?: string
    ): Promise<Note | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.addNote(companyId, content, title);
        if (!result.success) {
          setError(result.error || 'Failed to add note');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.addNote failed', {
          companyId,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const deleteNote = useCallback(async (noteId: EntityId): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await CompanyService.deleteNote(noteId);
      if (!result.success) {
        setError(result.error || 'Failed to delete note');
        return false;
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useCompanyOperations.deleteNote failed', {
        noteId,
        error: message,
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Batch Operations
  const processAllContacts = useCallback(async (): Promise<{
    processed: number;
    updated: number;
  } | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await CompanyService.processAllContacts();
      if (!result.success) {
        setError(result.error || 'Failed to process contacts');
        return null;
      }
      return result.data || null;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useCompanyOperations.processAllContacts failed', {
        error: message,
      });
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const autoTagContacts = useCallback(
    async (companyId: EntityId): Promise<{ tagged: number } | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.autoTagContacts(companyId);
        if (!result.success) {
          setError(result.error || 'Auto-tagging failed');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.autoTagContacts failed', {
          companyId,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Extraction
  const extractFromContacts = useCallback(
    async (params?: {
      checkExisting?: boolean;
      limit?: number;
    }): Promise<
      Array<{ name: string; domain?: string; contactCount: number }>
    > => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.extractFromContacts(params || {});
        if (!result.success) {
          setError(result.error || 'Extraction failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.extractFromContacts failed', {
          params,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const createFromSuggestions = useCallback(
    async (
      suggestions: Array<{ name: string; domain?: string }>
    ): Promise<{ created: number; skipped: number } | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await CompanyService.createFromSuggestions(suggestions);
        if (!result.success) {
          setError(result.error || 'Creation failed');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useCompanyOperations.createFromSuggestions failed', {
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return {
    isLoading,
    error,
    getCompany,
    getAllCompanies,
    getDashboard,
    createCompany,
    updateCompany,
    deleteCompany,
    searchCompanies,
    getContacts,
    getNotes,
    addNote,
    deleteNote,
    processAllContacts,
    autoTagContacts,
    extractFromContacts,
    createFromSuggestions,
    clearError,
  };
}

export default useCompanyOperations;
