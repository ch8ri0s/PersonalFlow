// Re-export all types from the individual services
export type { Company, CompanyEmployment, BulkEnrichmentProgress } from './CompanyService';
export type { 
  DuplicateCompany, 
  CompanyMergePreview, 
  MergeOptions 
} from './CompanyIntelligenceService';
export type { 
  EnhancementResult, 
  IndustryClassification, 
  ManualVerification 
} from './CompanyEnhancementService';
export type { 
  EmailSignatureData, 
  ExtractionResult 
} from './CompanyExtractionService';
export type { 
  ValidationResult, 
  DataQualityReport 
} from './CompanyValidationService';
export type { 
  IndustryDistribution, 
  PortfolioAnalysis, 
  CompanyInsights, 
  IndustryTrends 
} from './CompanyAnalyticsService';

// Common types used across company services
export interface CompanyContext {
  source: 'email_domain' | 'signature' | 'manual' | 'ai_enrichment' | 'linkedin';
  confidence: number;
  metadata?: Record<string, any>;
  extractedAt: string;
}

export interface CompanyRelationship {
  id: string;
  primaryCompanyId: string;
  relatedCompanyId: string;
  relationshipType: 'subsidiary' | 'parent' | 'partner' | 'competitor' | 'supplier' | 'customer';
  confidence: number;
  source: string;
  createdAt: string;
}

export interface CompanyActivity {
  id: string;
  companyId: string;
  activityType: 'created' | 'updated' | 'merged' | 'enriched' | 'classified' | 'verified';
  description: string;
  metadata?: Record<string, any>;
  performedBy?: string; // User ID if manual action
  timestamp: string;
}

export interface CompanySearchFilters {
  industry?: string[];
  sector?: string[];
  size?: string[];
  location?: string;
  confidenceMin?: number;
  confidenceMax?: number;
  hasEmployees?: boolean;
  missingFields?: string[];
  createdAfter?: string;
  createdBefore?: string;
}