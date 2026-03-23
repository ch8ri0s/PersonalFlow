// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Form Types
 *
 * Types specific to form components and form state management.
 * These types are not shared with the backend.
 */

import type { ContactFormData } from '../domain/contact';
import type { DuplicateCheckResult } from '../domain/merge';

// =============================================================================
// Form Validation Types
// =============================================================================

/**
 * Validation error for a single field
 */
export interface ValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

/**
 * Validation errors map (simple key-value)
 */
export interface ValidationErrors {
  [key: string]: string;
}

/**
 * Validation state for forms
 */
export interface ValidationState {
  errors: Record<string, ValidationError>;
  isValid: boolean;
  isValidating: boolean;
}

// =============================================================================
// Contact Form Types
// =============================================================================

/**
 * Props for ContactForm component
 */
export interface ContactFormProps {
  contact?: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
    [key: string]: unknown;
  };
  onSubmit: (contact: Record<string, unknown>) => void;
  onCancel?: () => void;
  loading?: boolean;
}

/**
 * Contact modal state
 */
export interface ContactModalState {
  mode: 'create' | 'edit' | 'quick-add';
  formData: ContactFormData & {
    displayName?: string;
    addresses?: Array<{ id?: string; value: string; isPrimary: boolean }>;
    meetingIds?: Array<{
      id?: string;
      platform: string;
      meetingId: string;
      isPrimary: boolean;
    }>;
    company?: string;
  };
  validation: ValidationState;
  duplicateCheck: DuplicateCheckResult | null;
  isDirty: boolean;
  isSubmitting: boolean;
  showAddAnother: boolean;
  isEnrichmentLoading: boolean;
}

/**
 * Enrichment data for contact modal
 */
export interface EnrichmentData {
  source: string;
  fields: Partial<ContactFormData>;
  confidence: number;
  metadata?: Record<string, unknown>;
  originalData?: unknown;
}

/**
 * Props for UnifiedContactModal component
 */
export interface UnifiedContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ContactFormData) => Promise<void>;
  mode?: 'create' | 'edit' | 'quick-add';
  initialData?: Partial<ContactFormData>;
  enrichmentData?: EnrichmentData;
  source?: string;
  loading?: boolean;
  onDraftSave?: (data: ContactFormData) => void;
  suggestionData?: {
    source: string;
    data: unknown;
    confidence?: number;
    metadata?: Record<string, unknown>;
  };
}

// =============================================================================
// Organization Form Types
// =============================================================================

import type { Organization } from '../domain/company';

/**
 * Props for OrganizationForm component
 */
export interface OrganizationFormProps {
  initialData?: Organization | null;
  onSubmit: (data: Organization) => void;
  onCancel: () => void;
  isLoading?: boolean;
}

// =============================================================================
// Settings Form Types
// =============================================================================

import type React from 'react';

/**
 * Props for Settings component
 */
export interface SettingsProps {
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: React.Dispatch<
    React.SetStateAction<'light' | 'dark' | 'system'>
  >;
}

/**
 * App settings type
 */
export interface AppSettings {
  language?: string;
  contactsPerPage?: number;
  syncEnabled?: boolean;
  syncFrequency?: number;
  syncLastRun?: number;
  aiEnabled?: boolean;
  aiModel?: 'local' | 'openai' | 'anthropic';
  openaiApiKey?: string;
  anthropicApiKey?: string;
  localAiEnabled?: boolean;
  preferredLocalModel?: string;
  remindersEnabled?: boolean;
  reminderAdvanceNotice?: number;
  colorScheme?: string;
  [key: string]: unknown;
}

/**
 * AI Model configuration
 */
export interface AIModel {
  id: string;
  name: string;
  size: 'small' | 'large';
  quantized?: boolean;
}

/**
 * User entity for settings
 */
export interface User {
  id: number;
  passphraseHash?: string;
  createdAt: number;
}
