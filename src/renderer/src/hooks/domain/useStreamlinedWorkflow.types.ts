// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for {@link useStreamlinedWorkflow}.
 *
 * Split out of the hook to keep it under the 500-line file limit enforced by
 * `npm run check:components`. The hook re-exports these, so existing
 * `from './useStreamlinedWorkflow'` imports keep resolving unchanged.
 */
import type {
  StreamlinedContactData,
  WorkflowOptions,
  DuplicateContact,
  ConfirmationData,
} from '../../types/streamlinedContact';

export interface WorkflowResult {
  success: boolean;
  contactId?: string;
  requiresConfirmation?: boolean;
  confirmationData?: ConfirmationData;
  error?: string;
}

export interface CompanyExtractionData {
  extractedCompanies: Array<{
    id?: string;
    name: string;
    domain?: string;
    confidence: number;
    source: 'domain' | 'signature' | 'ai_inference';
    isExisting: boolean;
  }>;
  selectedCompany?: {
    id?: string;
    name: string;
    isNew: boolean;
  };
}

export interface UseStreamlinedWorkflowReturn {
  // State
  isSubmitting: boolean;
  showConfirmation: boolean;
  showMergeDialog: boolean;
  showCompanyDialog: boolean;
  confirmationData: ConfirmationData | null;
  selectedDuplicate: DuplicateContact | null;
  companyExtractionData: CompanyExtractionData | null;
  confirmationTimer: number | null;

  // Actions
  createContact: (
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<WorkflowResult>;
  updateContact: (
    contactId: string,
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions,
    originalData?: Partial<StreamlinedContactData>
  ) => Promise<WorkflowResult>;
  handleConfirmationProceed: (
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<void>;
  handleMergeComplete: (
    mergedData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<void>;
  handleMergeSkip: (
    formData: StreamlinedContactData,
    workflowOptions: WorkflowOptions
  ) => Promise<void>;
  handleCompanyConfirmation: (
    formData: StreamlinedContactData,
    companyDecision: {
      action: 'create' | 'select' | 'skip';
      companyId?: string;
      companyName?: string;
    },
    workflowOptions: WorkflowOptions
  ) => Promise<void>;

  // State management
  setShowConfirmation: (show: boolean) => void;
  setShowMergeDialog: (show: boolean) => void;
  setShowCompanyDialog: (show: boolean) => void;
  setSelectedDuplicate: (duplicate: DuplicateContact | null) => void;
  setCompanyExtractionData: (data: CompanyExtractionData | null) => void;
  startConfirmationTimer: () => void;
  stopConfirmationTimer: () => void;

  // Cleanup
  resetWorkflow: () => void;
}
