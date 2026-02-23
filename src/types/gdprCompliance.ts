// SPDX-License-Identifier: EUPL-1.2
/**
 * GDPR Compliance Types and Interfaces
 * European data protection compliance for contact management
 */

export interface GDPRConsent {
  // Consent tracking
  contactStorage: boolean; // Store contact information
  communicationTracking: boolean; // Track email/call interactions
  analyticsTracking: boolean; // Usage analytics
  marketingCommunication: boolean; // Marketing emails/calls
  dataProcessing: boolean; // Process data for CRM features
  aiEnhancement: boolean; // Use AI for contact enhancement

  // Metadata
  consentDate: Date;
  ipAddress?: string;
  userAgent?: string;
  consentVersion: string;

  // Legal basis
  legalBasis:
    | 'consent'
    | 'contract'
    | 'legal_obligation'
    | 'vital_interests'
    | 'public_task'
    | 'legitimate_interests';
  purpose: string[];
}

export interface DataProcessingRecord {
  contactId: string;
  processingType:
    | 'create'
    | 'update'
    | 'delete'
    | 'export'
    | 'ai_enhancement'
    | 'sync';
  legalBasis: string;
  purpose: string;
  dataCategories: string[];
  timestamp: Date;
  userId: string;
  retentionPeriod?: number; // days
}

export interface GDPRContactData {
  // Enhanced contact with GDPR tracking
  id: string;
  personalData: {
    firstName: string;
    lastName: string;
    emails: string[];
    phones: string[];
    company?: string;
    notes?: string;
  };

  // GDPR compliance
  consent: GDPRConsent;
  processingRecords: DataProcessingRecord[];
  dataSource: 'manual' | 'gmail' | 'linkedin' | 'import' | 'api';

  // Data subject rights
  rightToBeForgettenRequested?: Date;
  dataPortabilityRequested?: Date;
  rectificationRequests: Array<{
    field: string;
    oldValue: string;
    newValue: string;
    requestDate: Date;
    processedDate?: Date;
  }>;

  // Retention
  createdAt: Date;
  lastProcessed: Date;
  retentionPeriod: number; // days
  scheduledDeletion?: Date;
}

export interface GDPRModalConfig {
  showConsentOptions: boolean;
  requireExplicitConsent: boolean;
  defaultConsents: Partial<GDPRConsent>;
  consentVersion: string;
  privacyPolicyUrl: string;
  dataProcessingNoticeUrl: string;
  cookiePolicyUrl?: string;
}

export interface DataSubjectRights {
  // Article 15 - Right of access
  requestDataExport: (contactId: string) => Promise<GDPRContactData>;

  // Article 16 - Right to rectification
  requestDataCorrection: (
    contactId: string,
    field: string,
    newValue: string
  ) => Promise<void>;

  // Article 17 - Right to erasure
  requestDataDeletion: (contactId: string, reason: string) => Promise<void>;

  // Article 18 - Right to restriction
  restrictProcessing: (contactId: string, restriction: string) => Promise<void>;

  // Article 20 - Right to data portability
  exportPersonalData: (
    contactId: string,
    format: 'json' | 'csv' | 'xml'
  ) => Promise<Blob>;

  // Article 21 - Right to object
  objectToProcessing: (
    contactId: string,
    processingType: string
  ) => Promise<void>;
}

export interface GDPRReportingMetrics {
  totalContacts: number;
  consentedContacts: number;
  deletionRequests: number;
  dataExportRequests: number;
  processingRestrictions: number;
  consentWithdrawals: number;

  // Compliance metrics
  averageResponseTime: number; // days
  overdueRequests: number;
  complianceScore: number; // 0-100
}
