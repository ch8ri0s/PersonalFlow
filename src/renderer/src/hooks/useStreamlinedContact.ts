// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import {
  contactStreamlinedClient,
  contactQuickClient,
  contactBatchClient,
} from '../ipc/clients';
import { logger } from '../utils/logger';

export interface StreamlinedContactData {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  company?: string;
  notes?: string;
  emails?: Array<{ value: string; isPrimary?: boolean }>;
  phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  linkedinUrl?: string;
}

export interface WorkflowOptions {
  backgroundMode?: boolean;
  skipDuplicateCheck?: boolean;
  skipCompanyExtraction?: boolean;
  showConfirmation?: boolean;
  duplicateThreshold?: number;
  autoMergeThreshold?: number;
  createMissingCompanies?: boolean;
}

export interface WorkflowResult {
  success: boolean;
  contactId: string;
  isNewContact: boolean;
  companyId?: string;
  isNewCompany?: boolean;
  duplicateAction?: 'none' | 'merged' | 'skipped';
  companyAction?: 'none' | 'created' | 'linked' | 'skipped';
  requiresConfirmation?: boolean;
  confirmationData?: {
    duplicates?: Array<{ id: string; name: string; confidence: number }>;
    companyCreated?: { id: string; name: string };
  };
}

export interface BatchResult {
  results: Array<{
    index: number;
    contactName: string;
    success: boolean;
    data?: WorkflowResult;
    error?: string;
  }>;
  summary: {
    total: number;
    successful: number;
    errors: number;
    successRate: number;
  };
}

/**
 * Hook for streamlined contact creation with simplified workflow
 */
export function useStreamlinedContact() {
  const [isCreating, setIsCreating] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
  const [isBatchCreating, setIsBatchCreating] = useState(false);

  /**
   * Create a single contact using streamlined workflow
   */
  const createContact = useCallback(
    async (
      contactData: StreamlinedContactData,
      options: WorkflowOptions = {}
    ): Promise<WorkflowResult> => {
      setIsCreating(true);

      try {
        logger.debug('useStreamlinedContact: Creating contact', {
          name: `${contactData.firstName} ${contactData.lastName}`,
          options,
        });

        const result = await contactStreamlinedClient.create({
          streamlinedData: contactData as unknown as Record<string, unknown>,
          workflowOptions: options as unknown as Record<string, unknown>,
        });

        if (result.success) {
          const data = result.data as WorkflowResult;
          logger.info('useStreamlinedContact: Contact created successfully', {
            contactId: data.contactId,
          });
          return data;
        } else {
          throw new Error(result.error || 'Failed to create contact');
        }
      } catch (error: any) {
        logger.error('useStreamlinedContact: Contact creation failed', {
          error,
        });
        throw error;
      } finally {
        setIsCreating(false);
      }
    },
    []
  );

  /**
   * Quick create with minimal options (background processing)
   */
  const quickCreate = useCallback(
    async (
      contactData: Pick<StreamlinedContactData, 'firstName' | 'lastName'> &
        Partial<StreamlinedContactData>
    ): Promise<WorkflowResult> => {
      setIsCreating(true);

      try {
        logger.debug('useStreamlinedContact: Quick creating contact', {
          name: `${contactData.firstName} ${contactData.lastName}`,
        });

        const result = await contactQuickClient.create(
          contactData as unknown as Record<string, unknown>
        );

        if (result.success) {
          const data = result.data as WorkflowResult;
          logger.info(
            'useStreamlinedContact: Quick contact created successfully',
            {
              contactId: data.contactId,
            }
          );
          return data;
        } else {
          throw new Error(result.error || 'Failed to quick create contact');
        }
      } catch (error: any) {
        logger.error('useStreamlinedContact: Quick contact creation failed', {
          error,
        });
        throw error;
      } finally {
        setIsCreating(false);
      }
    },
    []
  );

  /**
   * Create multiple contacts in batch
   */
  const batchCreate = useCallback(
    async (
      contacts: StreamlinedContactData[],
      options: WorkflowOptions & { batchSize?: number } = {}
    ): Promise<BatchResult> => {
      setIsBatchCreating(true);

      try {
        logger.debug('useStreamlinedContact: Batch creating contacts', {
          count: contacts.length,
          options,
        });

        const result = await contactBatchClient.create({
          contacts: contacts as unknown as unknown[],
          options: options as unknown as Record<string, unknown>,
        });

        if (result.success) {
          const data = result.data as BatchResult;
          logger.info('useStreamlinedContact: Batch contacts created', {
            summary: data.summary,
          });
          return data;
        } else {
          throw new Error(result.error || 'Failed to batch create contacts');
        }
      } catch (error: any) {
        logger.error('useStreamlinedContact: Batch contact creation failed', {
          error,
        });
        throw error;
      } finally {
        setIsBatchCreating(false);
      }
    },
    []
  );

  /**
   * Validate contact data before creation
   */
  const validateContact = useCallback(
    async (
      contactData: StreamlinedContactData
    ): Promise<{ isValid: boolean; errors: Record<string, string> }> => {
      setIsValidating(true);

      try {
        logger.debug('useStreamlinedContact: Validating contact', {
          name: `${contactData.firstName} ${contactData.lastName}`,
        });

        const result = await contactStreamlinedClient.validate(
          contactData as unknown as Record<string, unknown>
        );

        if (result.success) {
          return result.data as {
            isValid: boolean;
            errors: Record<string, string>;
          };
        } else {
          throw new Error(result.error || 'Validation failed');
        }
      } catch (error: any) {
        logger.error('useStreamlinedContact: Contact validation failed', {
          error,
        });
        return {
          isValid: false,
          errors: { general: error.message || 'Validation failed' },
        };
      } finally {
        setIsValidating(false);
      }
    },
    []
  );

  /**
   * Check for duplicates without creating
   */
  const checkDuplicates = useCallback(
    async (
      contactData: StreamlinedContactData
    ): Promise<{
      hasDuplicates: boolean;
      confidence: number;
      possibleDuplicates: any[];
    }> => {
      setIsCheckingDuplicates(true);

      try {
        logger.debug('useStreamlinedContact: Checking duplicates', {
          name: `${contactData.firstName} ${contactData.lastName}`,
        });

        const result = await contactStreamlinedClient.checkDuplicates(
          contactData as unknown as Record<string, unknown>
        );

        if (result.success) {
          return result.data as {
            hasDuplicates: boolean;
            confidence: number;
            possibleDuplicates: any[];
          };
        } else {
          // Don't throw - return no duplicates as fallback
          logger.warn('Duplicate check failed, assuming no duplicates', {
            error: result.error,
          });
          return {
            hasDuplicates: false,
            confidence: 0,
            possibleDuplicates: [],
          };
        }
      } catch (error: any) {
        logger.error('useStreamlinedContact: Duplicate check failed', {
          error,
        });
        // Don't throw - return no duplicates as fallback
        return {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
        };
      } finally {
        setIsCheckingDuplicates(false);
      }
    },
    []
  );

  return {
    // Creation methods
    createContact,
    quickCreate,
    batchCreate,

    // Validation methods
    validateContact,
    checkDuplicates,

    // Loading states
    isCreating,
    isValidating,
    isCheckingDuplicates,
    isBatchCreating,

    // Convenience state
    isLoading:
      isCreating || isValidating || isCheckingDuplicates || isBatchCreating,
  };
}

/**
 * Simple hook for quick contact creation (most common use case)
 */
export function useQuickContact() {
  const { quickCreate, isCreating } = useStreamlinedContact();

  return {
    createContact: quickCreate,
    isCreating,
  };
}

/**
 * Hook for batch contact operations (imports, etc.)
 */
export function useBatchContact() {
  const { batchCreate, isBatchCreating } = useStreamlinedContact();

  return {
    batchCreate,
    isCreating: isBatchCreating,
  };
}
