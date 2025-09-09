# PersonalFlow CRM - System Architecture Design

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [System Architecture Overview](#system-architecture-overview)
3. [Service Architecture Design](#service-architecture-design)
4. [Data Architecture & Models](#data-architecture--models)
5. [Security & Privacy Architecture](#security--privacy-architecture)
6. [Integration Architecture](#integration-architecture)
7. [Performance & Scalability Design](#performance--scalability-design)
8. [AI & Intelligence Architecture](#ai--intelligence-architecture)
9. [Implementation Guidelines](#implementation-guidelines)
10. [Architecture Diagrams](#architecture-diagrams)

---

## Executive Summary

PersonalFlow CRM is architected as a privacy-first, relationship-centric personal CRM that scales from basic contact management to intelligent relationship analysis. The architecture leverages the existing sophisticated service-oriented foundation while introducing new capabilities for company intelligence, AI-powered features, and advanced network analysis.

**Core Architectural Principles:**
- **Privacy-First Design**: All data local by default, encryption at rest, minimal external data transmission
- **Relationship-Centric**: Focus on personal relationships, not sales pipelines
- **Intelligent Augmentation**: AI assists users but humans retain control
- **Seamless Integration**: Works with existing tools without compromising privacy
- **Scalable Foundation**: Supports growth from hundreds to 50,000+ contacts

**Technology Foundation:**
- **Desktop Platform**: Electron with React renderer and Node.js main process
- **Data Storage**: SQLite with AES-256 encryption and biometric authentication
- **Service Architecture**: Hierarchical services with dependency injection (DIContainer)
- **Communication**: Type-safe IPC with unified handler factory
- **AI Integration**: Local LLM support with optional external API fallback

---

## System Architecture Overview

### High-Level Architecture Layers

```yaml
PersonalFlow_Architecture:
  Presentation_Layer:
    - React_Frontend: "User interface with Material-UI components"
    - Desktop_Shell: "Electron main process and system integration"
    - Mobile_App: "Future Phase 3 - React Native or PWA"
  
  Business_Logic_Layer:
    - Core_Services: "Contact, Company, Employment, Reminder management"
    - Intelligence_Services: "AI, Knowledge Graph, Relationship Analysis"
    - Integration_Services: "Gmail, LinkedIn, third-party connectors"
    - Workflow_Services: "Background processing, job queues, automation"
  
  Data_Layer:
    - Primary_Database: "SQLite with encryption for transactional data"
    - Vector_Store: "Embedded vector database for semantic search"
    - Cache_Layer: "Redis-like in-memory caching for performance"
    - File_Storage: "Encrypted local file system for attachments"
  
  Integration_Layer:
    - API_Gateway: "Internal API routing and rate limiting"
    - External_APIs: "Gmail, LinkedIn, AI services with fallback"
    - Webhook_System: "Event-driven external integrations"
    - Export_System: "CSV, JSON, API export capabilities"
  
  Infrastructure_Layer:
    - Security_Layer: "Encryption, authentication, audit logging"
    - Monitoring_Layer: "Performance, analytics, error tracking"
    - Deployment_Layer: "Electron packaging, auto-updates"
    - Backup_System: "Local backup with optional cloud sync"
```

### Phase-Based Architecture Evolution

**Phase 1 (Foundation - Q1 2025):**
- Core contact and company management
- Basic Gmail integration (metadata-only)
- Local encryption and biometric authentication
- Simple reminders and CSV import/export

**Phase 2 (Intelligence - Q2 2025):**
- AI-powered duplicate detection and relationship analysis
- Knowledge graph construction and querying
- Advanced search with company context
- Analytics foundation and usage insights

**Phase 3 (Scale - Q3 2025):**
- Complex relationship mapping and network analysis
- Team collaboration with shared databases
- External API access and third-party integrations
- Mobile application with cross-platform sync

---

## Service Architecture Design

### Service Hierarchy and Dependencies

Building upon the existing PersonalFlow service architecture, the expanded service hierarchy includes:

#### Core Services (Phase 1)
```typescript
interface CoreServices {
  // Existing Foundation Services
  databaseService: DatabaseService;           // SQLite connection and query management
  settingsService: SettingsService;           // Application configuration
  userService: UserService;                   // User and organization management
  
  // Enhanced Contact Management
  contactService: ContactService;             // Core contact CRUD with AI enhancement
  companyService: CompanyService;             // Company profiles and intelligence
  employmentService: EmploymentService;       // Employment history and tracking
  reminderService: ReminderService;           // Scheduled notifications and follow-ups
  interactionService: InteractionService;     // Contact interaction tracking
  
  // Data Management
  importExportService: ImportExportService;   // CSV import/export with field mapping
  backupService: BackupService;               // Local backup and optional cloud sync
}
```

#### Intelligence Services (Phase 2)
```typescript
interface IntelligenceServices {
  // AI and ML Services
  aiService: AIService;                       // LLM integration (local + external)
  transformersService: TransformersService;   // Local ML model management
  vectorStoreService: VectorStoreService;     // Semantic search and embeddings
  
  // Knowledge and Analysis
  knowledgeGraphService: KnowledgeGraphService;     // Entity relationships and graph analysis
  relationshipIntelligenceService: RelationshipIntelligenceService; // Network analysis
  contactIntelligenceService: ContactIntelligenceService;           // AI-powered insights
  deduplicationService: DeduplicationService;       // Duplicate detection and merging
  
  // Search and Discovery
  searchService: SearchService;               // Advanced search with semantic capabilities
  clusteringService: ClusteringService;      // Contact grouping and organization
}
```

#### Integration Services (All Phases)
```typescript
interface IntegrationServices {
  // Gmail Integration (Enhanced)
  gmailService: GmailService;                 // Main Gmail service coordinator
  gmailAuthenticationService: GmailAuthenticationService; // OAuth2 and credentials
  gmailApiService: GmailApiService;           // Gmail API operations
  gmailSyncService: GmailSyncService;         // Contact synchronization
  gmailContactSuggestionService: GmailContactSuggestionService; // Contact suggestions
  
  // Future Integrations (Phase 3)
  linkedInService: LinkedInService;           // LinkedIn integration
  apiService: APIService;                     // External API access management
  webhookService: WebhookService;             // Webhook handling and events
  
  // Sync and Collaboration
  syncService: SyncService;                   // Data synchronization
  collaborationService: CollaborationService; // Team features (Phase 3)
}
```

#### Utility Services (All Phases)
```typescript
interface UtilityServices {
  // Security and Authentication
  biometricAuthenticationService: BiometricAuthenticationService; // Secure credential storage
  encryptionService: EncryptionService;       // Data encryption and key management
  auditService: AuditService;                 // Security audit logging
  
  // Monitoring and Analytics
  performanceMonitoringService: PerformanceMonitoringService; // Performance tracking
  analyticsService: AnalyticsService;         // Usage analytics (privacy-preserving)
  errorTrackingService: ErrorTrackingService; // Error monitoring and reporting
  
  // Background Processing
  jobQueueService: JobQueueService;           // Background task management
  notificationService: NotificationService;   // Desktop notifications and alerts
}
```

### Service Initialization Pattern

The enhanced service initialization follows a dependency-ordered approach:

```typescript
// Phase 1: Core Infrastructure Services
async function initializeCoreServices(): Promise<CoreServices> {
  const services = {} as CoreServices;
  
  // 1. Database and Configuration (Synchronous)
  services.databaseService = new DatabaseService();
  await services.databaseService.initialize();
  
  services.settingsService = new SettingsService(services.databaseService);
  await services.settingsService.initialize();
  
  // 2. Security Services
  services.encryptionService = new EncryptionService(services.settingsService);
  services.auditService = new AuditService(services.databaseService);
  
  // 3. User and Organization
  services.userService = new UserService(services.databaseService, services.auditService);
  
  return services;
}

// Phase 2: Business Logic Services
async function initializeBusinessServices(coreServices: CoreServices): Promise<BusinessServices> {
  const services = {} as BusinessServices;
  
  // Core business entities
  services.contactService = new ContactService(coreServices.databaseService, coreServices.auditService);
  services.companyService = new CompanyService(coreServices.databaseService);
  services.employmentService = new EmploymentService(coreServices.databaseService);
  services.reminderService = new ReminderService(coreServices.databaseService, notificationService);
  
  return services;
}

// Phase 3: Intelligence Services (Deferred)
async function initializeIntelligenceServices(
  coreServices: CoreServices, 
  businessServices: BusinessServices
): Promise<IntelligenceServices> {
  const services = {} as IntelligenceServices;
  
  // AI and ML services (heavy initialization)
  services.aiService = new AIService(coreServices.settingsService);
  services.transformersService = new TransformersService();
  
  // Vector store and semantic search
  services.vectorStoreService = new VectorStoreService(coreServices.databaseService);
  
  // Knowledge graph and relationship analysis
  services.knowledgeGraphService = new KnowledgeGraphService(
    coreServices.databaseService,
    services.vectorStoreService
  );
  
  return services;
}
```

### Service Dependency Management

The architecture uses DIContainer for automatic dependency resolution with enhanced capabilities:

```typescript
class EnhancedDIContainer extends DIContainer {
  // Service health monitoring
  private serviceHealth = new Map<string, ServiceHealthStatus>();
  
  // Graceful degradation support
  private fallbackServices = new Map<string, () => ServiceInterface>();
  
  // Service lifecycle hooks
  private lifecycleHooks = {
    beforeInit: new Map<string, () => Promise<void>>(),
    afterInit: new Map<string, () => Promise<void>>(),
    onError: new Map<string, (error: Error) => Promise<void>>()
  };
  
  async initializeWithHealthCheck<T>(
    serviceName: string,
    factory: () => Promise<T>
  ): Promise<T | null> {
    try {
      const service = await factory();
      this.serviceHealth.set(serviceName, ServiceHealthStatus.HEALTHY);
      return service;
    } catch (error) {
      logger.error(`Service ${serviceName} failed to initialize`, { error });
      this.serviceHealth.set(serviceName, ServiceHealthStatus.FAILED);
      
      // Try fallback if available
      const fallback = this.fallbackServices.get(serviceName);
      if (fallback) {
        return fallback() as T;
      }
      
      return null;
    }
  }
}
```

---

## Data Architecture & Models

### Database Schema Design

The database schema is designed to support all three phases while maintaining performance for 50,000+ contacts:

#### Core Entity Models

**Contacts Table:**
```sql
CREATE TABLE contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  linkedin_url TEXT,
  notes TEXT,
  avatar_url TEXT,
  
  -- Company Relationship
  current_company_id INTEGER REFERENCES companies(id),
  current_title TEXT,
  
  -- Metadata
  source TEXT DEFAULT 'manual', -- 'manual', 'gmail', 'linkedin', 'import'
  tags TEXT, -- JSON array of tags
  custom_fields TEXT, -- JSON object for extensible fields
  
  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_contacted_at DATETIME,
  
  -- Privacy and Security
  encrypted_notes BLOB, -- AES-256 encrypted sensitive notes
  gdpr_consent BOOLEAN DEFAULT FALSE,
  data_retention_date DATETIME,
  
  -- Indexing for Performance
  UNIQUE(email) WHERE email IS NOT NULL,
  INDEX idx_contacts_company (current_company_id),
  INDEX idx_contacts_source (source),
  INDEX idx_contacts_updated (updated_at),
  INDEX idx_contacts_last_contacted (last_contacted_at)
);
```

**Companies Table:**
```sql
CREATE TABLE companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  domain TEXT UNIQUE,
  website TEXT,
  linkedin_url TEXT,
  description TEXT,
  
  -- Company Intelligence
  industry TEXT,
  size_category TEXT, -- 'startup', 'small', 'medium', 'large', 'enterprise'
  employee_count_estimate INTEGER,
  founded_year INTEGER,
  headquarters_location TEXT,
  
  -- Intelligence Metadata
  logo_url TEXT,
  knowledge_graph_data TEXT, -- JSON object with graph relationships
  intelligence_score REAL DEFAULT 0.0, -- Confidence in company data
  last_enriched_at DATETIME,
  
  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  -- Indexing
  INDEX idx_companies_domain (domain),
  INDEX idx_companies_industry (industry),
  INDEX idx_companies_size (size_category),
  FULLTEXT INDEX idx_companies_search (name, description)
);
```

**Employment History Table:**
```sql
CREATE TABLE employment_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  
  -- Position Details
  title TEXT NOT NULL,
  start_date DATE,
  end_date DATE, -- NULL for current position
  is_current BOOLEAN DEFAULT FALSE,
  
  -- Additional Context
  department TEXT,
  employment_type TEXT, -- 'full-time', 'part-time', 'contract', 'intern'
  source TEXT DEFAULT 'manual', -- 'manual', 'linkedin', 'gmail'
  confidence_score REAL DEFAULT 1.0, -- AI-derived confidence
  
  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  -- Indexing
  INDEX idx_employment_contact (contact_id),
  INDEX idx_employment_company (company_id),
  INDEX idx_employment_current (is_current),
  INDEX idx_employment_dates (start_date, end_date)
);
```

**Interactions Table:**
```sql
CREATE TABLE interactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  
  -- Interaction Details
  type TEXT NOT NULL, -- 'email', 'call', 'meeting', 'linkedin_message', 'note'
  direction TEXT, -- 'inbound', 'outbound', 'mutual'
  subject TEXT,
  content TEXT,
  
  -- Metadata
  external_id TEXT, -- Gmail message ID, LinkedIn conversation ID, etc.
  source TEXT NOT NULL, -- 'gmail', 'manual', 'linkedin'
  metadata TEXT, -- JSON object with source-specific data
  
  -- Timestamps
  interaction_date DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  -- Privacy
  encrypted_content BLOB, -- Encrypted sensitive content
  
  -- Indexing
  INDEX idx_interactions_contact (contact_id),
  INDEX idx_interactions_type (type),
  INDEX idx_interactions_date (interaction_date),
  INDEX idx_interactions_source (source),
  INDEX idx_interactions_external (external_id)
);
```

**Reminders Table:**
```sql
CREATE TABLE reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  
  -- Reminder Details
  title TEXT NOT NULL,
  description TEXT,
  remind_at DATETIME NOT NULL,
  is_completed BOOLEAN DEFAULT FALSE,
  
  -- Recurrence
  recurrence_rule TEXT, -- RRULE format for recurring reminders
  parent_reminder_id INTEGER REFERENCES reminders(id),
  
  -- Metadata
  priority TEXT DEFAULT 'medium', -- 'low', 'medium', 'high', 'urgent'
  tags TEXT, -- JSON array
  created_by TEXT DEFAULT 'user', -- 'user', 'ai_suggestion', 'automation'
  
  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  snoozed_until DATETIME,
  
  -- Indexing
  INDEX idx_reminders_contact (contact_id),
  INDEX idx_reminders_date (remind_at),
  INDEX idx_reminders_completed (is_completed),
  INDEX idx_reminders_priority (priority)
);
```

#### Intelligence and Analytics Models

**Knowledge Graph Relationships:**
```sql
CREATE TABLE knowledge_graph_relationships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  
  -- Relationship Definition
  source_type TEXT NOT NULL, -- 'contact', 'company', 'interaction'
  source_id INTEGER NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  relationship_type TEXT NOT NULL, -- 'works_at', 'knows', 'reported_to', 'collaborated_with'
  
  -- Relationship Strength and Confidence
  strength REAL DEFAULT 0.5, -- 0.0 to 1.0 relationship strength
  confidence REAL DEFAULT 0.5, -- AI confidence in relationship
  evidence TEXT, -- JSON array of evidence supporting relationship
  
  -- Temporal Information
  relationship_start DATE,
  relationship_end DATE,
  is_active BOOLEAN DEFAULT TRUE,
  
  -- Metadata
  discovered_by TEXT, -- 'user', 'gmail_sync', 'linkedin_sync', 'ai_inference'
  last_validated_at DATETIME,
  
  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  -- Constraints and Indexing
  UNIQUE(source_type, source_id, target_type, target_id, relationship_type),
  INDEX idx_kg_source (source_type, source_id),
  INDEX idx_kg_target (target_type, target_id),
  INDEX idx_kg_type (relationship_type),
  INDEX idx_kg_strength (strength),
  INDEX idx_kg_active (is_active)
);
```

**Vector Embeddings (Phase 2):**
```sql
CREATE TABLE contact_embeddings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  
  -- Embedding Data
  embedding_model TEXT NOT NULL, -- 'sentence-transformers/all-MiniLM-L6-v2', etc.
  embedding_vector BLOB NOT NULL, -- Serialized vector data
  embedding_dimension INTEGER NOT NULL,
  
  -- Source Information
  embedding_source TEXT NOT NULL, -- 'profile_text', 'interaction_summary', 'combined'
  source_text_hash TEXT, -- Hash of source text to detect changes
  
  -- Metadata
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  -- Indexing
  INDEX idx_embeddings_contact (contact_id),
  INDEX idx_embeddings_model (embedding_model),
  UNIQUE(contact_id, embedding_model, embedding_source)
);
```

**Analytics and Usage Tracking:**
```sql
CREATE TABLE analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  
  -- Event Details
  event_type TEXT NOT NULL, -- 'contact_created', 'search_performed', 'reminder_completed'
  event_category TEXT, -- 'contact_management', 'search', 'reminders', 'integrations'
  
  -- Context
  entity_type TEXT, -- 'contact', 'company', 'reminder'
  entity_id INTEGER,
  user_id TEXT,
  session_id TEXT,
  
  -- Event Data
  properties TEXT, -- JSON object with event-specific data
  
  -- Privacy-Preserving Analytics
  is_anonymized BOOLEAN DEFAULT TRUE,
  retention_until DATE, -- Automatic deletion date
  
  -- Timestamps
  event_timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  -- Indexing
  INDEX idx_analytics_type (event_type),
  INDEX idx_analytics_category (event_category),
  INDEX idx_analytics_timestamp (event_timestamp),
  INDEX idx_analytics_retention (retention_until)
);
```

### Database Performance Optimization

**Indexing Strategy:**
- **Primary Indexes**: All foreign keys and frequently queried columns
- **Composite Indexes**: Multi-column indexes for complex queries
- **Partial Indexes**: Conditional indexes for filtered queries
- **Full-Text Search**: FTS5 virtual tables for text search

**Query Optimization:**
- **Prepared Statements**: All queries use prepared statements
- **Connection Pooling**: SQLite connection pool management
- **Query Planning**: ANALYZE command for optimal query plans
- **Batch Operations**: Bulk inserts and updates in transactions

**Storage Optimization:**
- **Data Compression**: BLOB compression for large text fields
- **Archival Strategy**: Automatic data archiving for old interactions
- **Vacuum Operations**: Periodic database compaction
- **WAL Mode**: Write-Ahead Logging for concurrent access

---

## Security & Privacy Architecture

### Privacy-First Design Principles

**Data Minimization:**
- Only collect data necessary for functionality
- Automatic data retention policies with user control
- Granular consent management for each data type
- Option to purge all data on demand

**Local-First Architecture:**
- All data stored locally by default
- Optional cloud sync with explicit user consent
- No telemetry or analytics without user permission
- Metadata-only external API integration

### Encryption Architecture

**Multi-Layer Encryption Strategy:**

```typescript
interface EncryptionLayers {
  // Layer 1: Database Encryption
  databaseEncryption: {
    algorithm: 'AES-256-GCM';
    keyDerivation: 'PBKDF2';
    saltLength: 32;
    iterations: 100000;
  };
  
  // Layer 2: Field-Level Encryption
  fieldEncryption: {
    sensitiveFields: ['notes', 'personal_details', 'interaction_content'];
    algorithm: 'AES-256-GCM';
    keyRotation: 'quarterly';
  };
  
  // Layer 3: External Communication
  apiEncryption: {
    transport: 'TLS 1.3';
    certificatePinning: true;
    endToEndEncryption: true; // For sensitive API calls
  };
}
```

**Key Management:**
```typescript
class EncryptionService extends BaseService {
  private masterKey: CryptoKey;
  private derivedKeys: Map<string, CryptoKey> = new Map();
  
  async initializeMasterKey(): Promise<void> {
    // 1. Try to load from system keychain
    const storedKey = await this.biometricAuth.getStoredKey('master_key');
    
    if (storedKey) {
      this.masterKey = await this.importKey(storedKey);
    } else {
      // 2. Generate new master key
      this.masterKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false, // Not extractable
        ['encrypt', 'decrypt']
      );
      
      // 3. Store in system keychain with biometric protection
      await this.biometricAuth.storeKey('master_key', this.masterKey);
    }
  }
  
  async deriveFieldKey(fieldName: string, recordId: string): Promise<CryptoKey> {
    const keyMaterial = `${fieldName}:${recordId}`;
    const salt = await crypto.subtle.digest('SHA-256', encoder.encode(keyMaterial));
    
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      this.masterKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
}
```

### Authentication Architecture

**Biometric Authentication Integration:**
```typescript
interface BiometricAuthConfig {
  // Primary Authentication
  primaryMethod: 'fingerprint' | 'face' | 'voice' | 'system_password';
  
  // Fallback Methods
  fallbackMethods: Array<'system_password' | 'master_password' | 'recovery_key'>;
  
  // Session Management
  sessionTimeout: number; // minutes
  requireReauthentication: boolean;
  
  // Security Policies
  maxFailedAttempts: 3;
  lockoutDuration: number; // minutes
  
  // Audit Configuration
  auditAllAccess: boolean;
  logBiometricAttempts: boolean;
}

class BiometricAuthenticationService extends BaseService {
  async authenticateUser(): Promise<AuthResult> {
    try {
      // 1. Primary biometric authentication
      const biometricResult = await this.performBiometricAuth();
      if (biometricResult.success) {
        await this.auditService.logAuthEvent('biometric_success');
        return this.createAuthSession(biometricResult);
      }
      
      // 2. Fallback to system authentication
      const systemResult = await this.performSystemAuth();
      if (systemResult.success) {
        await this.auditService.logAuthEvent('system_success');
        return this.createAuthSession(systemResult);
      }
      
      // 3. Authentication failed
      await this.auditService.logAuthEvent('auth_failed');
      return AuthResult.failure('Authentication failed');
      
    } catch (error) {
      await this.auditService.logAuthEvent('auth_error', { error });
      throw error;
    }
  }
}
```

### Audit and Compliance

**Comprehensive Audit Logging:**
```typescript
interface AuditEvent {
  id: string;
  timestamp: Date;
  userId: string;
  sessionId: string;
  eventType: AuditEventType;
  entityType?: string;
  entityId?: string;
  action: string;
  success: boolean;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
  
  // GDPR/CCPA Compliance
  dataProcessingBasis: 'consent' | 'legitimate_interest' | 'contract' | 'legal_obligation';
  retentionUntil: Date;
  anonymizeAfter?: Date;
}

enum AuditEventType {
  AUTHENTICATION = 'authentication',
  DATA_ACCESS = 'data_access',
  DATA_MODIFICATION = 'data_modification',
  DATA_EXPORT = 'data_export',
  INTEGRATION_ACCESS = 'integration_access',
  SYSTEM_CONFIGURATION = 'system_configuration'
}

class AuditService extends BaseService {
  async logEvent(event: Omit<AuditEvent, 'id' | 'timestamp'>): Promise<void> {
    const auditEvent: AuditEvent = {
      ...event,
      id: crypto.randomUUID(),
      timestamp: new Date()
    };
    
    // Store encrypted audit log
    await this.db.insert('audit_logs', {
      ...auditEvent,
      encrypted_metadata: await this.encryptMetadata(auditEvent.metadata)
    });
    
    // Real-time security monitoring
    if (this.isSecurityEvent(event)) {
      await this.securityMonitor.processEvent(auditEvent);
    }
  }
  
  // GDPR Right to Access
  async generateUserDataReport(userId: string): Promise<GDPRDataReport> {
    const userEvents = await this.db.query(
      'SELECT * FROM audit_logs WHERE user_id = ? AND retention_until > ?',
      [userId, new Date()]
    );
    
    return {
      userId,
      generatedAt: new Date(),
      events: userEvents,
      dataProcessingActivities: await this.getProcessingActivities(userId),
      retentionSchedule: await this.getRetentionSchedule(userId)
    };
  }
  
  // GDPR Right to Erasure
  async deleteUserData(userId: string, reason: string): Promise<DataDeletionReport> {
    const deletionId = crypto.randomUUID();
    
    // 1. Log deletion request
    await this.logEvent({
      userId,
      sessionId: 'system',
      eventType: AuditEventType.DATA_MODIFICATION,
      action: 'gdpr_deletion_request',
      success: true,
      dataProcessingBasis: 'legal_obligation',
      retentionUntil: new Date(Date.now() + 7 * 365 * 24 * 60 * 60 * 1000), // 7 years
      metadata: { deletionId, reason }
    });
    
    // 2. Perform cascading deletion
    const deletedRecords = await this.performCascadingDeletion(userId);
    
    // 3. Generate deletion certificate
    return {
      deletionId,
      userId,
      deletedAt: new Date(),
      reason,
      recordsDeleted: deletedRecords,
      verificationHash: await this.generateDeletionHash(deletedRecords)
    };
  }
}
```

---

## Integration Architecture

### Gmail Integration Design

**Metadata-Only Architecture:**
The Gmail integration follows a privacy-first approach by accessing only metadata, not email content:

```typescript
interface GmailIntegrationArchitecture {
  authenticationLayer: {
    service: 'GmailAuthenticationService';
    protocol: 'OAuth2';
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',  // Read-only access
      'https://www.googleapis.com/auth/userinfo.email'  // User identification
    ];
    credentialStorage: 'biometric_protected_keychain';
    tokenRefresh: 'automatic_with_fallback';
  };
  
  dataAccessLayer: {
    service: 'GmailApiService';
    accessPattern: 'metadata_only';
    allowedFields: [
      'messageId', 'threadId', 'from', 'to', 'cc', 'bcc',
      'subject', 'date', 'labels', 'snippet'
    ];
    prohibitedFields: [
      'body', 'attachments', 'payload.body'
    ];
  };
  
  contactDiscoveryLayer: {
    service: 'GmailContactSuggestionService';
    algorithm: 'frequency_based_ranking';
    privacyMode: 'local_processing_only';
    suggestionSources: [
      'email_participants', 'frequent_correspondents'
    ];
  };
}
```

**Gmail Service Implementation:**
```typescript
class GmailIntegrationService extends BaseService {
  private authService: GmailAuthenticationService;
  private apiService: GmailApiService;
  private syncService: GmailSyncService;
  private suggestionService: GmailContactSuggestionService;
  
  async initializeIntegration(): Promise<ServiceResult<void>> {
    try {
      // 1. Initialize authentication
      const authResult = await this.authService.initialize();
      if (!authResult.success) {
        return ServiceResultBuilder.error('Failed to initialize Gmail authentication');
      }
      
      // 2. Verify permissions and scope
      const permissions = await this.verifyPermissions();
      if (!permissions.hasRequiredScopes) {
        return ServiceResultBuilder.error('Insufficient Gmail permissions');
      }
      
      // 3. Initialize API service with rate limiting
      await this.apiService.initialize({
        rateLimiting: {
          requestsPerSecond: 10,
          burstLimit: 50,
          backoffStrategy: 'exponential'
        },
        retryPolicy: {
          maxRetries: 3,
          baseDelay: 1000,
          maxDelay: 30000
        }
      });
      
      // 4. Start background sync (non-blocking)
      setTimeout(() => {
        this.startBackgroundSync().catch(error => {
          logger.warn('Gmail background sync failed', { error });
        });
      }, 5000);
      
      return ServiceResultBuilder.success();
      
    } catch (error) {
      return ServiceResultBuilder.error('Gmail integration initialization failed', error);
    }
  }
  
  async discoverContacts(options: ContactDiscoveryOptions = {}): Promise<ServiceResult<ContactSuggestion[]>> {
    try {
      // 1. Fetch message metadata (no content)
      const messages = await this.apiService.getMessageList({
        maxResults: options.messageLimit || 1000,
        fields: 'messages(id,threadId,labelIds,snippet,payload/headers)'
      });
      
      // 2. Extract contact information from metadata
      const contactCandidates = this.extractContactsFromMetadata(messages);
      
      // 3. Deduplicate and rank by frequency
      const rankedContacts = this.rankContactsByFrequency(contactCandidates);
      
      // 4. Filter against existing contacts
      const newSuggestions = await this.filterExistingContacts(rankedContacts);
      
      // 5. Enrich with company information
      const enrichedSuggestions = await this.enrichWithCompanyData(newSuggestions);
      
      return ServiceResultBuilder.success(enrichedSuggestions);
      
    } catch (error) {
      return ServiceResultBuilder.error('Contact discovery failed', error);
    }
  }
  
  private extractContactsFromMetadata(messages: GmailMessage[]): ContactCandidate[] {
    const contactMap = new Map<string, ContactCandidate>();
    
    for (const message of messages) {
      const headers = message.payload?.headers || [];
      
      // Extract participants (from, to, cc, bcc)
      const participants = this.extractParticipants(headers);
      
      for (const participant of participants) {
        if (this.isValidEmailAddress(participant.email)) {
          const existing = contactMap.get(participant.email);
          if (existing) {
            existing.interactionCount++;
            existing.lastInteraction = Math.max(existing.lastInteraction, message.internalDate);
          } else {
            contactMap.set(participant.email, {
              email: participant.email,
              name: participant.name,
              interactionCount: 1,
              lastInteraction: message.internalDate,
              source: 'gmail_metadata'
            });
          }
        }
      }
    }
    
    return Array.from(contactMap.values());
  }
}
```

### External API Management

**API Gateway Pattern:**
```typescript
class APIGatewayService extends BaseService {
  private rateLimiters = new Map<string, RateLimiter>();
  private circuitBreakers = new Map<string, CircuitBreaker>();
  
  async makeAPICall<T>(
    service: string,
    endpoint: string,
    options: APICallOptions
  ): Promise<ServiceResult<T>> {
    
    // 1. Rate limiting
    const rateLimiter = this.getRateLimiter(service);
    if (!await rateLimiter.checkLimit()) {
      return ServiceResultBuilder.error('Rate limit exceeded');
    }
    
    // 2. Circuit breaker
    const circuitBreaker = this.getCircuitBreaker(service);
    if (circuitBreaker.isOpen()) {
      return ServiceResultBuilder.error('Service temporarily unavailable');
    }
    
    try {
      // 3. Make API call with timeout
      const response = await Promise.race([
        this.executeAPICall(service, endpoint, options),
        this.createTimeoutPromise(options.timeout || 30000)
      ]);
      
      // 4. Process successful response
      circuitBreaker.recordSuccess();
      await this.auditService.logAPICall(service, endpoint, true);
      
      return ServiceResultBuilder.success(response);
      
    } catch (error) {
      // 5. Handle failures
      circuitBreaker.recordFailure();
      await this.auditService.logAPICall(service, endpoint, false, error);
      
      if (error.name === 'TimeoutError') {
        return ServiceResultBuilder.error('API call timeout');
      }
      
      return ServiceResultBuilder.error('API call failed', error);
    }
  }
  
  private getRateLimiter(service: string): RateLimiter {
    if (!this.rateLimiters.has(service)) {
      const config = this.getRateLimitConfig(service);
      this.rateLimiters.set(service, new RateLimiter(config));
    }
    return this.rateLimiters.get(service)!;
  }
  
  private getCircuitBreaker(service: string): CircuitBreaker {
    if (!this.circuitBreakers.has(service)) {
      const config = this.getCircuitBreakerConfig(service);
      this.circuitBreakers.set(service, new CircuitBreaker(config));
    }
    return this.circuitBreakers.get(service)!;
  }
}
```

### Webhook System (Phase 3)

**Event-Driven Integration Architecture:**
```typescript
interface WebhookSystemArchitecture {
  inboundWebhooks: {
    // Receive events from external systems
    endpoints: Array<{
      path: string;
      method: 'POST';
      authentication: 'signature_validation' | 'api_key' | 'oauth2';
      rateLimiting: RateLimitConfig;
      validation: 'json_schema';
      processing: 'async_queue';
    }>;
  };
  
  outboundWebhooks: {
    // Send events to external systems
    events: Array<{
      eventType: string;
      destination: string;
      authentication: WebhookAuthConfig;
      retryPolicy: RetryPolicy;
      transformation: 'json_template';
    }>;
  };
  
  eventProcessing: {
    queue: 'in_memory_queue' | 'redis_queue';
    workers: number;
    batchSize: number;
    errorHandling: 'dead_letter_queue';
  };
}

class WebhookService extends BaseService {
  private eventQueue: EventQueue;
  private webhookRegistry: WebhookRegistry;
  
  // Inbound webhook processing
  async processInboundWebhook(
    source: string,
    payload: unknown,
    headers: Record<string, string>
  ): Promise<ServiceResult<void>> {
    
    try {
      // 1. Validate webhook signature
      const isValidSignature = await this.validateSignature(source, payload, headers);
      if (!isValidSignature) {
        return ServiceResultBuilder.error('Invalid webhook signature');
      }
      
      // 2. Parse and validate payload
      const parsedEvent = await this.parseWebhookPayload(source, payload);
      
      // 3. Add to processing queue
      await this.eventQueue.add({
        id: crypto.randomUUID(),
        source,
        eventType: parsedEvent.type,
        payload: parsedEvent.data,
        receivedAt: new Date(),
        processingAttempts: 0
      });
      
      return ServiceResultBuilder.success();
      
    } catch (error) {
      await this.auditService.logEvent({
        userId: 'system',
        sessionId: 'webhook',
        eventType: AuditEventType.INTEGRATION_ACCESS,
        action: 'webhook_processing_failed',
        success: false,
        metadata: { source, error: error.message }
      });
      
      return ServiceResultBuilder.error('Webhook processing failed', error);
    }
  }
  
  // Outbound webhook delivery
  async deliverWebhook(
    destination: string,
    eventType: string,
    payload: unknown
  ): Promise<ServiceResult<void>> {
    
    const webhook = this.webhookRegistry.get(destination);
    if (!webhook) {
      return ServiceResultBuilder.error('Webhook destination not found');
    }
    
    try {
      // 1. Transform payload
      const transformedPayload = await this.transformPayload(payload, webhook.transformation);
      
      // 2. Sign payload
      const signature = await this.signPayload(transformedPayload, webhook.secret);
      
      // 3. Deliver with retry logic
      const response = await this.deliverWithRetry(
        webhook.url,
        transformedPayload,
        signature,
        webhook.retryPolicy
      );
      
      // 4. Log successful delivery
      await this.auditService.logEvent({
        userId: 'system',
        sessionId: 'webhook',
        eventType: AuditEventType.INTEGRATION_ACCESS,
        action: 'webhook_delivered',
        success: true,
        metadata: { destination, eventType, responseStatus: response.status }
      });
      
      return ServiceResultBuilder.success();
      
    } catch (error) {
      // Handle delivery failure
      await this.handleDeliveryFailure(destination, eventType, payload, error);
      return ServiceResultBuilder.error('Webhook delivery failed', error);
    }
  }
}
```

---

## Performance & Scalability Design

### Performance Architecture for 50,000+ Contacts

**Database Performance Strategy:**

```typescript
interface DatabasePerformanceConfig {
  connectionPool: {
    maxConnections: 10;
    idleTimeout: 30000;
    connectionValidation: true;
  };
  
  queryOptimization: {
    preparedStatements: true;
    queryPlanning: 'ANALYZE_ON_STARTUP';
    indexStrategy: 'COMPREHENSIVE';
    partitioning: 'DATE_BASED';
  };
  
  caching: {
    queryCache: {
      enabled: true;
      maxSize: '100MB';
      ttl: 300; // 5 minutes
    };
    resultCache: {
      enabled: true;
      maxSize: '50MB';
      strategy: 'LRU';
    };
  };
  
  storage: {
    walMode: true;
    synchronous: 'NORMAL';
    cacheSize: '64MB';
    mmapSize: '256MB';
    tempStore: 'MEMORY';
  };
}

class DatabasePerformanceService extends BaseService {
  private queryCache = new Map<string, CachedQuery>();
  private connectionPool: ConnectionPool;
  
  async optimizeForLargeDataset(): Promise<void> {
    // 1. Configure SQLite for performance
    await this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA cache_size = -65536;  -- 64MB cache
      PRAGMA temp_store = MEMORY;
      PRAGMA mmap_size = 268435456; -- 256MB mmap
      PRAGMA optimize;
    `);
    
    // 2. Create performance indexes
    await this.createPerformanceIndexes();
    
    // 3. Update query statistics
    await this.db.exec('ANALYZE');
    
    // 4. Start background maintenance
    this.startBackgroundMaintenance();
  }
  
  private async createPerformanceIndexes(): Promise<void> {
    const performanceIndexes = [
      // Compound indexes for common queries
      'CREATE INDEX IF NOT EXISTS idx_contacts_company_updated ON contacts(current_company_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_contacts_name_email ON contacts(last_name, first_name, email)',
      'CREATE INDEX IF NOT EXISTS idx_interactions_contact_date ON interactions(contact_id, interaction_date DESC)',
      
      // Partial indexes for filtered queries
      'CREATE INDEX IF NOT EXISTS idx_contacts_recent ON contacts(updated_at) WHERE updated_at > date("now", "-30 days")',
      'CREATE INDEX IF NOT EXISTS idx_contacts_with_company ON contacts(current_company_id) WHERE current_company_id IS NOT NULL',
      
      // Full-text search indexes
      'CREATE VIRTUAL TABLE IF NOT EXISTS contacts_fts USING fts5(first_name, last_name, email, notes, content="contacts")',
      'CREATE VIRTUAL TABLE IF NOT EXISTS companies_fts USING fts5(name, description, content="companies")'
    ];
    
    for (const indexSQL of performanceIndexes) {
      await this.db.exec(indexSQL);
    }
  }
  
  async executeOptimizedQuery<T>(
    query: string,
    params: any[] = [],
    cacheKey?: string
  ): Promise<T[]> {
    
    // 1. Check query cache
    if (cacheKey && this.queryCache.has(cacheKey)) {
      const cached = this.queryCache.get(cacheKey)!;
      if (!cached.isExpired()) {
        return cached.results as T[];
      }
    }
    
    // 2. Optimize query execution
    const startTime = Date.now();
    const results = await this.db.all(query, params) as T[];
    const executionTime = Date.now() - startTime;
    
    // 3. Cache results if query is expensive
    if (cacheKey && executionTime > 100) {
      this.queryCache.set(cacheKey, {
        results,
        timestamp: Date.now(),
        ttl: 300000, // 5 minutes
        isExpired: () => Date.now() - this.timestamp > this.ttl
      });
    }
    
    // 4. Log slow queries for optimization
    if (executionTime > 500) {
      logger.warn('Slow query detected', { query, executionTime, resultCount: results.length });
    }
    
    return results;
  }
}
```

**Memory Management Strategy:**
```typescript
class MemoryManagementService extends BaseService {
  private memoryUsage = new MemoryMonitor();
  private cacheManager = new CacheManager();
  
  async monitorMemoryUsage(): Promise<void> {
    setInterval(() => {
      const usage = process.memoryUsage();
      
      // Alert if memory usage exceeds 80% of limit
      if (usage.heapUsed > 0.8 * this.memoryLimit) {
        logger.warn('High memory usage detected', usage);
        this.performMemoryCleanup();
      }
      
      // Track memory metrics
      this.performanceMonitor.recordMetric('memory.heap_used', usage.heapUsed);
      this.performanceMonitor.recordMetric('memory.heap_total', usage.heapTotal);
      this.performanceMonitor.recordMetric('memory.external', usage.external);
      
    }, 30000); // Check every 30 seconds
  }
  
  private async performMemoryCleanup(): Promise<void> {
    // 1. Clear expired cache entries
    this.cacheManager.clearExpired();
    
    // 2. Compact query cache
    await this.compactQueryCache();
    
    // 3. Release unused resources
    await this.releaseUnusedResources();
    
    // 4. Trigger garbage collection if needed
    if (global.gc) {
      global.gc();
    }
    
    logger.info('Memory cleanup completed');
  }
}
```

### Scalability Architecture

**Lazy Loading and Pagination:**
```typescript
interface PaginationConfig {
  defaultPageSize: 50;
  maxPageSize: 500;
  enableVirtualScrolling: boolean;
  prefetchNextPage: boolean;
}

class ContactListService extends BaseService {
  async getContactsPaginated(
    options: ContactListOptions = {}
  ): Promise<ServiceResult<PaginatedContactList>> {
    
    const pageSize = Math.min(options.pageSize || 50, 500);
    const offset = (options.page || 0) * pageSize;
    
    try {
      // 1. Count total records (with caching)
      const totalCount = await this.getCachedContactCount(options.filters);
      
      // 2. Fetch current page with optimized query
      const contacts = await this.executeOptimizedQuery<Contact>(
        this.buildContactQuery(options.filters, pageSize, offset),
        options.filterParams || [],
        `contacts_page_${options.page}_${JSON.stringify(options.filters)}`
      );
      
      // 3. Prefetch next page in background (if enabled)
      if (options.prefetchNext && (offset + pageSize) < totalCount) {
        setTimeout(() => {
          this.prefetchNextPage(options, offset + pageSize);
        }, 0);
      }
      
      return ServiceResultBuilder.success({
        items: contacts,
        pagination: {
          currentPage: options.page || 0,
          pageSize,
          totalCount,
          totalPages: Math.ceil(totalCount / pageSize),
          hasNextPage: (offset + pageSize) < totalCount,
          hasPreviousPage: offset > 0
        }
      });
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to fetch contacts', error);
    }
  }
  
  // Virtual scrolling support for large lists
  async getContactsVirtual(
    startIndex: number,
    endIndex: number,
    filters?: ContactFilters
  ): Promise<ServiceResult<Contact[]>> {
    
    const batchSize = endIndex - startIndex + 1;
    const cacheKey = `contacts_virtual_${startIndex}_${endIndex}_${JSON.stringify(filters)}`;
    
    return await this.executeOptimizedQuery<Contact>(
      this.buildContactQuery(filters, batchSize, startIndex),
      filters?.params || [],
      cacheKey
    ).then(results => ServiceResultBuilder.success(results))
     .catch(error => ServiceResultBuilder.error('Virtual scrolling failed', error));
  }
}
```

**Background Processing Architecture:**
```typescript
class BackgroundProcessingService extends BaseService {
  private jobQueue: JobQueue;
  private workers: Worker[] = [];
  
  async initializeBackgroundProcessing(): Promise<void> {
    // 1. Initialize job queue
    this.jobQueue = new JobQueue({
      maxConcurrentJobs: 4,
      retryAttempts: 3,
      retryDelay: 1000,
      jobTimeout: 60000
    });
    
    // 2. Start background workers
    this.startWorkers();
    
    // 3. Schedule periodic tasks
    this.schedulePeriodicTasks();
  }
  
  async processLargeDataset(
    operation: string,
    data: unknown[],
    options: ProcessingOptions = {}
  ): Promise<ServiceResult<ProcessingResult>> {
    
    const batchSize = options.batchSize || 100;
    const processingId = crypto.randomUUID();
    
    try {
      // 1. Split data into batches
      const batches = this.splitIntoBatches(data, batchSize);
      
      // 2. Create processing job
      const job: ProcessingJob = {
        id: processingId,
        operation,
        batches: batches.length,
        processedBatches: 0,
        totalItems: data.length,
        processedItems: 0,
        startTime: Date.now(),
        status: 'processing'
      };
      
      // 3. Queue batch processing jobs
      const batchJobs = batches.map((batch, index) => ({
        id: `${processingId}_batch_${index}`,
        type: 'batch_processing',
        data: { operation, batch, batchIndex: index, processingId },
        priority: options.priority || 'normal'
      }));
      
      await this.jobQueue.addJobs(batchJobs);
      
      return ServiceResultBuilder.success({
        processingId,
        totalBatches: batches.length,
        estimatedDuration: this.estimateProcessingDuration(data.length, operation)
      });
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to start background processing', error);
    }
  }
  
  private async processBatch(job: BatchProcessingJob): Promise<void> {
    const { operation, batch, batchIndex, processingId } = job.data;
    
    try {
      // Process batch items
      const results = await this.executeBatchOperation(operation, batch);
      
      // Update processing progress
      await this.updateProcessingProgress(processingId, batch.length, results);
      
      // Add small delay to prevent overwhelming system
      if (batchIndex % 10 === 0) {
        await this.sleep(100);
      }
      
    } catch (error) {
      logger.error(`Batch processing failed for ${processingId}`, { batchIndex, error });
      throw error;
    }
  }
}
```

---

## AI & Intelligence Architecture

### Local-First AI Architecture

The AI system prioritizes local processing while providing optional external API integration:

```typescript
interface AIServiceArchitecture {
  localProcessing: {
    // Primary: Local models for privacy
    transformersService: {
      models: [
        'sentence-transformers/all-MiniLM-L6-v2', // Embeddings
        'microsoft/DialoGPT-medium',              // Conversation
        'facebook/bart-large-cnn'                 // Summarization
      ];
      runtime: 'transformers.js' | 'onnx.js';
      memoryLimit: '2GB';
      offloadToGPU: boolean;
    };
    
    vectorStore: {
      engine: 'faiss' | 'chroma' | 'custom';
      dimensions: 384; // all-MiniLM-L6-v2
      indexType: 'IVF' | 'HNSW';
      storage: 'local_filesystem';
    };
  };
  
  externalProcessing: {
    // Fallback: External APIs with explicit consent
    providers: ['openai', 'anthropic', 'cohere'];
    dataHandling: 'no_storage_zero_retention';
    consentRequired: true;
    fallbackOnly: true;
  };
  
  hybridMode: {
    // Intelligent routing based on task complexity
    simpleTask: 'local_only';
    complexTask: 'external_with_consent';
    privacyMode: 'local_only_enforced';
  };
}

class AIService extends BaseService {
  private transformersService: TransformersService;
  private vectorStoreService: VectorStoreService;
  private externalAIService: ExternalAIService;
  
  async initializeAI(): Promise<ServiceResult<void>> {
    try {
      // 1. Initialize local AI services first
      await this.initializeLocalAI();
      
      // 2. Initialize external services (optional)
      await this.initializeExternalAI();
      
      // 3. Set up intelligent routing
      this.setupIntelligentRouting();
      
      return ServiceResultBuilder.success();
      
    } catch (error) {
      logger.warn('AI initialization partially failed, degrading gracefully', { error });
      // Continue with limited functionality
      return ServiceResultBuilder.success();
    }
  }
  
  private async initializeLocalAI(): Promise<void> {
    // Initialize Transformers.js for local processing
    this.transformersService = new TransformersService({
      modelCache: '/path/to/models',
      memoryLimit: 2 * 1024 * 1024 * 1024, // 2GB
      devicePreference: ['webgpu', 'wasm']
    });
    
    // Initialize vector store for embeddings
    this.vectorStoreService = new VectorStoreService({
      dimensions: 384,
      indexType: 'HNSW',
      storageType: 'local_file',
      persistPath: this.getVectorStorePath()
    });
    
    // Load essential models
    await this.transformersService.loadModels([
      'sentence-transformers/all-MiniLM-L6-v2',
      'microsoft/DialoGPT-medium'
    ]);
  }
  
  async generateEmbedding(text: string): Promise<ServiceResult<number[]>> {
    try {
      // Always use local model for embeddings (privacy-critical)
      const embedding = await this.transformersService.generateEmbedding(text);
      return ServiceResultBuilder.success(embedding);
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to generate embedding', error);
    }
  }
  
  async generateSummary(
    text: string,
    options: SummaryOptions = {}
  ): Promise<ServiceResult<string>> {
    
    try {
      // Route based on text length and privacy settings
      if (text.length < 1000 || options.privacyMode === 'local_only') {
        // Use local summarization model
        const summary = await this.transformersService.summarize(text, options);
        return ServiceResultBuilder.success(summary);
      } else if (options.allowExternal && await this.hasUserConsent('ai_processing')) {
        // Use external API for complex summarization
        const summary = await this.externalAIService.summarize(text, options);
        return ServiceResultBuilder.success(summary);
      } else {
        // Fallback to simple local processing
        const summary = await this.transformersService.summarizeSimple(text);
        return ServiceResultBuilder.success(summary);
      }
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to generate summary', error);
    }
  }
}
```

### Knowledge Graph Architecture

**Graph Database Design:**
```typescript
interface KnowledgeGraphArchitecture {
  nodeTypes: [
    'Contact', 'Company', 'Person', 'Interaction', 
    'Topic', 'Skill', 'Location', 'Event'
  ];
  
  relationshipTypes: [
    'WORKS_AT', 'KNOWS', 'REPORTED_TO', 'COLLABORATED_WITH',
    'ATTENDED', 'LIVES_IN', 'SKILLED_IN', 'INTERESTED_IN'
  ];
  
  graphStorage: {
    backend: 'sqlite_with_graph_extensions';
    indexing: 'relationship_indexes';
    querying: 'custom_graph_queries';
  };
  
  graphAlgorithms: [
    'shortest_path', 'centrality_analysis', 'community_detection',
    'relationship_strength', 'influence_scoring'
  ];
}

class KnowledgeGraphService extends BaseService {
  private graphDB: GraphDatabase;
  
  async buildKnowledgeGraph(): Promise<ServiceResult<void>> {
    try {
      // 1. Extract entities from contacts
      const contacts = await this.contactService.getAll();
      await this.extractEntitiesFromContacts(contacts);
      
      // 2. Build relationships from interactions
      const interactions = await this.interactionService.getAll();
      await this.buildRelationshipsFromInteractions(interactions);
      
      // 3. Infer additional relationships using AI
      await this.inferAdditionalRelationships();
      
      // 4. Calculate relationship strengths
      await this.calculateRelationshipStrengths();
      
      return ServiceResultBuilder.success();
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to build knowledge graph', error);
    }
  }
  
  async findConnectionPath(
    fromContactId: string,
    toContactId: string,
    maxDegrees: number = 3
  ): Promise<ServiceResult<ConnectionPath[]>> {
    
    try {
      // Use graph traversal to find connection paths
      const paths = await this.graphDB.findShortestPaths(
        { type: 'Contact', id: fromContactId },
        { type: 'Contact', id: toContactId },
        { maxDepth: maxDegrees, includeStrength: true }
      );
      
      // Rank paths by relationship strength and relevance
      const rankedPaths = await this.rankConnectionPaths(paths);
      
      return ServiceResultBuilder.success(rankedPaths);
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to find connection path', error);
    }
  }
  
  async getNetworkAnalysis(contactId: string): Promise<ServiceResult<NetworkAnalysis>> {
    try {
      // 1. Get immediate connections
      const directConnections = await this.graphDB.getDirectConnections(contactId);
      
      // 2. Calculate network metrics
      const networkMetrics = {
        totalConnections: directConnections.length,
        strongConnections: directConnections.filter(c => c.strength > 0.7).length,
        industryDiversity: this.calculateIndustryDiversity(directConnections),
        centralityScore: await this.calculateCentrality(contactId),
        influenceScore: await this.calculateInfluence(contactId)
      };
      
      // 3. Identify key connectors
      const keyConnectors = await this.identifyKeyConnectors(contactId);
      
      // 4. Find potential introductions
      const introductionOpportunities = await this.findIntroductionOpportunities(contactId);
      
      return ServiceResultBuilder.success({
        metrics: networkMetrics,
        keyConnectors,
        introductionOpportunities,
        networkVisualization: await this.generateNetworkVisualization(contactId)
      });
      
    } catch (error) {
      return ServiceResultBuilder.error('Failed to generate network analysis', error);
    }
  }
}
```

### Intelligent Contact Deduplication

**Multi-Strategy Deduplication:**
```typescript
interface DeduplicationStrategy {
  name: string;
  priority: number;
  accuracy: number;
  isAvailable(): boolean;
  checkForDuplicates(contact: ContactData): Promise<DuplicationResult>;
}

class VectorEmbeddingStrategy implements DeduplicationStrategy {
  name = 'vector_embedding';
  priority = 1;
  accuracy = 0.95;
  
  constructor(
    private vectorStore: VectorStoreService,
    private aiService: AIService
  ) {}
  
  isAvailable(): boolean {
    return this.vectorStore.isInitialized() && this.aiService.isLocalModelLoaded();
  }
  
  async checkForDuplicates(contact: ContactData): Promise<DuplicationResult> {
    // 1. Generate embedding for contact profile
    const profileText = this.createProfileText(contact);
    const embedding = await this.aiService.generateEmbedding(profileText);
    
    if (!embedding.success) {
      throw new Error('Failed to generate embedding');
    }
    
    // 2. Find similar contacts using vector similarity
    const similarContacts = await this.vectorStore.findSimilar(
      embedding.data,
      { threshold: 0.85, limit: 10 }
    );
    
    // 3. Calculate detailed similarity scores
    const duplicateCandidates = await Promise.all(
      similarContacts.map(async (similar) => {
        const detailedScore = await this.calculateDetailedSimilarity(contact, similar.contact);
        return {
          contactId: similar.contactId,
          contact: similar.contact,
          similarityScore: detailedScore,
          matchingFields: this.identifyMatchingFields(contact, similar.contact)
        };
      })
    );
    
    return {
      strategy: this.name,
      hasDuplicates: duplicateCandidates.some(c => c.similarityScore > 0.9),
      candidates: duplicateCandidates.filter(c => c.similarityScore > 0.7),
      confidence: this.accuracy
    };
  }
  
  private createProfileText(contact: ContactData): string {
    return [
      contact.firstName,
      contact.lastName,
      contact.email,
      contact.company,
      contact.title,
      contact.phone,
      contact.notes
    ].filter(Boolean).join(' ').toLowerCase();
  }
  
  private async calculateDetailedSimilarity(
    contact1: ContactData,
    contact2: ContactData
  ): Promise<number> {
    const weights = {
      email: 0.4,
      name: 0.3,
      company: 0.2,
      phone: 0.1
    };
    
    let totalScore = 0;
    let totalWeight = 0;
    
    // Email similarity (exact match or domain similarity)
    if (contact1.email && contact2.email) {
      const emailScore = this.calculateEmailSimilarity(contact1.email, contact2.email);
      totalScore += emailScore * weights.email;
      totalWeight += weights.email;
    }
    
    // Name similarity (fuzzy matching)
    const nameScore = this.calculateNameSimilarity(
      `${contact1.firstName} ${contact1.lastName}`,
      `${contact2.firstName} ${contact2.lastName}`
    );
    totalScore += nameScore * weights.name;
    totalWeight += weights.name;
    
    // Company similarity
    if (contact1.company && contact2.company) {
      const companyScore = this.calculateStringSimilarity(contact1.company, contact2.company);
      totalScore += companyScore * weights.company;
      totalWeight += weights.company;
    }
    
    // Phone similarity
    if (contact1.phone && contact2.phone) {
      const phoneScore = this.calculatePhoneSimilarity(contact1.phone, contact2.phone);
      totalScore += phoneScore * weights.phone;
      totalWeight += weights.phone;
    }
    
    return totalWeight > 0 ? totalScore / totalWeight : 0;
  }
}

class FuzzyMatchingStrategy implements DeduplicationStrategy {
  name = 'fuzzy_matching';
  priority = 2;
  accuracy = 0.80;
  
  isAvailable(): boolean {
    return true; // Always available as fallback
  }
  
  async checkForDuplicates(contact: ContactData): Promise<DuplicationResult> {
    // 1. Get all existing contacts for comparison
    const existingContacts = await this.contactService.getAll();
    
    // 2. Calculate fuzzy similarity scores
    const duplicateCandidates = existingContacts
      .filter(existing => existing.id !== contact.id)
      .map(existing => {
        const similarityScore = this.calculateFuzzySimilarity(contact, existing);
        return {
          contactId: existing.id,
          contact: existing,
          similarityScore,
          matchingFields: this.identifyMatchingFields(contact, existing)
        };
      })
      .filter(candidate => candidate.similarityScore > 0.6)
      .sort((a, b) => b.similarityScore - a.similarityScore);
    
    return {
      strategy: this.name,
      hasDuplicates: duplicateCandidates.some(c => c.similarityScore > 0.85),
      candidates: duplicateCandidates,
      confidence: this.accuracy
    };
  }
  
  private calculateFuzzySimilarity(contact1: ContactData, contact2: ContactData): number {
    // Implementation of fuzzy string matching using Levenshtein distance
    const fields = ['firstName', 'lastName', 'email', 'company', 'phone'];
    let totalSimilarity = 0;
    let validComparisons = 0;
    
    for (const field of fields) {
      const value1 = contact1[field];
      const value2 = contact2[field];
      
      if (value1 && value2) {
        const similarity = this.calculateLevenshteinSimilarity(value1, value2);
        totalSimilarity += similarity;
        validComparisons++;
      }
    }
    
    return validComparisons > 0 ? totalSimilarity / validComparisons : 0;
  }
}

class ContactDeduplicationService extends BaseService {
  private strategies: DeduplicationStrategy[] = [];
  
  async initialize(): Promise<void> {
    // Initialize strategies in priority order
    this.strategies = [
      new VectorEmbeddingStrategy(this.vectorStoreService, this.aiService),
      new FuzzyMatchingStrategy(this.contactService),
      new ExactMatchStrategy()
    ].filter(strategy => strategy.isAvailable())
     .sort((a, b) => a.priority - b.priority);
  }
  
  async findDuplicates(contact: ContactData): Promise<ServiceResult<DuplicationAnalysis>> {
    const results: DuplicationResult[] = [];
    
    // Run all available strategies
    for (const strategy of this.strategies) {
      try {
        const result = await strategy.checkForDuplicates(contact);
        results.push(result);
      } catch (error) {
        logger.warn(`Deduplication strategy ${strategy.name} failed`, { error });
      }
    }
    
    // Combine results from all strategies
    const combinedAnalysis = this.combineDeduplicationResults(results);
    
    return ServiceResultBuilder.success(combinedAnalysis);
  }
  
  private combineDeduplicationResults(results: DuplicationResult[]): DuplicationAnalysis {
    const candidateMap = new Map<string, CombinedDuplicateCandidate>();
    
    // Aggregate candidates from all strategies
    for (const result of results) {
      for (const candidate of result.candidates) {
        const existing = candidateMap.get(candidate.contactId);
        
        if (existing) {
          // Update existing candidate with additional evidence
          existing.strategies.push(result.strategy);
          existing.combinedScore = Math.max(existing.combinedScore, candidate.similarityScore);
          existing.evidence = [...existing.evidence, ...candidate.matchingFields];
        } else {
          // Add new candidate
          candidateMap.set(candidate.contactId, {
            ...candidate,
            strategies: [result.strategy],
            combinedScore: candidate.similarityScore,
            evidence: candidate.matchingFields
          });
        }
      }
    }
    
    const finalCandidates = Array.from(candidateMap.values())
      .sort((a, b) => b.combinedScore - a.combinedScore);
    
    return {
      hasHighConfidenceDuplicates: finalCandidates.some(c => 
        c.combinedScore > 0.9 && c.strategies.length > 1
      ),
      candidates: finalCandidates,
      analysis: {
        strategiesUsed: results.map(r => r.strategy),
        overallConfidence: this.calculateOverallConfidence(results),
        recommendedAction: this.determineRecommendedAction(finalCandidates)
      }
    };
  }
}
```

---

## Implementation Guidelines

### Service Development Patterns

**1. Service Initialization Pattern:**
```typescript
// ✅ Proper service initialization with dependency injection
class NewService extends BaseService {
  private dependencies: ServiceDependencies;
  
  constructor(dependencies: ServiceDependencies) {
    super();
    this.dependencies = dependencies;
  }
  
  async initialize(): Promise<ServiceResult<void>> {
    try {
      // 1. Validate dependencies
      await this.validateDependencies();
      
      // 2. Initialize service resources
      await this.initializeResources();
      
      // 3. Set up event listeners
      this.setupEventListeners();
      
      // 4. Start background tasks (if any)
      this.startBackgroundTasks();
      
      this.isInitialized = true;
      return ServiceResultBuilder.success();
      
    } catch (error) {
      logger.error(`Failed to initialize ${this.constructor.name}`, { error });
      return ServiceResultBuilder.error('Service initialization failed', error);
    }
  }
  
  async shutdown(): Promise<void> {
    // Clean up resources in reverse order
    await this.stopBackgroundTasks();
    this.removeEventListeners();
    await this.cleanupResources();
    this.isInitialized = false;
  }
}
```

**2. Error Handling and Graceful Degradation:**
```typescript
// ✅ Comprehensive error handling with fallbacks
class RobustService extends BaseService {
  private fallbackMode = false;
  
  async performOperation(data: OperationData): Promise<ServiceResult<OperationResult>> {
    try {
      // Try primary operation
      if (!this.fallbackMode) {
        const result = await this.primaryOperation(data);
        return ServiceResultBuilder.success(result);
      }
      
      // Use fallback operation
      const fallbackResult = await this.fallbackOperation(data);
      return ServiceResultBuilder.success(fallbackResult, 'Operation completed with fallback');
      
    } catch (error) {
      // Log error and attempt graceful degradation
      logger.error('Operation failed, attempting fallback', { error, data });
      
      if (!this.fallbackMode) {
        this.fallbackMode = true;
        return this.performOperation(data); // Retry with fallback
      }
      
      return ServiceResultBuilder.error('Operation failed completely', error);
    }
  }
  
  private async primaryOperation(data: OperationData): Promise<OperationResult> {
    // Primary operation logic with potential failures
    if (!this.dependencies.primaryService.isAvailable()) {
      throw new Error('Primary service unavailable');
    }
    
    return await this.dependencies.primaryService.execute(data);
  }
  
  private async fallbackOperation(data: OperationData): Promise<OperationResult> {
    // Simpler fallback logic that should always work
    return this.localProcessingService.execute(data);
  }
}
```

**3. Performance Optimization Patterns:**
```typescript
// ✅ Performance-optimized service with caching and batching
class PerformantService extends BaseService {
  private cache = new Map<string, CachedResult>();
  private batchQueue = new BatchProcessor();
  
  async getOptimizedData(key: string): Promise<ServiceResult<Data>> {
    // 1. Check cache first
    const cached = this.cache.get(key);
    if (cached && !cached.isExpired()) {
      return ServiceResultBuilder.success(cached.data);
    }
    
    // 2. Add to batch queue for efficient processing
    return new Promise((resolve) => {
      this.batchQueue.add(key, resolve);
    });
  }
  
  async processBatch(keys: string[]): Promise<Map<string, Data>> {
    // Batch process multiple requests efficiently
    const results = await this.db.query(
      `SELECT * FROM data WHERE key IN (${keys.map(() => '?').join(',')})`,
      keys
    );
    
    const resultMap = new Map<string, Data>();
    for (const result of results) {
      resultMap.set(result.key, result.data);
      
      // Cache the result
      this.cache.set(result.key, {
        data: result.data,
        timestamp: Date.now(),
        isExpired: () => Date.now() - this.timestamp > 300000 // 5 minutes
      });
    }
    
    return resultMap;
  }
}
```

### Security Implementation Checklist

**Authentication & Authorization:**
- [ ] Implement biometric authentication with system keychain fallback
- [ ] Use secure session management with automatic timeout
- [ ] Implement role-based access control for team features (Phase 3)
- [ ] Add audit logging for all authentication events
- [ ] Implement account lockout after failed attempts

**Data Protection:**
- [ ] Encrypt all sensitive data at rest using AES-256
- [ ] Implement field-level encryption for highly sensitive data
- [ ] Use TLS 1.3 for all external communication
- [ ] Implement certificate pinning for API calls
- [ ] Add data integrity checks and validation

**Privacy Compliance:**
- [ ] Implement GDPR data portability (export functionality)
- [ ] Add right to erasure (data deletion) functionality
- [ ] Implement consent management system
- [ ] Add data retention policies with automatic cleanup
- [ ] Implement privacy-preserving analytics

**API Security:**
- [ ] Implement rate limiting on all IPC channels
- [ ] Add input validation and sanitization
- [ ] Use parameterized queries to prevent injection attacks
- [ ] Implement API key management for external services
- [ ] Add request/response logging for audit trails

### Performance Optimization Checklist

**Database Optimization:**
- [ ] Create comprehensive indexes for all common queries
- [ ] Implement query result caching with TTL
- [ ] Use prepared statements for all database operations
- [ ] Implement connection pooling
- [ ] Add database performance monitoring

**Memory Management:**
- [ ] Implement automatic cache cleanup
- [ ] Monitor memory usage with alerts
- [ ] Use weak references where appropriate
- [ ] Implement resource pooling for expensive objects
- [ ] Add memory leak detection

**Application Performance:**
- [ ] Implement lazy loading for heavy services
- [ ] Use background processing for non-critical operations
- [ ] Implement request deduplication
- [ ] Add performance metrics collection
- [ ] Optimize bundle size and startup time

**UI Performance:**
- [ ] Implement virtual scrolling for large lists
- [ ] Use React.memo for expensive components
- [ ] Implement proper key props for list rendering
- [ ] Add loading states and skeleton screens
- [ ] Optimize image loading and caching

---

## Architecture Diagrams

### System Context Diagram

```plantuml
@startuml PersonalFlow_System_Context
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Context.puml

title PersonalFlow CRM - System Context Diagram

Person(user, "CRM User", "Individual using PersonalFlow for relationship management")
Person(team_member, "Team Member", "Colleague sharing CRM database (Phase 3)")

System(personalflow, "PersonalFlow CRM", "Privacy-first personal relationship management application")

System_Ext(gmail, "Gmail API", "Email metadata and contact discovery")
System_Ext(linkedin, "LinkedIn API", "Professional network integration (Phase 3)")
System_Ext(ai_services, "AI Services", "External LLM APIs (optional, with consent)")
System_Ext(cloud_storage, "Cloud Storage", "Optional backup and sync (Phase 3)")

Rel(user, personalflow, "Manages contacts and relationships")
Rel(team_member, personalflow, "Collaborates on shared contacts")
Rel(personalflow, gmail, "Discovers contacts from email metadata")
Rel(personalflow, linkedin, "Enriches profiles and discovers connections")
Rel(personalflow, ai_services, "Processes data for insights (with consent)")
Rel(personalflow, cloud_storage, "Backs up and syncs data (optional)")

@enduml
```

### Service Architecture Diagram

```plantuml
@startuml PersonalFlow_Service_Architecture
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Container.puml

title PersonalFlow CRM - Service Architecture

Container(renderer, "React Renderer", "React/TypeScript", "User interface and client-side logic")
Container(main_process, "Electron Main", "Node.js/TypeScript", "Application lifecycle and system integration")

ContainerDb(sqlite_db, "SQLite Database", "SQLite + Encryption", "Local encrypted data storage")
ContainerDb(vector_store, "Vector Store", "Local Vector DB", "Semantic search and embeddings")

Container_Boundary(core_services, "Core Services") {
  Container(contact_service, "Contact Service", "TypeScript", "Contact CRUD and management")
  Container(company_service, "Company Service", "TypeScript", "Company intelligence and profiles")
  Container(reminder_service, "Reminder Service", "TypeScript", "Scheduled notifications")
  Container(import_export_service, "Import/Export Service", "TypeScript", "Data portability")
}

Container_Boundary(intelligence_services, "Intelligence Services") {
  Container(ai_service, "AI Service", "TypeScript", "Local and external LLM integration")
  Container(knowledge_graph_service, "Knowledge Graph Service", "TypeScript", "Relationship mapping")
  Container(deduplication_service, "Deduplication Service", "TypeScript", "Duplicate detection")
  Container(search_service, "Search Service", "TypeScript", "Advanced search capabilities")
}

Container_Boundary(integration_services, "Integration Services") {
  Container(gmail_service, "Gmail Service", "TypeScript", "Gmail API integration")
  Container(linkedin_service, "LinkedIn Service", "TypeScript", "LinkedIn integration (Phase 3)")
  Container(api_service, "API Service", "TypeScript", "External API management")
}

Container_Boundary(utility_services, "Utility Services") {
  Container(security_service, "Security Service", "TypeScript", "Encryption and authentication")
  Container(analytics_service, "Analytics Service", "TypeScript", "Usage analytics")
  Container(performance_service, "Performance Service", "TypeScript", "Performance monitoring")
}

Rel(renderer, main_process, "IPC communication")
Rel(main_process, core_services, "Service orchestration")
Rel(core_services, sqlite_db, "Data operations")
Rel(intelligence_services, vector_store, "Vector operations")
Rel(intelligence_services, ai_service, "AI processing")
Rel(integration_services, gmail_service, "External APIs")
Rel(utility_services, security_service, "Cross-cutting concerns")

@enduml
```

### Data Model ERD

```plantuml
@startuml PersonalFlow_Data_Model
!define TABLE(name,desc) class name as "desc" << (T,#FFAAAA) >>
!define PRIMARY_KEY(x) <u>x</u>
!define FOREIGN_KEY(x) <i>x</i>

TABLE(contacts, "Contacts")
TABLE(companies, "Companies") 
TABLE(employment_history, "Employment History")
TABLE(interactions, "Interactions")
TABLE(reminders, "Reminders")
TABLE(knowledge_graph_relationships, "Knowledge Graph Relationships")
TABLE(contact_embeddings, "Contact Embeddings")
TABLE(analytics_events, "Analytics Events")

contacts ||--o{ employment_history
companies ||--o{ employment_history
contacts ||--o{ interactions
contacts ||--o{ reminders
contacts ||--o{ contact_embeddings

contacts : PRIMARY_KEY(id) INTEGER
contacts : first_name TEXT
contacts : last_name TEXT
contacts : email TEXT
contacts : phone TEXT
contacts : FOREIGN_KEY(current_company_id) INTEGER
contacts : current_title TEXT
contacts : notes TEXT
contacts : encrypted_notes BLOB
contacts : created_at DATETIME
contacts : updated_at DATETIME

companies : PRIMARY_KEY(id) INTEGER
companies : name TEXT
companies : domain TEXT
companies : website TEXT
companies : industry TEXT
companies : size_category TEXT
companies : employee_count_estimate INTEGER
companies : knowledge_graph_data TEXT
companies : created_at DATETIME

employment_history : PRIMARY_KEY(id) INTEGER
employment_history : FOREIGN_KEY(contact_id) INTEGER
employment_history : FOREIGN_KEY(company_id) INTEGER
employment_history : title TEXT
employment_history : start_date DATE
employment_history : end_date DATE
employment_history : is_current BOOLEAN

interactions : PRIMARY_KEY(id) INTEGER
interactions : FOREIGN_KEY(contact_id) INTEGER
interactions : type TEXT
interactions : direction TEXT
interactions : subject TEXT
interactions : content TEXT
interactions : external_id TEXT
interactions : interaction_date DATETIME

reminders : PRIMARY_KEY(id) INTEGER
reminders : FOREIGN_KEY(contact_id) INTEGER
reminders : title TEXT
reminders : description TEXT
reminders : remind_at DATETIME
reminders : is_completed BOOLEAN
reminders : priority TEXT

knowledge_graph_relationships : PRIMARY_KEY(id) INTEGER
knowledge_graph_relationships : source_type TEXT
knowledge_graph_relationships : source_id INTEGER
knowledge_graph_relationships : target_type TEXT
knowledge_graph_relationships : target_id INTEGER
knowledge_graph_relationships : relationship_type TEXT
knowledge_graph_relationships : strength REAL
knowledge_graph_relationships : confidence REAL

@enduml
```

### Security Architecture Diagram

```plantuml
@startuml PersonalFlow_Security_Architecture
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Container.puml

title PersonalFlow CRM - Security Architecture

Person(user, "User", "Authenticated user")

Container_Boundary(security_layer, "Security Layer") {
  Container(biometric_auth, "Biometric Authentication", "System Keychain", "Primary authentication method")
  Container(encryption_service, "Encryption Service", "AES-256", "Data encryption and key management")
  Container(audit_service, "Audit Service", "Logging", "Security event logging")
}

Container_Boundary(application_layer, "Application Layer") {
  Container(ipc_gateway, "IPC Gateway", "Validation", "Request validation and rate limiting")
  Container(service_layer, "Service Layer", "Business Logic", "Core application services")
}

Container_Boundary(data_layer, "Data Layer") {
  ContainerDb(encrypted_db, "Encrypted Database", "SQLite + AES", "Encrypted data at rest")
  ContainerDb(secure_storage, "Secure Storage", "System Keychain", "Credential storage")
}

Container_Boundary(external_layer, "External Services") {
  System_Ext(gmail_api, "Gmail API", "TLS 1.3 + Certificate Pinning")
  System_Ext(ai_apis, "AI APIs", "End-to-end encryption")
}

Rel(user, biometric_auth, "Authenticates with biometrics")
Rel(biometric_auth, secure_storage, "Stores/retrieves credentials")
Rel(biometric_auth, audit_service, "Logs auth events")

Rel(user, ipc_gateway, "Sends requests")
Rel(ipc_gateway, encryption_service, "Validates/encrypts data")
Rel(ipc_gateway, service_layer, "Routes to services")

Rel(service_layer, encrypted_db, "Encrypted data operations")
Rel(service_layer, external_layer, "Secure API calls")
Rel(encryption_service, encrypted_db, "Provides encryption keys")

note right of biometric_auth : "Multi-factor authentication\nwith system integration"
note right of encrypted_db : "AES-256 encryption\nwith field-level security"
note right of external_layer : "Zero-trust external\ncommunication"

@enduml
```

### Integration Architecture Diagram

```plantuml
@startuml PersonalFlow_Integration_Architecture
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Container.puml

title PersonalFlow CRM - Integration Architecture

Container_Boundary(personalflow, "PersonalFlow Application") {
  Container(integration_gateway, "Integration Gateway", "API Management", "Rate limiting, circuit breakers, retry logic")
  Container(gmail_integration, "Gmail Integration", "OAuth2 + Metadata", "Privacy-first Gmail integration")
  Container(linkedin_integration, "LinkedIn Integration", "API Client", "Professional network integration (Phase 3)")
  Container(webhook_service, "Webhook Service", "Event Processing", "Inbound/outbound webhook handling")
}

System_Ext(gmail_api, "Gmail API", "Email metadata and contact discovery")
System_Ext(linkedin_api, "LinkedIn API", "Professional profile and network data")
System_Ext(ai_services, "AI Services", "OpenAI, Anthropic, etc.")
System_Ext(third_party_apis, "Third-party APIs", "Future integrations")

Container_Boundary(data_processing, "Data Processing") {
  Container(contact_extraction, "Contact Extraction", "Metadata Processing", "Extract contacts from email metadata")
  Container(company_enrichment, "Company Enrichment", "Data Enhancement", "Enrich company profiles")
  Container(relationship_mapping, "Relationship Mapping", "Graph Analysis", "Map professional relationships")
}

Rel(integration_gateway, gmail_integration, "Manages Gmail integration")
Rel(integration_gateway, linkedin_integration, "Manages LinkedIn integration")
Rel(integration_gateway, webhook_service, "Processes webhooks")

Rel(gmail_integration, gmail_api, "OAuth2 + Metadata-only access")
Rel(linkedin_integration, linkedin_api, "API calls with rate limiting")
Rel(integration_gateway, ai_services, "Optional AI processing (with consent)")
Rel(webhook_service, third_party_apis, "Webhook delivery")

Rel(gmail_integration, contact_extraction, "Processes email metadata")
Rel(linkedin_integration, company_enrichment, "Enriches company data")
Rel(contact_extraction, relationship_mapping, "Maps relationships")

note right of gmail_integration : "Metadata-only access\nNo email content\nPrivacy-first approach"
note right of integration_gateway : "Rate limiting: 10 req/sec\nCircuit breaker protection\nAutomatic retry with backoff"
note right of webhook_service : "Event-driven integration\nAsync processing\nReliable delivery"

@enduml
```

### Deployment Architecture Diagram

```plantuml
@startuml PersonalFlow_Deployment_Architecture
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Deployment.puml

title PersonalFlow CRM - Deployment Architecture

Deployment_Node(user_machine, "User's Machine", "macOS, Windows, Linux") {
  Deployment_Node(electron_runtime, "Electron Runtime", "Node.js 18+") {
    Container(main_process, "Main Process", "Node.js", "Application lifecycle, IPC, services")
    Container(renderer_process, "Renderer Process", "Chromium", "React UI, user interface")
  }
  
  Deployment_Node(local_storage, "Local Storage", "File System") {
    ContainerDb(sqlite_db, "SQLite Database", "Encrypted", "Local data storage")
    ContainerDb(vector_store, "Vector Store", "Local Files", "Embeddings and search index")
    ContainerDb(app_data, "Application Data", "Encrypted Files", "Settings, cache, logs")
  }
  
  Deployment_Node(system_services, "System Services", "OS Integration") {
    Container(keychain, "System Keychain", "Secure Storage", "Credential storage")
    Container(notifications, "Notification System", "OS Integration", "Desktop notifications")
    Container(biometrics, "Biometric Auth", "System APIs", "Fingerprint, Face ID")
  }
}

Deployment_Node(external_services, "External Services", "Cloud APIs") {
  System_Ext(gmail_api, "Gmail API", "Google Cloud")
  System_Ext(linkedin_api, "LinkedIn API", "LinkedIn Platform")
  System_Ext(ai_providers, "AI Providers", "OpenAI, Anthropic")
  System_Ext(update_server, "Update Server", "Auto-update delivery")
}

Deployment_Node(optional_cloud, "Optional Cloud Services", "User Choice") {
  ContainerDb(cloud_backup, "Cloud Backup", "Encrypted", "Optional data backup")
  Container(sync_service, "Sync Service", "Multi-device", "Cross-device synchronization (Phase 3)")
}

Rel(main_process, renderer_process, "IPC")
Rel(main_process, local_storage, "File I/O")
Rel(main_process, system_services, "System APIs")
Rel(main_process, external_services, "HTTPS/TLS 1.3")
Rel(main_process, optional_cloud, "Encrypted sync (optional)")

note right of local_storage : "All data stored locally\nAES-256 encryption\nNo cloud dependency"
note right of system_services : "OS integration for security\nand user experience"
note right of optional_cloud : "User-controlled\nExplicit opt-in\nEnd-to-end encrypted"

@enduml
```

---

## Conclusion

This comprehensive architecture design provides PersonalFlow CRM with a robust, scalable, and privacy-first foundation that can evolve from basic contact management to sophisticated relationship intelligence. The architecture emphasizes:

**Key Architectural Strengths:**

1. **Privacy-First Design**: Local data storage, encryption at rest, metadata-only integrations
2. **Scalable Foundation**: Supports growth from hundreds to 50,000+ contacts
3. **Service-Oriented Architecture**: Modular, maintainable, and extensible service design
4. **Intelligent Degradation**: Graceful fallbacks when services are unavailable
5. **Performance Optimization**: Comprehensive caching, indexing, and query optimization
6. **Security Architecture**: Multi-layer security with biometric authentication
7. **Integration Flexibility**: Extensible integration framework for future platforms

**Phase-Based Implementation Strategy:**

- **Phase 1 (Q1 2025)**: Core foundation with contact management and basic integrations
- **Phase 2 (Q2 2025)**: AI-powered intelligence and advanced relationship analysis
- **Phase 3 (Q3 2025)**: Team collaboration, mobile apps, and advanced integrations

The architecture leverages PersonalFlow's existing sophisticated patterns while introducing new capabilities for company intelligence, AI processing, and relationship mapping. The design ensures that privacy remains paramount while delivering the intelligent features users need for effective relationship management.

This architecture serves as the technical blueprint for building a next-generation personal CRM that respects user privacy, scales with their needs, and provides intelligent insights to help them maintain and grow their professional relationships.