// SPDX-License-Identifier: EUPL-1.2
import { useCallback, useState } from 'react';
import { logger } from '../../utils/logger';
import {
  contactStreamlinedClient,
  contactQuickClient,
  contactBatchClient,
} from '../../ipc/clients';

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

interface IpcResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

type DuplicateCheckResult = {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: any[];
};

type ValidationResult = {
  isValid: boolean;
  errors: Record<string, string>;
};

const NO_DUPLICATES: DuplicateCheckResult = {
  hasDuplicates: false,
  confidence: 0,
  possibleDuplicates: [],
};

/**
 * Format a contact's display name for log payloads.
 */
function formatContactName(
  contactData: Pick<StreamlinedContactData, 'firstName' | 'lastName'>
): string {
  return `${contactData.firstName} ${contactData.lastName}`;
}

/**
 * Run an IPC call wrapped in standard logging + error handling, toggling a
 * loading flag while the request is in flight.
 */
async function runIpcOp<T>(options: {
  setLoading: (value: boolean) => void;
  startMessage: string;
  successMessage: string;
  failureMessage: string;
  defaultErrorMessage: string;
  startContext?: Record<string, unknown>;
  successContext?: (data: T) => Record<string, unknown>;
  call: () => Promise<IpcResponse<T>>;
}): Promise<T> {
  const {
    setLoading,
    startMessage,
    successMessage,
    failureMessage,
    defaultErrorMessage,
    startContext,
    successContext,
    call,
  } = options;

  setLoading(true);
  try {
    logger.debug(startMessage, startContext);

    const result = await call();
    if (!result.success || result.data === undefined) {
      throw new Error(result.error || defaultErrorMessage);
    }

    logger.info(
      successMessage,
      successContext ? successContext(result.data) : undefined
    );
    return result.data;
  } catch (error: any) {
    logger.error(failureMessage, { error });
    throw error;
  } finally {
    setLoading(false);
  }
}

/**
 * Create a single contact using the streamlined workflow.
 */
function createContactOp(
  setIsCreating: (v: boolean) => void,
  contactData: StreamlinedContactData,
  options: WorkflowOptions
): Promise<WorkflowResult> {
  return runIpcOp<WorkflowResult>({
    setLoading: setIsCreating,
    startMessage: 'useStreamlinedContact: Creating contact',
    successMessage: 'useStreamlinedContact: Contact created successfully',
    failureMessage: 'useStreamlinedContact: Contact creation failed',
    defaultErrorMessage: 'Failed to create contact',
    startContext: { name: formatContactName(contactData), options },
    successContext: (data) => ({ contactId: data.contactId }),
    call: () =>
      contactStreamlinedClient.create({
        streamlinedData: contactData as unknown as Record<string, unknown>,
        workflowOptions: options as Record<string, unknown>,
      }) as Promise<IpcResponse<WorkflowResult>>,
  });
}

/**
 * Quick create with minimal options (background processing).
 */
function quickCreateOp(
  setIsCreating: (v: boolean) => void,
  contactData: Pick<StreamlinedContactData, 'firstName' | 'lastName'> &
    Partial<StreamlinedContactData>
): Promise<WorkflowResult> {
  return runIpcOp<WorkflowResult>({
    setLoading: setIsCreating,
    startMessage: 'useStreamlinedContact: Quick creating contact',
    successMessage: 'useStreamlinedContact: Quick contact created successfully',
    failureMessage: 'useStreamlinedContact: Quick contact creation failed',
    defaultErrorMessage: 'Failed to quick create contact',
    startContext: { name: formatContactName(contactData) },
    successContext: (data) => ({ contactId: data.contactId }),
    call: () =>
      contactQuickClient.create(
        contactData as unknown as Record<string, unknown>
      ) as Promise<IpcResponse<WorkflowResult>>,
  });
}

/**
 * Create multiple contacts in batch.
 */
function batchCreateOp(
  setIsBatchCreating: (v: boolean) => void,
  contacts: StreamlinedContactData[],
  options: WorkflowOptions & { batchSize?: number }
): Promise<BatchResult> {
  return runIpcOp<BatchResult>({
    setLoading: setIsBatchCreating,
    startMessage: 'useStreamlinedContact: Batch creating contacts',
    successMessage: 'useStreamlinedContact: Batch contacts created',
    failureMessage: 'useStreamlinedContact: Batch contact creation failed',
    defaultErrorMessage: 'Failed to batch create contacts',
    startContext: { count: contacts.length, options },
    successContext: (data) => ({ summary: data.summary }),
    call: () =>
      contactBatchClient.create({
        contacts: contacts as unknown[],
        options: options as Record<string, unknown>,
      }) as Promise<IpcResponse<BatchResult>>,
  });
}

/**
 * Validate contact data before creation. Errors are converted to a result
 * shape rather than thrown, matching the prior public contract.
 */
async function validateContactOp(
  setIsValidating: (v: boolean) => void,
  contactData: StreamlinedContactData
): Promise<ValidationResult> {
  try {
    return await runIpcOp<ValidationResult>({
      setLoading: setIsValidating,
      startMessage: 'useStreamlinedContact: Validating contact',
      successMessage: 'useStreamlinedContact: Contact validation completed',
      failureMessage: 'useStreamlinedContact: Contact validation failed',
      defaultErrorMessage: 'Validation failed',
      startContext: { name: formatContactName(contactData) },
      call: () =>
        contactStreamlinedClient.validate(
          contactData as unknown as Record<string, unknown>
        ) as Promise<IpcResponse<ValidationResult>>,
    });
  } catch (error: any) {
    return {
      isValid: false,
      errors: { general: error.message || 'Validation failed' },
    };
  }
}

/**
 * Check for duplicates without creating. Errors collapse to "no duplicates"
 * so callers don't need to handle them.
 */
async function checkDuplicatesOp(
  setIsCheckingDuplicates: (v: boolean) => void,
  contactData: StreamlinedContactData
): Promise<DuplicateCheckResult> {
  try {
    return await runIpcOp<DuplicateCheckResult>({
      setLoading: setIsCheckingDuplicates,
      startMessage: 'useStreamlinedContact: Checking duplicates',
      successMessage: 'useStreamlinedContact: Duplicate check completed',
      failureMessage: 'useStreamlinedContact: Duplicate check failed',
      defaultErrorMessage: 'Duplicate check failed',
      startContext: { name: formatContactName(contactData) },
      call: () =>
        contactStreamlinedClient.checkDuplicates(
          contactData as unknown as Record<string, unknown>
        ) as Promise<IpcResponse<DuplicateCheckResult>>,
    });
  } catch {
    return NO_DUPLICATES;
  }
}

/**
 * Hook for streamlined contact creation with simplified workflow
 */
export function useStreamlinedContact() {
  const [isCreating, setIsCreating] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
  const [isBatchCreating, setIsBatchCreating] = useState(false);

  const createContact = useCallback(
    (contactData: StreamlinedContactData, options: WorkflowOptions = {}) =>
      createContactOp(setIsCreating, contactData, options),
    []
  );

  const quickCreate = useCallback(
    (
      contactData: Pick<StreamlinedContactData, 'firstName' | 'lastName'> &
        Partial<StreamlinedContactData>
    ) => quickCreateOp(setIsCreating, contactData),
    []
  );

  const batchCreate = useCallback(
    (
      contacts: StreamlinedContactData[],
      options: WorkflowOptions & { batchSize?: number } = {}
    ) => batchCreateOp(setIsBatchCreating, contacts, options),
    []
  );

  const validateContact = useCallback(
    (contactData: StreamlinedContactData) =>
      validateContactOp(setIsValidating, contactData),
    []
  );

  const checkDuplicates = useCallback(
    (contactData: StreamlinedContactData) =>
      checkDuplicatesOp(setIsCheckingDuplicates, contactData),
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
