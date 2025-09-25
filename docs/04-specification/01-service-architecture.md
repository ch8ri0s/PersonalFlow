# PersonalFlow CRM - Knowledge Graph Service Architecture

## Overview

PersonalFlow CRM adopts a **Knowledge Graph-first architecture** with only **7 core services** managing all functionality. This represents a 96% reduction from the previous 188+ services, achieving unprecedented simplicity while maintaining full feature capability.

---

## Knowledge Graph Architecture Principles

### **Core Principles**
1. **Everything is an Entity** - All data types are entities in the graph
2. **Unified Service Layer** - 7 services handle all operations
3. **Type-Safe Operations** - TypeScript discriminated unions maintain type safety
4. **Single Source of Truth** - 3 database tables only
5. **Graph-Native Operations** - Relationships are first-class citizens

### **Service Categories**
- **Entity Management**: EntityService for all CRUD operations
- **Relationship Management**: RelationshipService for all connections
- **Search & Discovery**: SearchService for unified search
- **Intelligence**: IntelligenceService for AI/ML features
- **Workflows**: WorkflowService for business logic
- **Configuration**: SettingsService for all settings
- **User Management**: UserService for authentication/authorization

---

## The 7 Core Services

### **1. EntityService**
Handles ALL entity CRUD operations regardless of type (Contact, Company, Email, Phone, Meeting, etc.)

```typescript
export class EntityService extends BaseService {
  // Universal CRUD operations
  async createEntity(type: EntityType, data: any): Promise<ServiceResult<Entity>>
  async getEntity(id: string): Promise<ServiceResult<Entity>>
  async updateEntity(id: string, updates: any): Promise<ServiceResult<Entity>>
  async deleteEntity(id: string): Promise<ServiceResult<boolean>>
  async searchEntities(query: EntityQuery): Promise<ServiceResult<Entity[]>>

  // Bulk operations
  async createBatch(entities: CreateEntityRequest[]): Promise<ServiceResult<Entity[]>>
  async updateBatch(updates: UpdateEntityRequest[]): Promise<ServiceResult<Entity[]>>
  async deleteBatch(ids: string[]): Promise<ServiceResult<number>>

  // Type-specific helpers (internal type safety)
  async createContact(data: ContactData): Promise<ServiceResult<Entity>>
  async createCompany(data: CompanyData): Promise<ServiceResult<Entity>>
  async createEmail(address: string): Promise<ServiceResult<Entity>>
  async createPhone(number: string): Promise<ServiceResult<Entity>>
  async createMeeting(data: MeetingData): Promise<ServiceResult<Entity>>
  async createSetting(key: string, value: any): Promise<ServiceResult<Entity>>

  // Validation
  async validateEntity(type: EntityType, data: any): Promise<ServiceResult<boolean>>
  async normalizeEntityData(type: EntityType, data: any): Promise<any>
}
```

### **2. RelationshipService**
Manages ALL relationships between entities

```typescript
export class RelationshipService extends BaseService {
  // Core relationship operations
  async createRelation(from: string, to: string, type: RelationType, properties?: any): Promise<ServiceResult<Relation>>
  async getRelation(id: string): Promise<ServiceResult<Relation>>
  async updateRelation(id: string, updates: any): Promise<ServiceResult<Relation>>
  async deleteRelation(id: string): Promise<ServiceResult<boolean>>

  // Graph traversal
  async getRelatedEntities(entityId: string, relationType?: RelationType): Promise<ServiceResult<Entity[]>>
  async findPath(fromId: string, toId: string, maxHops?: number): Promise<ServiceResult<Path[]>>
  async getEntityNetwork(entityId: string, depth: number): Promise<ServiceResult<NetworkGraph>>

  // Contact methods (specialized relationships)
  async addEmailToContact(contactId: string, email: string, type: EmailType): Promise<ServiceResult<Relation>>
  async addPhoneToContact(contactId: string, phone: string, type: PhoneType): Promise<ServiceResult<Relation>>
  async setPrimaryContactMethod(contactId: string, methodId: string): Promise<ServiceResult<void>>
  async getContactMethods(contactId: string): Promise<ServiceResult<ContactMethods>>

  // Employment relationships
  async linkContactToCompany(contactId: string, companyId: string, role: string): Promise<ServiceResult<Relation>>
  async updateEmployment(relationId: string, updates: EmploymentUpdate): Promise<ServiceResult<Relation>>
  async getCompanyEmployees(companyId: string): Promise<ServiceResult<Entity[]>>

  // Meeting participants
  async addParticipantToMeeting(meetingId: string, participantId: string): Promise<ServiceResult<Relation>>
  async getMeetingParticipants(meetingId: string): Promise<ServiceResult<Entity[]>>

  // Tags
  async tagEntity(entityId: string, tagId: string): Promise<ServiceResult<Relation>>
  async getEntityTags(entityId: string): Promise<ServiceResult<Entity[]>>
}
```

### **3. SearchService**
Unified search across all entities with semantic and graph capabilities

```typescript
export class SearchService extends BaseService {
  // Text search
  async searchByName(query: string, entityType?: EntityType): Promise<ServiceResult<Entity[]>>
  async searchByProperties(filters: PropertyFilter[]): Promise<ServiceResult<Entity[]>>

  // Semantic search (vector-based)
  async semanticSearch(query: string, limit?: number): Promise<ServiceResult<SearchResult>>
  async findSimilarEntities(entityId: string, limit?: number): Promise<ServiceResult<Entity[]>>

  // Contact method search
  async findByEmail(email: string): Promise<ServiceResult<Entity[]>>
  async findByPhone(phone: string): Promise<ServiceResult<Entity[]>>
  async findByDomain(domain: string): Promise<ServiceResult<Entity[]>>

  // Duplicate detection
  async findDuplicateContacts(contact: ContactData): Promise<ServiceResult<DuplicateResult>>
  async findDuplicateCompanies(company: CompanyData): Promise<ServiceResult<DuplicateResult>>
  async findDuplicateEmails(): Promise<ServiceResult<EmailDuplicate[]>>

  // Advanced search
  async graphSearch(pattern: GraphPattern): Promise<ServiceResult<Entity[]>>
  async searchWithRelationships(query: SearchQuery): Promise<ServiceResult<EnhancedResult>>
  async searchMeetingsByDate(dateRange: DateRange): Promise<ServiceResult<Entity[]>>
}
```

### **4. IntelligenceService**
AI/ML features, observations, and insights

```typescript
export class IntelligenceService extends BaseService {
  // Observations (facts about entities)
  async addObservation(entityId: string, observation: ObservationData): Promise<ServiceResult<Observation>>
  async getObservations(entityId: string): Promise<ServiceResult<Observation[]>>
  async updateObservation(id: string, updates: any): Promise<ServiceResult<Observation>>

  // Insights and patterns
  async generateInsights(entityId: string): Promise<ServiceResult<Insight[]>>
  async detectPatterns(entityIds: string[]): Promise<ServiceResult<Pattern[]>>
  async predictNextInteraction(contactId: string): Promise<ServiceResult<Prediction>>

  // Relationship discovery
  async inferRelationships(entityId: string): Promise<ServiceResult<InferredRelation[]>>
  async suggestConnections(contactId: string): Promise<ServiceResult<ConnectionSuggestion[]>>
  async identifyInfluencers(): Promise<ServiceResult<Entity[]>>

  // Company intelligence
  async extractCompanyFromContact(contactId: string): Promise<ServiceResult<Entity>>
  async enrichCompanyData(companyId: string): Promise<ServiceResult<EnrichmentResult>>
  async classifyIndustry(companyId: string): Promise<ServiceResult<string>>

  // Contact intelligence
  async enrichContactData(contactId: string): Promise<ServiceResult<EnrichmentResult>>
  async extractSkills(contactId: string): Promise<ServiceResult<string[]>>
  async analyzeCommunicationStyle(contactId: string): Promise<ServiceResult<CommunicationProfile>>

  // Meeting intelligence
  async generateMeetingSummary(meetingId: string): Promise<ServiceResult<string>>
  async extractActionItems(meetingId: string): Promise<ServiceResult<ActionItem[]>>
}
```

### **5. WorkflowService**
High-level business workflows orchestrating multiple services

```typescript
export class WorkflowService extends BaseService {
  // Contact workflows
  async createContactWithCompany(data: ContactWithCompanyData): Promise<ServiceResult<WorkflowResult>>
  async createContactWithMethods(data: ContactWithMethodsData): Promise<ServiceResult<WorkflowResult>>
  async mergeContacts(primaryId: string, duplicateIds: string[]): Promise<ServiceResult<Entity>>

  // Company workflows
  async createCompanyWithEmployees(data: CompanyWithEmployeesData): Promise<ServiceResult<WorkflowResult>>
  async mergeCompanies(primaryId: string, duplicateIds: string[]): Promise<ServiceResult<Entity>>
  async transferEmployees(fromCompanyId: string, toCompanyId: string): Promise<ServiceResult<number>>

  // Meeting workflows
  async scheduleMeeting(data: MeetingScheduleData): Promise<ServiceResult<Entity>>
  async addVideoConferenceDetails(meetingId: string, platform: string, details: any): Promise<ServiceResult<void>>
  async sendMeetingInvites(meetingId: string): Promise<ServiceResult<number>>

  // Import/Export workflows
  async importContactsCSV(csvData: string): Promise<ServiceResult<ImportResult>>
  async exportEntities(entityType: EntityType, format: ExportFormat): Promise<ServiceResult<string>>
  async bulkImport(data: BulkImportData): Promise<ServiceResult<BulkResult>>

  // Deduplication workflows
  async runDeduplication(entityType: EntityType): Promise<ServiceResult<DeduplicationResult>>
  async reviewDuplicates(duplicates: DuplicateSet[]): Promise<ServiceResult<ReviewResult>>
}
```

### **6. SettingsService**
All configuration, preferences, and consents as entities

```typescript
export class SettingsService extends BaseService {
  // User settings
  async getUserSettings(userId: string): Promise<ServiceResult<UserSettings>>
  async updateUserSetting(userId: string, key: string, value: any): Promise<ServiceResult<void>>
  async resetUserSettings(userId: string): Promise<ServiceResult<void>>

  // Global settings
  async getGlobalSettings(): Promise<ServiceResult<GlobalSettings>>
  async updateGlobalSetting(key: string, value: any): Promise<ServiceResult<void>>

  // Preferences (complex settings)
  async getUserPreferences(userId: string, category: string): Promise<ServiceResult<Preference>>
  async updateUserPreferences(userId: string, category: string, prefs: any): Promise<ServiceResult<void>>

  // Privacy and consent
  async recordConsent(userId: string, consent: ConsentData): Promise<ServiceResult<Entity>>
  async getActiveConsents(userId: string): Promise<ServiceResult<Consent[]>>
  async withdrawConsent(userId: string, consentId: string): Promise<ServiceResult<void>>

  // Feature flags
  async getFeatureFlags(userId?: string): Promise<ServiceResult<FeatureFlags>>
  async setFeatureFlag(flag: string, enabled: boolean): Promise<ServiceResult<void>>

  // Integration settings
  async saveIntegrationCredentials(service: string, credentials: any): Promise<ServiceResult<void>>
  async getIntegrationSettings(service: string): Promise<ServiceResult<IntegrationSettings>>
}
```

### **7. UserService**
Authentication, authorization, and user management

```typescript
export class UserService extends BaseService {
  // User management
  async createUser(userData: UserData): Promise<ServiceResult<Entity>>
  async getUser(userId: string): Promise<ServiceResult<Entity>>
  async updateUser(userId: string, updates: UserUpdate): Promise<ServiceResult<Entity>>
  async deleteUser(userId: string): Promise<ServiceResult<void>>

  // Authentication
  async authenticate(email: string, password: string): Promise<ServiceResult<AuthResult>>
  async createSession(userId: string): Promise<ServiceResult<Session>>
  async validateSession(sessionId: string): Promise<ServiceResult<boolean>>
  async logout(sessionId: string): Promise<ServiceResult<void>>

  // Biometric auth
  async setupBiometric(userId: string): Promise<ServiceResult<void>>
  async authenticateWithBiometric(): Promise<ServiceResult<AuthResult>>

  // Authorization
  async getUserPermissions(userId: string): Promise<ServiceResult<Permission[]>>
  async checkPermission(userId: string, permission: string): Promise<ServiceResult<boolean>>
  async grantPermission(userId: string, permission: string): Promise<ServiceResult<void>>

  // Password management
  async changePassword(userId: string, oldPassword: string, newPassword: string): Promise<ServiceResult<void>>
  async resetPassword(email: string): Promise<ServiceResult<void>>
  async updateMasterKey(userId: string, newKey: string): Promise<ServiceResult<void>>
}
```

---

## Service Initialization Order

Services must be initialized in dependency order:

```typescript
1. DatabaseService (if using traditional DB alongside KG)
2. EntityService (core CRUD)
3. RelationshipService (depends on EntityService)
4. SearchService (depends on Entity and Relationship)
5. IntelligenceService (depends on all above)
6. SettingsService (depends on EntityService)
7. UserService (depends on EntityService)
8. WorkflowService (depends on all above)
```

---

## IPC Handler Mapping

Each service maps to a unified IPC handler:

```typescript
// entityHandlers.ts
'entity:create' → EntityService.createEntity()
'entity:get' → EntityService.getEntity()
'entity:update' → EntityService.updateEntity()
'entity:delete' → EntityService.deleteEntity()
'entity:search' → EntityService.searchEntities()

// relationHandlers.ts
'relation:create' → RelationshipService.createRelation()
'relation:traverse' → RelationshipService.findPath()
'relation:network' → RelationshipService.getEntityNetwork()

// searchHandlers.ts
'search:semantic' → SearchService.semanticSearch()
'search:duplicates' → SearchService.findDuplicates()
'search:by-email' → SearchService.findByEmail()

// workflowHandlers.ts
'workflow:create-contact' → WorkflowService.createContactWithCompany()
'workflow:merge-entities' → WorkflowService.mergeContacts()
'workflow:import-csv' → WorkflowService.importContactsCSV()

// settingsHandlers.ts
'settings:get' → SettingsService.getUserSettings()
'settings:update' → SettingsService.updateUserSetting()
'settings:consent' → SettingsService.recordConsent()

// userHandlers.ts
'user:auth' → UserService.authenticate()
'user:create' → UserService.createUser()
'user:session' → UserService.createSession()

// intelligenceHandlers.ts
'ai:enrich' → IntelligenceService.enrichContactData()
'ai:suggest' → IntelligenceService.suggestConnections()
'ai:observe' → IntelligenceService.addObservation()
```

---

## Benefits of This Architecture

### **Simplicity**
- 7 services vs 188+ (96% reduction)
- 7 IPC handlers vs 45+ (85% reduction)
- Clear mental model

### **Flexibility**
- New entity types without new services
- Dynamic properties via JSONB
- Graph traversal for any relationship

### **Performance**
- Optimized graph queries
- Materialized views for hot paths
- Caching at service layer

### **Maintainability**
- Single place for each operation
- Consistent patterns throughout
- Easy to test and debug

### **Scalability**
- Services can be distributed
- Graph naturally scales
- Horizontal scaling possible

---

## Migration Strategy

1. **Implement new services** alongside existing ones
2. **Create adapter layer** for backward compatibility
3. **Migrate operations** progressively
4. **Remove old services** after validation
5. **Clean up codebase**

---

_This architecture represents the future of PersonalFlow CRM: simple, powerful, and infinitely extensible through the Knowledge Graph._