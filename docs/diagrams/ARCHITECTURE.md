# PersonalFlow Architecture Diagrams

Interactive architecture diagrams for the PersonalFlow Knowledge Graph CRM system.

## Table of Contents

1. [System Overview](#system-overview)
2. [Knowledge Graph Schema](#knowledge-graph-schema)
3. [Service Layer Architecture](#service-layer-architecture)
4. [IPC Communication Flow](#ipc-communication-flow)
5. [Data Flow & Transformations](#data-flow--transformations)
6. [Entity Type Hierarchy](#entity-type-hierarchy)
7. [Repository Pattern](#repository-pattern)
8. [AI/LLM Pipeline](#aillm-pipeline)

---

## System Overview

High-level architecture showing Electron main/renderer split with Knowledge Graph backend.

```mermaid
graph TB
    subgraph "Electron Renderer (Frontend)"
        UI[React UI Components]
        Hooks[Custom Hooks]
        UDS[UnifiedDataService]
        Preload[Preload API]
    end

    subgraph "IPC Bridge"
        IPC[IPC Handlers<br/>7 Unified Handlers]
    end

    subgraph "Electron Main (Backend)"
        subgraph "Core Services (7)"
            ES[EntityService]
            RS[RelationshipService]
            SS[SearchService]
            IS[IntelligenceService]
            STS[SettingsService]
            US[UserService]
            OS[ObservationService]
        end

        subgraph "Workflow Services (SOLID)"
            CWS[ContactWorkflowService]
            EMS[EntityMergeService]
            BIS[BulkImportService]
            WES[WorkflowExecutionService]
        end

        subgraph "Repository Layer"
            ER[EntityRepository]
            RR[RelationRepository]
            OR[ObservationRepository]
            RM[RepositoryManager]
        end

        subgraph "AI/LLM Services"
            TS[TransformersService]
            HPS[HTMLParserService]
            SOV[StructuredOutputValidator]
        end
    end

    subgraph "Data Layer"
        SQLite[(SQLite Database<br/>3 Tables)]
    end

    UI --> Hooks
    Hooks --> UDS
    UDS --> Preload
    Preload -.IPC.-> IPC

    IPC --> ES
    IPC --> RS
    IPC --> SS
    IPC --> IS

    ES --> ER
    RS --> RR
    SS --> ER
    SS --> RR
    IS --> TS
    IS --> HPS

    CWS --> ES
    CWS --> RS
    EMS --> ES
    BIS --> ES

    ER --> RM
    RR --> RM
    OR --> RM
    RM --> SQLite

    classDef frontend fill:#e1f5ff,stroke:#0288d1,stroke-width:2px
    classDef backend fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    classDef data fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    classDef ai fill:#fce4ec,stroke:#c2185b,stroke-width:2px

    class UI,Hooks,UDS,Preload frontend
    class ES,RS,SS,IS,STS,US,OS,CWS,EMS,BIS,WES backend
    class ER,RR,OR,RM,SQLite data
    class TS,HPS,SOV ai
```

---

## Knowledge Graph Schema

The three-table Knowledge Graph schema that powers everything.

```mermaid
erDiagram
    ENTITIES ||--o{ RELATIONS : "from_entity"
    ENTITIES ||--o{ RELATIONS : "to_entity"
    ENTITIES ||--o{ OBSERVATIONS : "entity"

    ENTITIES {
        string id PK "UUID"
        string type "Contact|Company|Email|Phone|etc"
        string name "Display name"
        json properties "snake_case fields"
        float confidence "0.0-1.0"
        buffer embedding "Vector for similarity"
        int is_current "Soft delete flag"
        datetime created_at
        datetime updated_at
    }

    RELATIONS {
        string id PK "UUID"
        string from_entity_id FK
        string to_entity_id FK
        string relation_type "has_email|works_at|etc"
        json properties "Relation metadata"
        float confidence "0.0-1.0"
        int is_current "Soft delete flag"
        datetime created_at
        datetime updated_at
    }

    OBSERVATIONS {
        string id PK "UUID"
        string entity_id FK
        string observation_type "note|activity|etc"
        text content
        json metadata
        datetime observed_at
        datetime created_at
    }
```

---

## Service Layer Architecture

The 7 core services + 4 workflow services following SOLID principles.

```mermaid
graph TB
    subgraph "Core Services Layer"
        subgraph "Entity Management"
            ES[EntityService<br/>─────────<br/>CRUD for all entity types<br/>Validation & type checking<br/>Embedding generation<br/>Batch operations]
        end

        subgraph "Relationships"
            RS[RelationshipService<br/>─────────<br/>Create relations<br/>Graph traversal<br/>Network analysis<br/>Relationship queries]
        end

        subgraph "Search & Discovery"
            SS[SearchService<br/>─────────<br/>Semantic search<br/>Duplicate detection<br/>Multi-field queries<br/>Vector similarity]
        end

        subgraph "AI & Intelligence"
            IS[IntelligenceService<br/>─────────<br/>Entity extraction<br/>HTML parsing<br/>Deduplication AI<br/>Enrichment]
        end

        subgraph "Configuration"
            STS[SettingsService<br/>─────────<br/>User settings<br/>Preferences<br/>Consent management<br/>KG-based config]
        end

        subgraph "User Management"
            US[UserService<br/>─────────<br/>User entities<br/>Authentication<br/>Permissions<br/>User context]
        end

        subgraph "Activity Tracking"
            OS[ObservationService<br/>─────────<br/>Notes & activities<br/>Timeline events<br/>Audit trail<br/>Entity history]
        end
    end

    subgraph "Workflow Services Layer (SOLID)"
        CWS[ContactWorkflowService<br/>─────────<br/>Contact creation flows<br/>Relationship setup<br/>Validation pipelines]

        EMS[EntityMergeService<br/>─────────<br/>Deduplication<br/>Merge strategies<br/>Conflict resolution]

        BIS[BulkImportService<br/>─────────<br/>Large-scale imports<br/>Progress tracking<br/>Validation & rollback]

        WES[WorkflowExecutionService<br/>─────────<br/>Generic workflows<br/>State management<br/>Cancellation]
    end

    subgraph "Repository Layer"
        ER[EntityRepository]
        RR[RelationRepository]
        OR[ObservationRepository]
    end

    ES --> ER
    RS --> RR
    OS --> OR
    SS --> ER
    SS --> RR
    IS --> ER

    CWS --> ES
    CWS --> RS
    EMS --> ES
    EMS --> SS
    BIS --> ES

    classDef core fill:#e3f2fd,stroke:#1976d2,stroke-width:2px
    classDef workflow fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    classDef repo fill:#f1f8e9,stroke:#689f38,stroke-width:2px

    class ES,RS,SS,IS,STS,US,OS core
    class CWS,EMS,BIS,WES workflow
    class ER,RR,OR repo
```

---

## IPC Communication Flow

Unified IPC handlers with validation and error handling.

```mermaid
sequenceDiagram
    participant UI as React Component
    participant Hook as Custom Hook
    participant UDS as UnifiedDataService
    participant Preload as Preload API
    participant IPC as IPC Handler
    participant Validator as Zod Validator
    participant Service as Core Service
    participant Repo as Repository
    participant DB as SQLite

    UI->>Hook: User action
    Hook->>UDS: Call unified API
    UDS->>Preload: window.kg.entity.create()

    Preload->>IPC: ipcRenderer.invoke('entity:create')

    Note over IPC,Validator: Request Validation
    IPC->>Validator: Validate request schema
    Validator-->>IPC: Validated data

    IPC->>Service: Service method call

    Note over Service,Repo: Business Logic
    Service->>Service: Validate entity type
    Service->>Service: Generate embedding
    Service->>Repo: Repository CRUD

    Repo->>DB: SQL query (snake_case)
    DB-->>Repo: Raw result

    Repo-->>Service: Typed entity
    Service-->>IPC: ServiceResult<Entity>

    Note over IPC,Preload: Response Transformation
    IPC->>IPC: Transform to camelCase
    IPC-->>Preload: IPC response

    Preload-->>UDS: Parsed result
    UDS-->>Hook: Domain object
    Hook-->>UI: Update state
```

---

## Data Flow & Transformations

Naming convention transformation from backend (snake_case) to frontend (camelCase).

```mermaid
graph LR
    subgraph "Database Layer"
        DB[(SQLite<br/>snake_case)]
    end

    subgraph "Backend Services"
        Repo[Repository<br/>snake_case]
        Service[Service<br/>snake_case]
    end

    subgraph "Transformation Layer"
        Trans[Transformer<br/>━━━━━━━━<br/>entityToContact<br/>snake_case → camelCase]
    end

    subgraph "IPC Boundary"
        Handler[IPC Handler<br/>camelCase output]
    end

    subgraph "Frontend"
        Preload[Preload API<br/>camelCase]
        UI[React UI<br/>camelCase]
    end

    DB -->|"first_name<br/>last_name<br/>job_title"| Repo
    Repo -->|"entity.properties<br/>{first_name, ...}"| Service
    Service -->|"Entity object<br/>snake_case"| Trans
    Trans -->|"Contact object<br/>camelCase"| Handler
    Handler -->|"IPC response<br/>{firstName, ...}"| Preload
    Preload -->|"Domain types<br/>camelCase"| UI

    style DB fill:#f1f8e9,stroke:#689f38
    style Trans fill:#fff3e0,stroke:#f57c00,stroke-width:3px
    style UI fill:#e1f5ff,stroke:#0288d1
```

**Example Transformation:**

```typescript
// Backend (snake_case)
const entity = {
  id: 'contact-123',
  type: 'Contact',
  properties: {
    first_name: 'John',
    last_name: 'Doe',
    job_title: 'Engineer',
    company_id: 'comp-456'
  }
}

// ↓ Transformer Layer ↓

// Frontend (camelCase)
const contact = {
  id: 'contact-123',
  firstName: 'John',
  lastName: 'Doe',
  jobTitle: 'Engineer',
  companyId: 'comp-456'
}
```

---

## Entity Type Hierarchy

All entity types in the Knowledge Graph system.

```mermaid
graph TB
    Root[Entity<br/>Base Type]

    subgraph "Core Entities"
        User[User]
        Contact[Contact]
        Company[Company]
        Tag[Tag]
    end

    subgraph "Contact Methods"
        Email[Email]
        Phone[Phone]
        Social[SocialProfile]
        Address[Address]
    end

    subgraph "Interactions"
        Meeting[Meeting]
        Call[Call]
        Note[Note]
        Activity[Activity]
    end

    subgraph "Configuration"
        Setting[Setting]
        Preference[Preference]
        Consent[Consent]
        Integration[Integration]
    end

    subgraph "Platform"
        Video[VideoConferencePlatform]
        EmailProvider[EmailProvider]
    end

    Root --> User
    Root --> Contact
    Root --> Company
    Root --> Tag

    Root --> Email
    Root --> Phone
    Root --> Social
    Root --> Address

    Root --> Meeting
    Root --> Call
    Root --> Note
    Root --> Activity

    Root --> Setting
    Root --> Preference
    Root --> Consent
    Root --> Integration

    Root --> Video
    Root --> EmailProvider

    classDef core fill:#e3f2fd,stroke:#1976d2,stroke-width:2px
    classDef contact fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    classDef interaction fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
    classDef config fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    classDef platform fill:#fce4ec,stroke:#c2185b,stroke-width:2px

    class User,Contact,Company,Tag core
    class Email,Phone,Social,Address contact
    class Meeting,Call,Note,Activity interaction
    class Setting,Preference,Consent,Integration config
    class Video,EmailProvider platform
```

**Common Relationship Types:**

```mermaid
graph LR
    Contact -->|has_email| Email
    Contact -->|has_phone| Phone
    Contact -->|works_at| Company
    Contact -->|has_tag| Tag
    Contact -->|participated_in| Meeting
    Company -->|has_domain| Domain
    Meeting -->|uses_platform| Video
    User -->|has_setting| Setting
    User -->|has_preference| Preference
```

---

## Repository Pattern

Database abstraction layer with prepared statement caching.

```mermaid
graph TB
    subgraph "Service Layer"
        ES[EntityService]
        RS[RelationshipService]
    end

    subgraph "Repository Manager"
        RM[RepositoryManager<br/>─────────<br/>Dependency Injection<br/>Repository Factory<br/>Transaction Management]
    end

    subgraph "Repository Interfaces"
        IRepo[IRepository&lt;T&gt;<br/>─────────<br/>create()<br/>findById()<br/>update()<br/>delete()<br/>findAll()]

        IEntityRepo[IEntityRepository<br/>─────────<br/>findByType()<br/>findSimilar()<br/>updateEmbedding()]

        IRelRepo[IRelationRepository<br/>─────────<br/>findByEntity()<br/>findByType()<br/>traverse()]
    end

    subgraph "Base Repository"
        Base[BaseRepository&lt;T&gt;<br/>─────────<br/>executeQuery()<br/>executeStatement()<br/>buildWhereClause()<br/>Statement Caching]
    end

    subgraph "Concrete Repositories"
        ER[EntityRepository<br/>─────────<br/>Type-specific queries<br/>Vector operations<br/>Batch operations]

        RR[RelationRepository<br/>─────────<br/>Graph traversal<br/>Network queries<br/>Relationship CRUD]
    end

    subgraph "Database Service"
        DB[DatabaseService<br/>─────────<br/>SQLite connection<br/>Transaction support<br/>Query execution]
    end

    ES --> RM
    RS --> RM

    RM --> ER
    RM --> RR

    IRepo -.implements.- Base
    IEntityRepo -.extends.- IRepo
    IRelRepo -.extends.- IRepo

    Base <|-- ER
    Base <|-- RR

    IEntityRepo -.implements.- ER
    IRelRepo -.implements.- RR

    ER --> DB
    RR --> DB

    classDef service fill:#e3f2fd,stroke:#1976d2,stroke-width:2px
    classDef interface fill:#fff3e0,stroke:#f57c00,stroke-width:2px,stroke-dasharray: 5 5
    classDef repo fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    classDef db fill:#fce4ec,stroke:#c2185b,stroke-width:2px

    class ES,RS service
    class IRepo,IEntityRepo,IRelRepo interface
    class Base,ER,RR,RM repo
    class DB db
```

**Key Benefits:**

- ✅ Database abstraction (easy to mock for testing)
- ✅ Prepared statement caching (performance)
- ✅ Type safety (strongly typed CRUD operations)
- ✅ Consistency (unified patterns across all data access)
- ✅ Transaction support (ACID guarantees)

---

## AI/LLM Pipeline

Local-first AI processing with Transformers.js.

```mermaid
graph TB
    subgraph "Input Sources"
        HTML[HTML Content<br/>LinkedIn, websites]
        Text[Plain Text<br/>User input, notes]
        API[External APIs<br/>Enrichment data]
    end

    subgraph "HTML Processing"
        HPS[HTMLParserService<br/>─────────<br/>Clean & extract content<br/>LinkedIn profile parsing<br/>Company page parsing<br/>Remove ads/scripts]
    end

    subgraph "LLM Processing"
        TS[TransformersService<br/>─────────<br/>Flan-T5-base (580M)<br/>all-MiniLM-L6-v2<br/>Local inference only]

        subgraph "LLM Operations"
            Emb[Generate Embeddings<br/>384 dimensions]
            Ext[Extract Entities<br/>Structured output]
            Dup[Analyze Duplicates<br/>Confidence scoring]
        end
    end

    subgraph "Validation & Parsing"
        SOV[StructuredOutputValidator<br/>─────────<br/>Zod schema validation<br/>JSON parsing<br/>Type checking<br/>Error handling]
    end

    subgraph "Intelligence Service"
        IS[IntelligenceService<br/>─────────<br/>Orchestrates pipeline<br/>Entity enrichment<br/>Deduplication workflow]
    end

    subgraph "Entity Storage"
        ES[EntityService<br/>Store validated entities]
        SS[SearchService<br/>Semantic search]
    end

    HTML --> HPS
    Text --> TS
    API --> IS

    HPS --> TS

    TS --> Emb
    TS --> Ext
    TS --> Dup

    Emb --> SOV
    Ext --> SOV
    Dup --> SOV

    SOV --> IS

    IS --> ES
    IS --> SS

    classDef input fill:#e1f5ff,stroke:#0288d1,stroke-width:2px
    classDef llm fill:#fce4ec,stroke:#c2185b,stroke-width:2px
    classDef validate fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    classDef service fill:#e3f2fd,stroke:#1976d2,stroke-width:2px

    class HTML,Text,API input
    class HPS,TS,Emb,Ext,Dup llm
    class SOV validate
    class IS,ES,SS service
```

**AI Capabilities:**

1. **Entity Extraction**: Extract Contact, Company, Email, Phone from text/HTML
2. **Semantic Search**: Vector similarity for finding related entities
3. **Deduplication**: AI-powered duplicate detection with confidence scores
4. **Enrichment**: Enhance entity data from parsed HTML content
5. **Privacy-First**: All processing happens locally (no cloud APIs)

**Models Used:**

- `Xenova/flan-t5-base` (580M params) - Text generation & entity extraction
- `Xenova/all-MiniLM-L6-v2` (384 dims) - Embeddings for similarity search

---

## Usage Examples

### Creating a Contact with Relationships

```typescript
// 1. Create contact entity
const contact = await entityService.createEntity('Contact', {
  first_name: 'John',
  last_name: 'Doe',
  bio: 'Software engineer at Acme Corp'
});

// 2. Create email entity
const email = await entityService.createEntity('Email', {
  address: 'john@acme.com'
});

// 3. Link contact to email
await relationshipService.createRelation(
  contact.id,
  email.id,
  'has_email',
  { is_primary: true }
);

// 4. Find or create company
const company = await searchService.findOrCreateCompany({
  name: 'Acme Corp',
  domain: 'acme.com'
});

// 5. Link contact to company
await relationshipService.createRelation(
  contact.id,
  company.id,
  'works_at',
  { job_title: 'Software Engineer' }
);
```

### Semantic Search for Duplicates

```typescript
// Find similar contacts using AI
const duplicates = await searchService.semanticSearch(
  'John Doe software engineer',
  { type: 'Contact', threshold: 0.8 }
);

// Analyze with LLM for high-confidence matches
const analysis = await intelligenceService.analyzeForDuplication(
  contact1,
  contact2
);

if (analysis.confidence > 0.9) {
  // Merge duplicates
  await entityMergeService.mergeEntities({
    primaryId: contact1.id,
    duplicateIds: [contact2.id],
    strategy: 'keep_primary'
  });
}
```

### Extract Entities from LinkedIn

```typescript
// Extract contact from LinkedIn HTML
const result = await intelligenceService.extractEntities({
  html: linkedInProfileHTML,
  url: 'https://linkedin.com/in/johndoe',
  parse_html: true,
  use_llm: true,
  entity_types: ['Contact', 'Company', 'Email']
});

// Result includes validated Contact entity with:
// - name, headline, location
// - experience, education, skills
// - email (if found)
// - current company relationship
```

---

## Performance Optimizations

### 1. LRU Caching (EntityService)

```typescript
// Cache frequently accessed entities
const stats = entityService.getCacheStats();
// { size: 245, hits: 1523, misses: 89, hitRate: 0.945 }
```

### 2. Batch Operations

```typescript
// Batch create with transaction
const result = await entityService.batchCreate([
  { type: 'Contact', data: { first_name: 'John' } },
  { type: 'Contact', data: { first_name: 'Jane' } }
]);
// All-or-nothing transaction with detailed error tracking
```

### 3. Prepared Statement Caching

```typescript
// Automatically cached in BaseRepository
const contacts = await entityRepository.findByType('Contact');
// Subsequent calls use cached prepared statement
```

---

## Next Steps

For implementation details, see:

- [`/docs/04-specification/01-service-architecture.md`](/docs/04-specification/01-service-architecture.md) - Service layer specs
- [`/docs/04-specification/02-data-architecture.md`](/docs/04-specification/02-data-architecture.md) - KG schema details
- [`/docs/05-implementation/`](/docs/05-implementation/) - Implementation guides
- [`/CLAUDE.md`](/CLAUDE.md) - Development patterns and conventions
