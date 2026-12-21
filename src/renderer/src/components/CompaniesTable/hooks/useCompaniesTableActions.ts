// SPDX-License-Identifier: EUPL-1.2

import { useState, useCallback } from 'react';
import { logger } from '../../../utils/logger';

export interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contactCount?: number;
  contact_count?: number;
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
  updated_at?: string;
}

/**
 * A delete rejected by the main-process rate limiter (`kg:entity:delete` allows
 * 50 requests per minute). `retryAfter` is in seconds, as the IPC factory sends it.
 */
export class RateLimitedError extends Error {
  readonly retryAfter: number;
  constructor(message: string, retryAfter: number) {
    super(message);
    this.name = 'RateLimitedError';
    this.retryAfter = retryAfter;
  }
}

/** Thrown by `deleteBulkCompanies` when some deletions failed; says which. */
export class BulkDeleteError extends Error {
  readonly failedIds: string[];
  readonly deletedCount: number;
  constructor(failedIds: string[], total: number) {
    super(`Failed to delete ${failedIds.length} company(s)`);
    this.name = 'BulkDeleteError';
    this.failedIds = failedIds;
    this.deletedCount = total - failedIds.length;
  }
}

/** Waits granted to one id when rate limited, before it is reported failed. */
const MAX_RATE_LIMIT_RETRIES = 2;
const MAX_RATE_LIMIT_WAIT_MS = 65_000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

interface UseCompaniesTableActionsProps {
  onUpdateCompany?: (
    id: string,
    data: Partial<Company>
  ) => Promise<{ success: boolean; error?: string }>;
  onDeleteCompany?: (companyId: string) => Promise<void>;
}

interface UseCompaniesTableActionsReturn {
  // Update actions
  updateCompanyField: (
    companyId: string,
    field: string,
    value: string
  ) => Promise<void>;

  // Delete actions
  deleteCompany: (company: Company) => void;
  confirmDeleteCompany: (company: Company) => Promise<void>;

  // Bulk actions
  deleteBulkCompanies: (companyIds: string[]) => Promise<void>;

  // State
  isUpdating: Record<string, boolean>;
  updateErrors: Record<string, string>;
  deleteModalCompany: Company | null;
  setDeleteModalCompany: (company: Company | null) => void;
}

/** Deletes one company, waiting out the rate limiter instead of failing. */
async function deleteWithBackoff(
  companyId: string,
  deleteOne: (companyId: string) => Promise<void>
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await deleteOne(companyId);
    } catch (error) {
      if (
        !(error instanceof RateLimitedError) ||
        attempt >= MAX_RATE_LIMIT_RETRIES
      ) {
        throw error;
      }
      const waitMs = Math.min(
        Math.max(error.retryAfter, 1) * 1000,
        MAX_RATE_LIMIT_WAIT_MS
      );
      logger.warn('Delete rate limited, waiting before retry', { waitMs });
      await sleep(waitMs);
    }
  }
}

export const useCompaniesTableActions = ({
  onUpdateCompany,
  onDeleteCompany,
}: UseCompaniesTableActionsProps): UseCompaniesTableActionsReturn => {
  const [isUpdating, setIsUpdating] = useState<Record<string, boolean>>({});
  const [updateErrors, setUpdateErrors] = useState<Record<string, string>>({});
  const [deleteModalCompany, setDeleteModalCompany] = useState<Company | null>(
    null
  );

  // Update a company field
  const updateCompanyField = useCallback(
    async (companyId: string, field: string, value: string) => {
      if (!onUpdateCompany) {
        logger.warn('onUpdateCompany not provided');
        return;
      }

      // Reject empty or whitespace-only values
      if (!value || value.trim() === '') {
        throw new Error('Value cannot be empty');
      }

      const updateKey = `${companyId}-${field}`;
      setIsUpdating((prev) => ({ ...prev, [updateKey]: true }));
      setUpdateErrors((prev) => {
        const next = { ...prev };
        delete next[updateKey];
        return next;
      });

      try {
        const updateData: Partial<Company> = { [field]: value };
        const response = await onUpdateCompany(companyId, updateData);

        if (!response.success) {
          throw new Error(response.error || 'Failed to update company');
        }

        logger.debug('Company field updated successfully', {
          companyId,
          field,
          value,
        });
      } catch (error) {
        logger.error('Failed to update company field', {
          companyId,
          field,
          value,
          error,
        });
        setUpdateErrors((prev) => ({
          ...prev,
          [updateKey]: error instanceof Error ? error.message : 'Update failed',
        }));
        throw error;
      } finally {
        setIsUpdating((prev) => {
          const next = { ...prev };
          delete next[updateKey];
          return next;
        });
      }
    },
    [onUpdateCompany]
  );

  // Delete a company (shows confirmation modal)
  const deleteCompany = useCallback((company: Company) => {
    setDeleteModalCompany(company);
  }, []);

  // Confirm and execute company deletion
  const confirmDeleteCompany = useCallback(
    async (company: Company) => {
      if (!onDeleteCompany) {
        logger.warn('onDeleteCompany not provided');
        return;
      }

      try {
        await onDeleteCompany(company.id);
        logger.debug('Company deleted successfully', { companyId: company.id });
        setDeleteModalCompany(null);
      } catch (error) {
        logger.error('Failed to delete company', {
          companyId: company.id,
          error,
        });
        throw error;
      }
    },
    [onDeleteCompany]
  );

  // Delete multiple companies
  const deleteBulkCompanies = useCallback(
    async (companyIds: string[]) => {
      if (!onDeleteCompany) {
        logger.warn('onDeleteCompany not provided');
        return;
      }

      logger.debug('Deleting multiple companies', { count: companyIds.length });

      const errors: string[] = [];
      for (const companyId of companyIds) {
        try {
          await deleteWithBackoff(companyId, onDeleteCompany);
        } catch (error) {
          logger.error('Failed to delete company in bulk operation', {
            companyId,
            error,
          });
          errors.push(companyId);
        }
      }

      if (errors.length > 0) {
        throw new BulkDeleteError(errors, companyIds.length);
      }

      logger.debug('Bulk deletion completed', {
        total: companyIds.length,
        failed: errors.length,
      });
    },
    [onDeleteCompany]
  );

  return {
    // Update actions
    updateCompanyField,

    // Delete actions
    deleteCompany,
    confirmDeleteCompany,

    // Bulk actions
    deleteBulkCompanies,

    // State
    isUpdating,
    updateErrors,
    deleteModalCompany,
    setDeleteModalCompany,
  };
};
