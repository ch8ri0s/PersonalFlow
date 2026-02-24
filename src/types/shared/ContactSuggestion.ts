// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared ContactSuggestion interface - Single source of truth
 * Consolidates all ContactSuggestion definitions across the codebase
 */

export interface ContactSuggestion {
  id: string;
  name: string;
  email: string;
  frequency: number;
  lastContact: Date;
  source: 'gmail' | 'calendar' | 'linkedin';

  additionalData?: {
    company?: string;
    title?: string;
    phone?: string;
    suggestedFirstName?: string;
    suggestedLastName?: string;
  };

  // Enhanced LLM-powered fields
  relevanceScore?: number;
  relationshipType?: string;
  suggestedAction?: string;

  analysisMetadata?: {
    confidence: number;
    reasoning?: string;
    suggestedFields?: Record<string, any>;
    // Extended fields for enhanced analysis
    businessRelevance?: number;
    engagementQuality?: number;
    keyIndicators?: string[];
  };
}

// Type alias for backward compatibility
export type GmailContactSuggestion = ContactSuggestion;

// Helper type for suggestion filtering
export interface SuggestionFilter {
  source?: ContactSuggestion['source'];
  minRelevanceScore?: number;
  hasCompany?: boolean;
  dateRange?: {
    start: Date;
    end: Date;
  };
}

// Helper type for suggestion creation
export interface CreateContactSuggestionInput {
  name: string;
  email: string;
  frequency: number;
  lastContact: Date;
  source: ContactSuggestion['source'];
  additionalData?: ContactSuggestion['additionalData'];
  relevanceScore?: number;
  relationshipType?: string;
  suggestedAction?: string;
}
