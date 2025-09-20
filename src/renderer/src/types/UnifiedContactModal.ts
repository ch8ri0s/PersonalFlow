export interface ContactMethodEntry {
  id: string;
  value: string;
  isPrimary: boolean;
}

export interface MeetingIDEntry {
  id: string;
  platform: 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other';
  meetingId: string;
  isPrimary: boolean;
}

export interface UnifiedContactFormData {
  firstName: string;
  lastName: string;
  displayName?: string;
  emails: ContactMethodEntry[];
  phones: ContactMethodEntry[];
  addresses: ContactMethodEntry[];
  meetingIds: MeetingIDEntry[];
  company: string;
  jobTitle: string;
  linkedinUrl: string;
  notes: string;
  skipDuplicateCheck?: boolean;
}

export interface ValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ValidationState {
  errors: Record<string, ValidationError>;
  isValid: boolean;
  isValidating: boolean;
}

export interface DuplicateContact {
  id: string;
  name: string;
  first_name?: string;
  last_name?: string;
  job_title?: string;
  email?: string;
  phone?: string;
  company?: string;
  notes?: string;
  linkedin?: string;
  emails?: Array<{ email: string; is_primary?: boolean }>;
  phones?: Array<{ phone: string; is_primary?: boolean; type?: string }>;
  confidence: number;
  matchingFields: string[];
}

export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: DuplicateContact[];
  reasoning: string;
}

export interface ContactModalState {
  mode: 'create' | 'edit' | 'quick-add';
  formData: UnifiedContactFormData;
  validation: ValidationState;
  duplicateCheck: DuplicateCheckResult | null;
  isDirty: boolean;
  isSubmitting: boolean;
  showAddAnother: boolean;
  isEnrichmentLoading: boolean;
}

export interface EnrichmentData {
  source: string; // Generic source - can be any string like 'gmail', 'linkedin', 'office365', etc.
  fields: Partial<UnifiedContactFormData>;
  confidence: number;
  metadata?: Record<string, any>;
  originalData?: any; // Store original suggestion/source data for reference
}

export interface UnifiedContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: UnifiedContactFormData) => Promise<void>;
  mode?: 'create' | 'edit' | 'quick-add';
  initialData?: Partial<UnifiedContactFormData>;
  enrichmentData?: EnrichmentData;
  source?: string; // Generic source - can be any string like 'navigation', 'contact-list', 'suggestion', etc.
  loading?: boolean;
  onDraftSave?: (data: UnifiedContactFormData) => void;
  // Generic suggestion data - can be from any source (Gmail, Office365, LinkedIn, etc.)
  suggestionData?: {
    source: string; // 'gmail', 'office365', 'linkedin', etc.
    data: any; // The original suggestion object
    confidence?: number;
    metadata?: Record<string, any>;
  };
}

export interface DeduplicationServiceConfig {
  enabled: boolean;
  threshold: number;
  prompt: string;
  checkFields: string[];
}