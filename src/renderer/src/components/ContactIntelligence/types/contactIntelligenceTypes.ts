// SPDX-License-Identifier: EUPL-1.2
/**
 * Type definitions for Contact Intelligence Panel components
 */

export interface DuplicateContact {
  id: string;
  name: string;
  email: string;
  company?: string;
  confidence: number;
  conflictFields: string[];
  mergePreview: {
    primaryContact: any;
    duplicateContact: any;
    suggestedMerge: any;
  };
}

// Re-export shared ContactSuggestion interfaces
export type {
  ContactSuggestion,
  GmailContactSuggestion,
  SuggestionFilter,
} from '../../../../../types/shared/ContactSuggestion';

// Import for use within this file
import type { GmailContactSuggestion } from '../../../../../types/shared/ContactSuggestion';

export interface LinkedInProfileData {
  name?: string;
  headline?: string;
  company?: string;
  location?: string;
  profileUrl?: string;
  imageUrl?: string;
  summary?: string;
  experience?: Array<{
    title: string;
    company: string;
    duration?: string;
  }>;
  education?: Array<{
    school: string;
    degree?: string;
    field?: string;
  }>;
}

export interface WikipediaData {
  name?: string;
  summary?: string;
  occupation?: string;
  birthDate?: string;
  nationality?: string;
  knownFor?: string[];
  url?: string;
}

export interface PublicProfileData {
  linkedin?: LinkedInProfileData;
  wikipedia?: WikipediaData;
  confidence: number;
  sources: string[];
}

export interface ContactIntelligencePanelProps {
  selectedContactId?: string;
  onContactSelect?: (contactId: string) => void;
}

// Modal state types
export interface ModalState {
  isOpen: boolean;
  data?: any;
}

export interface ContactModalStates {
  standardContactModal: ModalState;
  enhancementResultModal: ModalState;
  gmailDetailModal: ModalState;
  duplicatePreviewModal: ModalState;
}

// Enhancement types
export interface EnhancementState {
  loading: boolean;
  error: string | null;
  debugInfo: any;
  profileData: PublicProfileData | null;
}

export interface ContactEnhancementData {
  contact: any;
  enhancement: EnhancementState;
}

// Analytics types
export interface AnalyticsEventData {
  contactId?: string;
  source?: string;
  action?: string;
  metadata?: Record<string, any>;
}

// Duplicate detection types
export interface DuplicateDetectionState {
  duplicates: DuplicateContact[];
  loading: boolean;
  error: string | null;
  /** PERF-02: the last scan was stopped by the user (distinct from "found nothing"). */
  cancelled: boolean;
  mergeInProgress: Set<string>;
}

// Gmail suggestions types
export interface GmailSuggestionsState {
  suggestions: GmailContactSuggestion[];
  loading: boolean;
  error: string | null;
  pagination: {
    currentPage: number;
    totalPages: number;
    itemsPerPage: number;
  };
  blacklist: Set<string>;
}

// UI component props
export interface BadgeProps {
  score?: number;
  frequency?: number;
  relationshipType?: string;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  size?: 'sm' | 'md' | 'lg';
}

export interface ContactAvatarProps {
  email: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export interface ActionButtonGroupProps {
  actions: Array<{
    label: string;
    onClick: () => void;
    variant?: 'primary' | 'secondary' | 'danger' | 'success';
    disabled?: boolean;
    loading?: boolean;
  }>;
  size?: 'sm' | 'md' | 'lg';
  orientation?: 'horizontal' | 'vertical';
}

// Hook return types
export interface UseContactEnhancementReturn {
  contact: any;
  enhancement: EnhancementState;
  enhance: (contactId: string) => Promise<void>;
  reset: () => void;
  getEnhancementSummary: () => any;
  getDebugLog: () => string;
  loadContact: (contactId: string) => Promise<any>;
}

export interface UseDuplicateDetectionReturn {
  duplicates: DuplicateContact[];
  loading: boolean;
  error: string | null;
  cancelled: boolean;
  mergeInProgress: Set<string>;
  scanForDuplicates: () => Promise<void>;
  cancelScan: () => Promise<void>;
  mergeDuplicate: (duplicateId: string) => Promise<void>;
  previewMerge: (duplicateId: string) => void;
  reset: () => void;
  getDuplicateById: (duplicateId: string) => DuplicateContact | undefined;
  isMergeInProgress: (duplicateId: string) => boolean;
  getStats: () => any;
  filterByConfidence: (minConfidence?: number) => DuplicateContact[];
}

export interface UseGmailSuggestionsReturn {
  suggestions: GmailContactSuggestion[];
  loading: boolean;
  error: string | null;
  pagination: {
    currentPage: number;
    totalPages: number;
    itemsPerPage: number;
  };
  blacklist: Set<string>;
  loadSuggestions: (page?: number) => Promise<void>;
  rejectSuggestion: (suggestionId: string, reason?: string) => Promise<void>;
  addToBlacklist: (suggestionId: string) => void;
  changePage: (page: number) => void;
  reset: () => void;
  getSuggestionById: (
    suggestionId: string
  ) => GmailContactSuggestion | undefined;
  isBlacklisted: (suggestionId: string) => boolean;
  filterSuggestions: (criteria: any) => GmailContactSuggestion[];
  stats: {
    total: number;
    averageRelevanceScore: number;
    averageFrequency: number;
    sourceBreakdown: { gmail: number; calendar: number };
    relationshipTypes: Record<string, number>;
  };
  refresh: () => void;
}

export interface UseContactModalStateReturn {
  modalStates: ContactModalStates;
  openModal: (modalName: keyof ContactModalStates, data?: any) => void;
  closeModal: (modalName: keyof ContactModalStates) => void;
  closeAllModals: () => void;
  isAnyModalOpen: () => boolean;
  isModalOpen: (modalName: keyof ContactModalStates) => boolean;
  getModalData: (modalName: keyof ContactModalStates) => any;
  openStandardContactModal: (contactData: any) => void;
  openEnhancementResultModal: (enhancementData: any) => void;
  openGmailDetailModal: (suggestionData: any) => void;
  openDuplicatePreviewModal: (duplicateData: any) => void;
  closeStandardContactModal: () => void;
  closeEnhancementResultModal: () => void;
  closeGmailDetailModal: () => void;
  closeDuplicatePreviewModal: () => void;
  updateModalData: (modalName: keyof ContactModalStates, newData: any) => void;
  getOpenModalCount: () => number;
  getOpenModalNames: () => (keyof ContactModalStates)[];
  toggleModal: (modalName: keyof ContactModalStates, data?: any) => void;
  resetAllModals: () => void;
}

export interface UseContactNameParsingReturn {
  parseContactName: (name: string) => {
    firstName: string;
    lastName: string;
  };
  parseFromEmail: (email: string) => {
    firstName: string;
    lastName: string;
    name: string;
  };
  parseFromGmailSuggestion: (suggestion: GmailContactSuggestion) => {
    firstName: string;
    lastName: string;
    name: string;
  };
  formatNameForDisplay: (firstName: string, lastName: string) => string;
  getInitials: (firstName: string, lastName: string) => string;
  isValidName: (name: string) => boolean;
  parseFromAnyFormat: (input: string) => {
    firstName: string;
    lastName: string;
    name: string;
  };
  getNameSuggestions: (email: string, existingName?: string) => string[];
  compareNames: (name1: string, name2: string) => number;
}

export interface UseContactIntelligenceAnalyticsReturn {
  trackEnhancement: (
    contactId: string,
    source: string,
    success: boolean,
    metadata?: any
  ) => void;
  trackDuplicateDetection: (
    action: string,
    contactId?: string,
    metadata?: any
  ) => void;
  trackGmailSuggestion: (
    action: string,
    suggestionId?: string,
    metadata?: any
  ) => void;
  trackModalOpen: (modalName: string, contactId?: string) => void;
  trackModalClose: (modalName: string, contactId?: string) => void;
  trackPanelInteraction: (interaction: string, metadata?: any) => void;
  trackSearch: (
    searchType: string,
    query: string,
    resultsCount: number,
    metadata?: any
  ) => void;
  trackPerformance: (
    operation: string,
    duration: number,
    metadata?: any
  ) => void;
  trackFeatureUsage: (feature: string, action: string, metadata?: any) => void;
  trackError: (
    errorType: string,
    error: Error | string,
    metadata?: any
  ) => void;
  trackFeedback: (
    feedbackType: string,
    rating?: number,
    metadata?: any
  ) => void;
  trackDataQuality: (dataType: string, quality: number, metadata?: any) => void;
  trackExperiment: (
    experimentName: string,
    variant: string,
    action: string,
    metadata?: any
  ) => void;
  trackBatchOperation: (
    operation: string,
    itemCount: number,
    metadata?: any
  ) => void;
  createTimer: (operation: string) => { end: (metadata?: any) => number };
  trackSession: (sessionType: string, metadata?: any) => void;
}

// Utility function types
export type ConfidenceColorFunction = (confidence: number) => string;
export type FormatLastContactFunction = (date: Date | string) => string;
export type FormatRelevanceScoreFunction = (score: number) => string;
export type GetFrequencyBadgeFunction = (frequency: number) => {
  variant: string;
  text: string;
};
export type GetRelevanceBadgeFunction = (
  score?: number,
  relationshipType?: string
) => {
  variant: string;
  text: string;
  tooltip: string;
};

// Configuration types
export interface ContactIntelligenceConfig {
  enableLLMAnalysis: boolean;
  enableDuplicateDetection: boolean;
  enableGmailSuggestions: boolean;
  paginationSize: number;
  enhancementTimeout: number;
  debugMode: boolean;
}
