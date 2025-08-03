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
  email?: string;
  phone?: string;
  company?: string;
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
  source: 'gmail' | 'linkedin' | 'domain' | 'manual';
  fields: Partial<UnifiedContactFormData>;
  confidence: number;
  metadata?: Record<string, any>;
}

export interface UnifiedContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: UnifiedContactFormData) => Promise<void>;
  mode?: 'create' | 'edit' | 'quick-add';
  initialData?: Partial<UnifiedContactFormData>;
  enrichmentData?: EnrichmentData;
  source?: 'navigation' | 'contact-list' | 'gmail' | 'linkedin';
  loading?: boolean;
  onDraftSave?: (data: UnifiedContactFormData) => void;
}

export interface DeduplicationServiceConfig {
  enabled: boolean;
  threshold: number;
  prompt: string;
  checkFields: string[];
}