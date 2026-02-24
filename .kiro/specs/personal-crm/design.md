# Personal CRM Design Document

## Overview

PersonalFlow CRM is designed as a privacy-first, local-first contact management system with optional encrypted cloud synchronization. The architecture prioritizes data security, user privacy, and relationship intelligence while providing a seamless cross-platform experience.

The system employs a hybrid architecture combining local SQLite storage with optional encrypted cloud sync, AI-powered contact intelligence, and comprehensive relationship tracking. All sensitive data remains encrypted at rest and in transit, with biometric authentication providing additional security layers.

## Architecture

### Core Architecture Principles

1. **Privacy-First Design**: All data encrypted locally using AES-256, with end-to-end encryption for cloud sync
2. **Local-First Operation**: Full functionality without internet connectivity, cloud sync as optional enhancement
3. **AI-Enhanced Intelligence**: LLM embedding vectors for deduplication and relationship insights
4. **Cross-Platform Consistency**: Unified codebase with platform-specific optimizations

### System Architecture

```mermaid
graph TB
    UI[User Interface Layer]
    BL[Business Logic Layer]
    DL[Data Layer]
    
    UI --> BL
    BL --> DL
    
    subgraph "UI Components"
        ContactList[Contact List]
        ContactDetail[Contact Detail]
        NetworkGraph[Network Graph]
        Analytics[Analytics Dashboard]
    end
    
    subgraph "Business Services"
        ContactService[Contact Management]
        DeduplicationService[AI Deduplication]
        EncryptionService[Encryption Service]
        SyncService[Cloud Sync Service]
        AnalyticsService[Analytics Engine]
        IntegrationService[External Integrations]
        ReminderService[Follow-up Management]
        LinkedInService[LinkedIn Enrichment]
        CompanyService[Company Intelligence]
        ImportExportService[Bulk Operations]
        SearchService[Advanced Search]
        I18nService[Multi-language Support]
    end
    
    subgraph "Data Storage"
        LocalDB[(Encrypted SQLite)]
        CloudSync[Encrypted Cloud Storage]
        VectorDB[Vector Embeddings]
    end
    
    ContactService --> LocalDB
    DeduplicationService --> VectorDB
    SyncService --> CloudSync
    EncryptionService --> LocalDB
```

## Components and Interfaces

### 1. Contact Management Service

**Purpose**: Core contact CRUD operations with encryption and search capabilities

**Key Interfaces**:
```typescript
interface ContactService {
  createContact(contact: ContactData): Promise<EncryptedContact>
  updateContact(id: string, updates: Partial<ContactData>): Promise<EncryptedContact>
  deleteContact(id: string): Promise<void>
  searchContacts(query: SearchQuery): Promise<EncryptedContact[]>
  getContactById(id: string): Promise<EncryptedContact | null>
}

interface ContactData {
  name: string
  email?: string[]
  phone?: string[]
  company?: string
  jobTitle?: string
  notes: string
  tags: string[]
  customFields: Record<string, any>
}
```

**Design Rationale**: Separates contact data from encryption concerns, allowing for flexible data models while maintaining security.

### 2. AI Deduplication Engine

**Purpose**: Intelligent duplicate detection using LLM embeddings and fuzzy matching

**Key Interfaces**:
```typescript
interface DeduplicationService {
  detectDuplicates(contact: ContactData): Promise<DuplicateMatch[]>
  generateEmbedding(contact: ContactData): Promise<number[]>
  suggestMerge(contactIds: string[]): Promise<MergeStrategy>
  learnFromUserDecision(decision: UserDecision): Promise<void>
}

interface DuplicateMatch {
  contactId: string
  confidence: number
  matchingFields: string[]
  suggestedAction: 'merge' | 'review' | 'ignore'
}
```

**Design Rationale**: Uses vector embeddings for semantic similarity detection, with machine learning feedback loop to improve accuracy over time.

### 3. Encryption Service

**Purpose**: Handles all encryption/decryption operations with key management

**Key Interfaces**:
```typescript
interface EncryptionService {
  encrypt(data: any): Promise<EncryptedData>
  decrypt(encryptedData: EncryptedData): Promise<any>
  generateKey(): Promise<CryptoKey>
  deriveKeyFromPassword(password: string, salt: Uint8Array): Promise<CryptoKey>
  authenticateWithBiometrics(): Promise<boolean>
}

interface EncryptedData {
  data: string
  iv: string
  salt: string
  algorithm: 'AES-256-GCM'
}
```

**Design Rationale**: Centralizes all cryptographic operations, uses industry-standard AES-256-GCM for authenticated encryption.

### 4. Company Relationship Service

**Purpose**: Manages employment relationships and company graph intelligence with automatic extraction

**Key Interfaces**:
```typescript
interface CompanyService {
  extractCompanyFromEmail(email: string): Promise<Company | null>
  createEmploymentRelationship(contactId: string, companyId: string, role: string): Promise<Employment>
  getCompanyNetwork(companyId: string): Promise<NetworkNode[]>
  trackEmploymentHistory(contactId: string): Promise<Employment[]>
  updateEmploymentOnEmailChange(contactId: string, oldEmail: string, newEmail: string): Promise<void>
  autoCreateCompanyAndEmployment(contactId: string, email: string, jobTitle?: string): Promise<Employment>
}

interface Employment {
  id: string
  contactId: string
  companyId: string
  jobTitle: string
  startDate?: Date
  endDate?: Date
  isCurrent: boolean
}

interface Company {
  id: string
  name: string
  domain: string
  industry?: string
  size?: string
}
```

**Design Rationale**: Automatic company extraction from professional email addresses enables seamless relationship mapping. The service tracks employment history to maintain accurate career progression data while handling email changes gracefully.

### 5. Synchronization Service

**Purpose**: Handles encrypted cloud sync with conflict resolution

**Key Interfaces**:
```typescript
interface SyncService {
  enableSync(credentials: CloudCredentials): Promise<void>
  syncData(): Promise<SyncResult>
  resolveConflicts(conflicts: DataConflict[]): Promise<Resolution[]>
  getLastSyncStatus(): Promise<SyncStatus>
}

interface SyncResult {
  success: boolean
  conflictsResolved: number
  dataTransferred: number
  errors: SyncError[]
}
```

**Design Rationale**: Implements eventual consistency with user-controlled conflict resolution, maintaining data integrity across devices.

### 6. Follow-up Management Service

**Purpose**: Automated reminder system with intelligent follow-up suggestions

**Key Interfaces**:
```typescript
interface ReminderService {
  createReminder(contactId: string, reminder: ReminderData): Promise<Reminder>
  getUpcomingReminders(): Promise<Reminder[]>
  suggestFollowUp(contactId: string): Promise<FollowUpSuggestion>
  analyzeInteractionPatterns(contactId: string): Promise<InteractionPattern>
  markReminderComplete(reminderId: string): Promise<void>
}

interface ReminderData {
  date: Date
  message: string
  type: 'follow_up' | 'birthday' | 'meeting' | 'custom'
  priority: 'low' | 'medium' | 'high'
}

interface FollowUpSuggestion {
  suggestedDate: Date
  reason: string
  lastInteraction: Date
  interactionFrequency: number
  talkingPoints: string[]
}
```

**Design Rationale**: Combines scheduled reminders with AI-driven suggestions based on communication patterns and relationship importance.

### 7. LinkedIn Enrichment Service

**Purpose**: Manual LinkedIn profile data import with privacy controls

**Key Interfaces**:
```typescript
interface LinkedInService {
  searchLinkedInProfile(contactName: string, company?: string): Promise<LinkedInProfile[]>
  enrichContactFromLinkedIn(contactId: string, profileData: LinkedInProfile): Promise<EnrichmentResult>
  validateLinkedInData(profileData: LinkedInProfile): Promise<ValidationResult>
  mergeLinkedInData(existingContact: ContactData, linkedInData: LinkedInProfile): Promise<MergeOptions>
}

interface LinkedInProfile {
  name: string
  headline: string
  company: string
  jobTitle: string
  location: string
  education: Education[]
  experience: Experience[]
  profileUrl: string
}

interface EnrichmentResult {
  fieldsUpdated: string[]
  conflictsFound: DataConflict[]
  confidenceScore: number
}
```

**Design Rationale**: Manual import approach respects privacy while providing rich professional data enrichment with conflict resolution.

### 8. Bulk Operations Service

**Purpose**: CSV import/export with intelligent field mapping and deduplication

**Key Interfaces**:
```typescript
interface ImportExportService {
  importFromCSV(file: File, mapping: FieldMapping): Promise<ImportResult>
  exportToCSV(contacts: string[], format: ExportFormat): Promise<Blob>
  detectCSVFormat(file: File): Promise<FieldMapping>
  validateImportData(data: any[], mapping: FieldMapping): Promise<ValidationResult[]>
  previewImport(file: File, mapping: FieldMapping): Promise<ImportPreview>
}

interface ImportResult {
  imported: number
  duplicatesFound: number
  errors: ImportError[]
  newContacts: string[]
  updatedContacts: string[]
}

interface FieldMapping {
  [csvColumn: string]: string // Maps to ContactData fields
}
```

**Design Rationale**: Intelligent field mapping reduces manual configuration while maintaining data integrity through validation and preview.

### 9. Advanced Search Service

**Purpose**: Encrypted full-text search with filtering and smart lists

**Key Interfaces**:
```typescript
interface SearchService {
  searchContacts(query: SearchQuery): Promise<SearchResult[]>
  createSmartList(criteria: FilterCriteria, name: string): Promise<SmartList>
  getSmartLists(): Promise<SmartList[]>
  buildSearchIndex(contacts: ContactData[]): Promise<void>
  suggestSearchTerms(partial: string): Promise<string[]>
}

interface SearchQuery {
  text?: string
  filters: FilterCriteria
  sortBy: SortOption
  limit?: number
}

interface FilterCriteria {
  tags?: string[]
  companies?: string[]
  lastContactedBefore?: Date
  lastContactedAfter?: Date
  hasReminders?: boolean
  customFields?: Record<string, any>
}

interface SmartList {
  id: string
  name: string
  criteria: FilterCriteria
  contactCount: number
  lastUpdated: Date
}
```

**Design Rationale**: Encrypted search maintains privacy while providing powerful filtering and saved search functionality.

### 10. Multi-language Support Service

**Purpose**: Internationalization with AI-powered content generation

**Key Interfaces**:
```typescript
interface I18nService {
  setLanguage(locale: string): Promise<void>
  translateText(text: string, targetLanguage: string): Promise<string>
  formatDate(date: Date, locale: string): string
  formatPhoneNumber(phone: string, country: string): string
  validateInternationalData(data: ContactData): Promise<ValidationResult>
  getSupportedLanguages(): Promise<Language[]>
}

interface Language {
  code: string
  name: string
  nativeName: string
  rtl: boolean
}
```

**Design Rationale**: Comprehensive internationalization supports global users while maintaining consistent functionality across languages.

### 11. Integration Ecosystem Service

**Purpose**: Email, calendar, and third-party integrations with privacy controls

**Key Interfaces**:
```typescript
interface IntegrationService {
  connectEmailProvider(provider: 'gmail' | 'outlook', credentials: any): Promise<void>
  syncEmailContacts(): Promise<SyncResult>
  connectCalendar(provider: string, credentials: any): Promise<void>
  importMeetingAttendees(meetingId: string): Promise<ContactData[]>
  getIntegrationStatus(): Promise<IntegrationStatus[]>
  disconnectIntegration(provider: string): Promise<void>
}

interface IntegrationStatus {
  provider: string
  connected: boolean
  lastSync: Date
  syncErrors: string[]
  dataSourceAttribution: Record<string, string>
}
```

**Design Rationale**: Selective integration maintains privacy while enhancing contact data from existing workflows.

### 12. Network Analytics Service

**Purpose**: Provides network graph visualization and relationship insights

**Key Interfaces**:
```typescript
interface NetworkAnalyticsService {
  generateNetworkGraph(options: NetworkGraphOptions): Promise<NetworkGraph>
  getEmploymentGraph(includeHistory: boolean): Promise<EmploymentGraph>
  identifyNetworkGaps(): Promise<NetworkGap[]>
  suggestNetworkingOpportunities(): Promise<NetworkingOpportunity[]>
  analyzeRelationshipStrength(contactId: string): Promise<RelationshipStrength>
}

interface NetworkGraphOptions {
  includeHistoricalEmployment: boolean
  filterByCompany?: string[]
  filterByTags?: string[]
  maxNodes?: number
}

interface NetworkGraph {
  nodes: NetworkNode[]
  edges: NetworkEdge[]
  clusters: CompanyCluster[]
}

interface NetworkNode {
  id: string
  name: string
  company: string
  jobTitle: string
  connectionStrength: number
  lastInteraction: Date
}

interface EmploymentGraph {
  companies: Company[]
  employmentConnections: EmploymentConnection[]
  currentEmployments: Employment[]
  historicalEmployments: Employment[]
}

interface NetworkingOpportunity {
  type: 'introduction' | 'reconnection' | 'follow_up'
  contacts: string[]
  reason: string
  priority: number
}
```

**Design Rationale**: Separates network analysis from core contact management, enabling sophisticated relationship insights while maintaining performance.

## Data Models

### Core Entities

```sql
-- Contacts table with encrypted fields
CREATE TABLE contacts (
    id TEXT PRIMARY KEY,
    encrypted_data TEXT NOT NULL,
    search_index TEXT, -- Encrypted searchable fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    sync_version INTEGER DEFAULT 1
);

-- Companies for relationship mapping
CREATE TABLE companies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    domain TEXT,
    industry TEXT,
    size TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Employment relationships
CREATE TABLE employments (
    id TEXT PRIMARY KEY,
    contact_id TEXT REFERENCES contacts(id),
    company_id TEXT REFERENCES companies(id),
    job_title TEXT,
    start_date DATE,
    end_date DATE,
    is_current BOOLEAN DEFAULT TRUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Vector embeddings for AI deduplication
CREATE TABLE contact_embeddings (
    contact_id TEXT PRIMARY KEY REFERENCES contacts(id),
    embedding BLOB, -- Serialized vector
    model_version TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Follow-up reminders
CREATE TABLE reminders (
    id TEXT PRIMARY KEY,
    contact_id TEXT REFERENCES contacts(id),
    reminder_date DATETIME,
    message TEXT,
    completed BOOLEAN DEFAULT FALSE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Interaction history
CREATE TABLE interactions (
    id TEXT PRIMARY KEY,
    contact_id TEXT REFERENCES contacts(id),
    type TEXT, -- email, call, meeting, note
    date DATETIME,
    encrypted_content TEXT,
    source TEXT, -- manual, email_import, calendar_import
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Smart lists for saved searches
CREATE TABLE smart_lists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    criteria TEXT, -- JSON serialized FilterCriteria
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- LinkedIn enrichment data
CREATE TABLE linkedin_profiles (
    id TEXT PRIMARY KEY,
    contact_id TEXT REFERENCES contacts(id),
    profile_url TEXT,
    headline TEXT,
    location TEXT,
    encrypted_data TEXT, -- Education, experience, etc.
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Import/export history
CREATE TABLE import_exports (
    id TEXT PRIMARY KEY,
    type TEXT, -- 'import' or 'export'
    format TEXT, -- 'csv', 'json', etc.
    file_name TEXT,
    records_processed INTEGER,
    errors_count INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- User preferences and settings
CREATE TABLE user_settings (
    key TEXT PRIMARY KEY,
    encrypted_value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Design Rationale**: Normalized schema with encrypted sensitive data, separate tables for relationships and AI features, optimized for both privacy and performance.

## Error Handling

### Error Categories and Strategies

1. **Encryption Errors**
   - Strategy: Graceful degradation with user notification
   - Recovery: Prompt for re-authentication or key recovery
   - Logging: Error codes only, no sensitive data

2. **Sync Conflicts**
   - Strategy: Present user with merge options
   - Recovery: Allow manual resolution with rollback capability
   - Logging: Conflict metadata for debugging

3. **AI Service Failures**
   - Strategy: Fall back to basic string matching for deduplication
   - Recovery: Retry with exponential backoff
   - Logging: Service availability and performance metrics

4. **Data Corruption**
   - Strategy: Automatic backup restoration
   - Recovery: Incremental data recovery from sync history
   - Logging: Integrity check results and recovery actions

### Error Handling Implementation

```typescript
interface ErrorHandler {
  handleEncryptionError(error: CryptoError): Promise<RecoveryAction>
  handleSyncConflict(conflict: DataConflict): Promise<Resolution>
  handleAIServiceFailure(service: string, error: Error): Promise<FallbackStrategy>
  handleDataCorruption(corruption: CorruptionReport): Promise<RecoveryPlan>
}

enum RecoveryAction {
  RETRY_WITH_REAUTH = 'retry_with_reauth',
  FALLBACK_TO_LOCAL = 'fallback_to_local',
  PROMPT_USER_DECISION = 'prompt_user_decision',
  RESTORE_FROM_BACKUP = 'restore_from_backup'
}
```

## Testing Strategy

### Testing Pyramid

1. **Unit Tests (70%)**
   - All service methods with mocked dependencies
   - Encryption/decryption operations
   - Data validation and sanitization
   - AI embedding generation and matching

2. **Integration Tests (20%)**
   - Database operations with real SQLite
   - Cross-service communication
   - Sync conflict resolution
   - Import/export workflows

3. **End-to-End Tests (10%)**
   - Complete user workflows
   - Cross-platform sync scenarios
   - Performance under load
   - Security penetration testing

### Security Testing

- **Encryption Validation**: Verify AES-256 implementation
- **Key Management**: Test key derivation and storage
- **Data Leakage**: Ensure no plaintext in logs or memory dumps
- **Authentication**: Biometric and password-based auth flows
- **Sync Security**: End-to-end encryption validation

### Performance Testing

- **Database Performance**: Query optimization with large datasets
- **AI Processing**: Embedding generation and similarity search
- **Sync Performance**: Large dataset synchronization
- **Memory Usage**: Encryption overhead and memory leaks
- **Cross-Platform**: Performance consistency across platforms

### Test Data Management

```typescript
interface TestDataFactory {
  createTestContact(overrides?: Partial<ContactData>): ContactData
  createTestCompany(overrides?: Partial<Company>): Company
  generateLargeDataset(size: number): ContactData[]
  createSyncConflictScenario(): DataConflict[]
}
```

**Design Rationale**: Comprehensive testing strategy ensures reliability, security, and performance across all supported platforms while maintaining privacy requirements.

## Security Considerations

### Data Protection
- AES-256-GCM encryption for all sensitive data
- PBKDF2 key derivation with high iteration count
- Secure key storage using platform keychain services
- Memory protection for decrypted data

### Authentication
- Multi-factor authentication support
- Biometric authentication integration
- Session management with automatic timeout
- Secure password requirements and validation

### Network Security
- TLS 1.3 for all network communications
- Certificate pinning for cloud sync endpoints
- End-to-end encryption for synchronized data
- No sensitive data in network logs

### Privacy Protection
- Local-first architecture minimizes data exposure
- Optional cloud sync with user consent
- No telemetry or analytics without explicit permission
- GDPR and CCPA compliance by design