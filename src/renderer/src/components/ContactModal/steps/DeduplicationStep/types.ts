/**
 * Type definitions for the DeduplicationStep component
 * Extracted from DeduplicationStep.tsx for better organization
 */

// Contact data passed to the deduplication step
export interface ContactData {
  firstName?: string;
  lastName?: string;
  emails?: Array<{ value: string; isPrimary: boolean }>;
  phones?: Array<{ value: string; isPrimary: boolean }>;
  phone?: string;
  company?: string | { name: string };
  companyName?: string;
  jobTitle?: string;
}

// Props for the DeduplicationStep component
export interface DeduplicationStepProps {
  contactData: ContactData;
  onNext: (data?: DeduplicationStepResult) => void;
  onBack?: () => void;
  hideButtons?: boolean;
  onChange?: (data: { duplicateCheckResult: DuplicateCheckResult }) => void;
}

// Result of the deduplication check
export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: DuplicateContact[];
  reasoning?: string;
  analysisDetails?: AnalysisDetails;
}

// Details about a potential duplicate contact
export interface DuplicateContact {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  emails?: Array<{ value: string; isPrimary: boolean }>;
  phone?: string;
  phones?: Array<{ value: string; isPrimary: boolean }>;
  company?: string;
  companyName?: string;
  jobTitle?: string;
  confidence?: number;
  matchReason?: string;
}

// Analysis details from the deduplication service
export interface AnalysisDetails {
  emailMatches: number;
  nameMatches: number;
  phoneMatches: number;
  overallScore: number;
}

// Merge field selections - which source to use for each field
export interface MergeSelections {
  firstName: 'existing' | 'new';
  lastName: 'existing' | 'new';
  phone: 'existing' | 'new';
  company: 'existing' | 'new';
  jobTitle: 'existing' | 'new';
}

// Result passed to onNext callback
export interface DeduplicationStepResult {
  action?: 'create_new' | 'update';
  skipDuplicateCheck?: boolean;
  skipRemainingSteps?: boolean;
  duplicateCheckResult?: DuplicateCheckResult;
  contactId?: string;
  mergedData?: MergedContactData;
  mergeSelections?: MergeSelections;
}

// Merged contact data when combining two contacts
export interface MergedContactData {
  firstName?: string;
  lastName?: string;
  phone?: string;
  company?: string;
  companyName?: string;
  jobTitle?: string;
  emails: Array<{ value: string; isPrimary?: boolean }>;
  phones: Array<{ value: string; isPrimary?: boolean }>;
}

// State of the duplicate check process
export enum CheckState {
  CHECKING = 'checking',
  NO_DUPLICATES = 'no_duplicates',
  DUPLICATES_FOUND = 'duplicates_found',
  ERROR = 'error',
}

// Field definition for merge selection UI
export interface MergeField {
  key: keyof MergeSelections;
  label: string;
  existingValue: string | undefined;
  newValue: string | undefined;
  shouldShow: boolean;
}
