// SPDX-License-Identifier: EUPL-1.2
/**
 * Type definitions for ContactModal component
 *
 * This file contains all TypeScript interfaces for the ContactModal workflow,
 * including form data, workflow state, and submission payloads.
 *
 * Naming Convention:
 * - Frontend (this file): camelCase
 * - Backend: snake_case (see BackendContactData, BackendEmailEntry, BackendPhoneEntry)
 */

import type React from 'react';

// =============================================================================
// Contact Method Types (Frontend - camelCase)
// =============================================================================

/**
 * Email entry as used in the frontend form
 */
export interface EmailEntry {
  /** Entity id of the existing Email — required for update/remove diff. Absent means new row. */
  id?: string;
  value?: string;
  type?: string;
  isPrimary?: boolean;
  isVerified?: boolean;
}

/**
 * Phone entry as used in the frontend form
 */
export interface PhoneEntry {
  /** Entity id of the existing Phone — required for update/remove diff. Absent means new row. */
  id?: string;
  value?: string;
  type?: string;
  isPrimary?: boolean;
  countryCode?: string;
}

// =============================================================================
// Contact Method Types (Backend - snake_case)
// =============================================================================

/**
 * Email entry as sent to the backend
 */
export interface BackendEmailEntry {
  address: string;
  type: string;
  is_primary: boolean;
  is_verified: boolean;
}

/**
 * Phone entry as sent to the backend
 */
export interface BackendPhoneEntry {
  number: string;
  type: string;
  is_primary: boolean;
  country_code: string;
}

// =============================================================================
// Form Data Types
// =============================================================================

/**
 * Contact form data as used in the modal (frontend camelCase format)
 * This represents the state of the contact data throughout the wizard steps.
 */
export interface ContactFormData {
  // Core identification
  firstName?: string;
  lastName?: string;

  // Professional info
  jobTitle?: string;
  companyName?: string;
  company?: string | { name: string }; // Alternative field name used in some contexts
  companyId?: string;

  // Contact methods
  emails?: EmailEntry[];
  phones?: PhoneEntry[];

  // Additional info
  notes?: string;
  linkedinUrl?: string;

  // References
  meetingIds?: string[];

  // Backend field names (snake_case) - may be present in initialData
  first_name?: string;
  last_name?: string;
  job_title?: string;
}

/**
 * Initial data that can be passed to the ContactModal
 * Supports both camelCase and snake_case for flexibility
 */
export interface ContactModalInitialData extends ContactFormData {
  id?: string;
}

// =============================================================================
// Duplicate Check Types
// =============================================================================

/**
 * Analysis details from duplicate detection
 */
export interface DuplicateAnalysisDetails {
  emailMatches: number;
  nameMatches: number;
  phoneMatches: number;
  overallScore: number;
}

/**
 * A possible duplicate contact found during deduplication
 */
export interface PossibleDuplicate {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  companyName?: string;
  jobTitle?: string;
  confidence?: number;
  matchReason?: string;
  emails?: EmailEntry[];
  phones?: PhoneEntry[];
}

/**
 * Result of a duplicate check operation
 */
export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: PossibleDuplicate[];
  reasoning?: string;
  analysisDetails?: DuplicateAnalysisDetails;
}

// =============================================================================
// Workflow Step Data Types
// =============================================================================

/**
 * Data collected/produced by the Information step
 */
export interface InformationStepData {
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  companyName?: string;
  notes?: string;
  emails: EmailEntry[];
  phones: PhoneEntry[];
  meetingIds: string[];
}

/**
 * Data collected/produced by the Deduplication step
 */
export interface DeduplicationStepData {
  skipDuplicateCheck?: boolean;
  duplicateCheckResult?: DuplicateCheckResult;
  action?: 'merge' | 'create_new' | 'update';
  contactId?: string;
  mergedData?: Partial<ContactFormData>;
  mergeSelections?: MergeSelections;
  skipRemainingSteps?: boolean;
}

/**
 * Merge field selections when merging with an existing contact
 */
export interface MergeSelections {
  firstName: 'existing' | 'new';
  lastName: 'existing' | 'new';
  phone: 'existing' | 'new';
  company: 'existing' | 'new';
  jobTitle: 'existing' | 'new';
}

/**
 * Employment details for company step
 */
export interface EmploymentDetails {
  jobTitle?: string;
  startDate?: string;
  endDate?: string | null;
  isCurrent?: boolean;
}

/**
 * Data collected/produced by the Company step
 */
export interface CompanyStepData {
  company?: { name: string } | string;
  companyName?: string;
  companyId?: string;
  employment?: EmploymentDetails | null;
  skipCompany?: boolean;
  skipCompanyExtraction?: boolean;
}

// =============================================================================
// Workflow State Types
// =============================================================================

/**
 * Complete workflow data state tracking all step results
 */
export interface WorkflowData {
  information?: InformationStepData;
  deduplication?: DeduplicationStepData;
  company?: CompanyStepData;
}

/**
 * Options controlling the contact creation/update workflow
 */
export interface WorkflowOptions {
  skipDuplicateCheck: boolean;
  skipCompanyExtraction: boolean;
  backgroundMode: boolean;
}

// =============================================================================
// Submission Types (Backend Format)
// =============================================================================

/**
 * Contact data transformed to backend snake_case format
 */
export interface BackendContactData {
  first_name: string;
  last_name: string;
  job_title: string;
  notes: string;
  emails: BackendEmailEntry[];
  phones: BackendPhoneEntry[];
  meeting_ids: string[];
  linkedin_url?: string;
  company?: string;
  company_id?: string;
}

/**
 * Final submission payload sent to the backend
 */
export interface ContactSubmissionData {
  streamlinedData: BackendContactData;
  workflowOptions: WorkflowOptions;
}

// =============================================================================
// Step Component Props Types
// =============================================================================

/**
 * Common props shared by all workflow step components
 */
export interface BaseStepProps {
  contactData: ContactFormData;
  workflowData?: WorkflowData;
  mode: 'create' | 'update';
  onNext?: (data?: StepOutputData) => void;
  onBack?: () => void;
  onSubmit?: (data?: StepOutputData) => void;
  isSubmitting?: boolean;
  hideButtons?: boolean;
  onChange?: (data: Partial<ContactFormData & DeduplicationStepData>) => void;
}

/**
 * Union type for data that can be output from any step
 */
export type StepOutputData =
  | InformationStepData
  | DeduplicationStepData
  | CompanyStepData
  | null;

// =============================================================================
// Component Props Types
// =============================================================================

/**
 * Props for the ContactModal component
 */
export interface ContactModalProps {
  mode: 'create' | 'update';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ContactSubmissionData) => void | Promise<void>;
  initialData?: ContactModalInitialData;
  initialStep?: number;
  /** Optional variant for modal styling (legacy prop) */
  variant?: 'form' | 'dialog';
  /** Optional display mode (legacy prop) */
  displayMode?: 'simple' | 'full';
  /** Contact ID for update mode (legacy prop) */
  contactId?: string;
}

/**
 * Props for the InformationStep component
 */
export interface InformationStepProps extends BaseStepProps {
  contactData: ContactFormData;
}

/**
 * Props for the DeduplicationStep component
 */
export interface DeduplicationStepProps {
  contactData: ContactFormData;
  onNext: (data?: DeduplicationStepData) => void;
  onBack?: () => void;
  hideButtons?: boolean;
  onChange?: (data: { duplicateCheckResult: DuplicateCheckResult }) => void;
}

/**
 * Props for the CompanyStep component
 */
export interface CompanyStepProps {
  contactData: ContactFormData;
  workflowData?: WorkflowData;
  onNext: (data?: CompanyStepData) => void;
  onBack?: () => void;
  hideButtons?: boolean;
  onChange?: (data: Partial<ContactFormData>) => void;
}

/**
 * Workflow step definition
 * Note: component uses a flexible type to accommodate different step components
 * that have slightly different prop requirements
 */
export interface WorkflowStep {
  id: string;
  title: string;
  description: string;

  component: React.ComponentType<any>;
  showInMode: ('create' | 'update')[];
}

/**
 * Step indicator item (simplified step info for display)
 */
export interface StepIndicatorItem {
  id: string;
  title: string;
  description: string;
}
