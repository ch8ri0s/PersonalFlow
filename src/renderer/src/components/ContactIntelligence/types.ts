// SPDX-License-Identifier: EUPL-1.2
// Shared types for ContactIntelligence components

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

export interface ContactIntelligenceState {
  // Duplicate detection state
  duplicates: DuplicateContact[];
  isLoadingDuplicates: boolean;
  isScanning: boolean;
  mergeInProgress: string | null;
  scannedContactsCount: number | null;

  // Gmail suggestions state
  gmailSuggestions: any[];
  isLoadingGmail: boolean;
  blacklistedGmailIds: Set<string>;
  recentlyRejectedGmail: any | null;
  gmailOffset: number;
  gmailHasMore: boolean;
  loadingMoreGmail: boolean;
  gmailSuccessMessage: string | null;
  selectedGmailSuggestion: any | null;

  // Contact enhancement state
  contact: any | null;
  profileData: PublicProfileData | null;
  loadingProfile: boolean;
  profileError: string | null;
  lastEnhanced: Date | null;
  debugInfo: string[];

  // Modal states
  mergeModalOpen: boolean;
  selectedMergeData: any | null;
  gmailModalOpen: boolean;
  contactModalOpen: boolean;

  // General state
  error: string | null;
  activeTab: string;
}
