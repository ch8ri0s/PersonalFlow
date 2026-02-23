// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Modal Type Definitions
 * Types for the unified contact creation/editing modal
 */

/**
 * Multi-value field structure
 */
export interface MultiValueField {
  id?: string;
  value: string;
  isPrimary?: boolean;
  label?: string;
}

/**
 * Meeting ID with platform
 */
export interface MeetingId extends MultiValueField {
  platform: 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other';
}

/**
 * Contact form data structure
 */
export interface ContactFormData {
  // Basic Information
  firstName: string;
  lastName: string;

  // Contact Methods
  emails: MultiValueField[];
  phones: MultiValueField[];

  // Professional Information
  company?: string;
  companyId?: string;
  jobTitle?: string;
  linkedinUrl?: string;

  // Communication
  meetingIds?: MeetingId[];
  notes?: string;

  // Metadata
  source?: 'manual' | 'gmail' | 'linkedin' | 'import';
  sourceId?: string;
  tags?: string[];
}

/**
 * Field-level validation errors
 */
export interface FieldErrors {
  firstName?: string[];
  lastName?: string[];
  emails?: (string[] | null)[];
  phones?: (string[] | null)[];
  company?: string[];
  jobTitle?: string[];
  linkedinUrl?: string[];
  meetingIds?: (string[] | null)[];
  notes?: string[];
  [key: string]: any;
}

/**
 * Validation result structure
 */
export interface ValidationResult {
  isValid: boolean;
  fieldErrors: FieldErrors;
  errorCount: number;
  warnings?: string[];
}

/**
 * Validation state for the modal
 */
export interface ValidationState {
  isDirty: boolean;
  isValidating: boolean;
  errors: FieldErrors;
  touchedFields: Set<string>;
  showErrors: boolean;
}

/**
 * Duplicate detection result
 */
export interface DuplicateCheckResult {
  isDuplicate: boolean;
  confidence: number;
  matches: DuplicateMatch[];
  suggestedAction?: 'merge' | 'create_new' | 'cancel';
}

/**
 * Matched duplicate contact
 */
export interface DuplicateMatch {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  matchType: 'exact' | 'similar' | 'possible';
  matchReasons: string[];
  confidence: number;
}

/**
 * Modal mode configuration
 */
export type ModalMode = 'create' | 'edit' | 'quick-add' | 'import';

/**
 * Modal props
 */
export interface AddContactModalProps {
  mode: ModalMode;
  isOpen: boolean;
  onClose: () => void;
  onSave?: (contact: ContactFormData) => Promise<void>;
  prefillData?: Partial<ContactFormData>;
  contactId?: string; // For edit mode
  allowMultiple?: boolean; // For "Add another" functionality
}

/**
 * Company autocomplete suggestion
 */
export interface CompanySuggestion {
  id: string;
  name: string;
  domain?: string;
  employees?: number;
  industry?: string;
  logoUrl?: string;
  isNew?: boolean; // Indicates this is a "Create new" option
}

/**
 * Enrichment data from external sources
 */
export interface EnrichmentData {
  source: 'gmail' | 'linkedin' | 'clearbit' | 'other';
  confidence: number;
  data: {
    company?: string;
    jobTitle?: string;
    phone?: string;
    linkedinUrl?: string;
    profilePhoto?: string;
    additionalEmails?: string[];
    bio?: string;
  };
  fetchedAt: Date;
}

/**
 * Modal state management
 */
export interface ContactModalState {
  mode: ModalMode;
  formData: ContactFormData;
  validation: ValidationState;
  duplicateCheck?: DuplicateCheckResult;
  enrichmentData?: EnrichmentData[];
  isSubmitting: boolean;
  isSaving: boolean;
  hasUnsavedChanges: boolean;
  error?: string;
  successMessage?: string;
}

/**
 * Service interfaces for dependency injection
 */
export interface IContactValidationService {
  validateForm(data: ContactFormData): ValidationResult;
  validateField(field: keyof ContactFormData, value: any): string[] | null;
  checkDuplicate(data: ContactFormData): Promise<DuplicateCheckResult>;
}

export interface IContactEnrichmentService {
  enrichFromEmail(email: string): Promise<EnrichmentData | null>;
  enrichFromLinkedIn(url: string): Promise<EnrichmentData | null>;
  suggestCompany(email: string): string | null;
}

export interface ICompanyAutocompleteService {
  searchCompanies(query: string): Promise<CompanySuggestion[]>;
  createCompany(name: string): Promise<string>;
  getCompanyById(id: string): Promise<CompanySuggestion | null>;
}

/**
 * Analytics event types
 */
export interface ContactModalAnalytics {
  event:
    | 'modal_opened'
    | 'modal_closed'
    | 'contact_created'
    | 'contact_updated'
    | 'duplicate_detected'
    | 'enrichment_applied'
    | 'validation_error'
    | 'field_reordered';
  properties: {
    mode: ModalMode;
    source?: string;
    fieldsFilled?: number;
    totalFields?: number;
    duplicateConfidence?: number;
    enrichmentSource?: string;
    errorField?: string;
    timeSpent?: number;
  };
}

/**
 * Configuration for LLM deduplication
 */
export interface DeduplicationConfig {
  enabled: boolean;
  confidenceThreshold: number;
  prompt?: string;
  checkFields: string[];
  ignoreCaseFor: string[];
  customRules?: Array<{
    field: string;
    pattern: RegExp;
    weight: number;
  }>;
}
