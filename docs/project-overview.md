# PersonalFlow CRM -- Project Overview

**Version**: 1.0.5
**License**: MIT
**Platform**: Desktop (Electron) -- macOS, Windows, Linux
**Repository**: [github.com/ch8ri0s/PersonalFlow](https://github.com/ch8ri0s/PersonalFlow)

---

## 1. Executive Summary

PersonalFlow CRM is a privacy-focused desktop application that reimagines customer relationship management through a Knowledge Graph-first architecture. Instead of rigid relational tables, all data -- contacts, companies, emails, meetings, notes, and tags -- is stored as entities and relationships in a flexible graph structure backed by encrypted SQLite. This design eliminates data duplication, enables organic relationship discovery, and allows new entity types to be added without code changes.

The application runs entirely on the user's machine with no cloud dependency. AI capabilities, including entity extraction, semantic search, and duplicate detection, are powered by local models via Transformers.js, ensuring that sensitive business data never leaves the device. For users who require it, optional integration with Ollama, OpenAI, or Anthropic providers is available through a unified AIProviderManager.

PersonalFlow targets privacy-conscious professionals, sales teams, founders, and individuals in regulated industries who need a powerful CRM without surrendering their data to third-party services. The application integrates with Gmail (OAuth2), LinkedIn (profile enrichment), and Apple Contacts (delta sync), providing a connected experience while maintaining local-first principles.

---

## 2. Product Vision

PersonalFlow exists to solve a fundamental tension in modern CRM software: the trade-off between powerful features and data privacy. Traditional CRM platforms require users to upload their entire professional network to remote servers, creating privacy, compliance, and data-sovereignty risks.

**Core principles:**

- **Privacy by default** -- All data is stored locally in an encrypted SQLite database. No telemetry is transmitted without explicit consent.
- **Knowledge Graph flexibility** -- A three-table schema (entities, relations, observations) replaces dozens of rigid relational tables, enabling organic data modeling.
- **Local AI intelligence** -- NLP-powered features (embeddings, entity extraction, duplicate detection) run on-device via Transformers.js.
- **Integration without compromise** -- External services (Gmail, LinkedIn, Apple Contacts) connect through sandboxed connectors; raw data is transformed and stored locally.
- **Cross-platform reach** -- A single Electron-based codebase targets macOS (ARM64 and x64), Windows (x64), and Linux (x64).

For the complete product vision and user personas, see:
- [Product Vision](00-vision/product-vision.md)
- [User Personas](00-vision/personas.md)
- [Epic Map and Roadmap](01-roadmap/epic-map.md)

---

## 3. Architecture Overview

PersonalFlow follows a **Knowledge Graph-first** architecture with a clear separation between the Electron main process (backend), the renderer process (frontend), and an IPC bridge that mediates all communication.

```
+------------------------------------------------------------------+
|                        PersonalFlow CRM                          |
+------------------------------------------------------------------+
|                                                                  |
|  RENDERER PROCESS (React 19)                                     |
|  +------------------------------------------------------------+ |
|  |  Routes (17)    Components (361 TSX)    Hooks (80+)         | |
|  |  Zustand Stores    React Router v7    i18next (EN/FR)       | |
|  |  Radix UI / shadcn/ui    Tailwind CSS v4    XY Flow         | |
|  +------------------------------------------------------------+ |
|                          |                                       |
|                    IPC Bridge (150+ channels)                    |
|                    Factory Pattern + Type Safety                 |
|                          |                                       |
|  MAIN PROCESS (Electron 38 / Node.js)                            |
|  +------------------------------------------------------------+ |
|  |  7 Unified IPC Handlers                                     | |
|  |  (entity, relation, search, workflow, settings, user,       | |
|  |   intelligence)                                             | |
|  +------------------------------------------------------------+ |
|  |  7 Facade Services --> 20+ Specialized Services             | |
|  |  +--------+  +----------+  +--------+  +-----------+       | |
|  |  | Entity |  | Relation |  | Search |  | Intelli-  |       | |
|  |  |Service |  |  Service |  |Service |  |  gence    |       | |
|  |  +--------+  +----------+  +--------+  +-----------+       | |
|  |  +----------+  +--------+  +----------+                    | |
|  |  | Settings |  |  User  |  | Workflow |                    | |
|  |  | Service  |  |Service |  | Service  |                    | |
|  |  +----------+  +--------+  +----------+                    | |
|  +------------------------------------------------------------+ |
|  |  Repository Layer                                           | |
|  |  EntityRepository    RelationRepository    BaseRepository   | |
|  +------------------------------------------------------------+ |
|  |  Knowledge Graph Database (SQLite, encrypted)               | |
|  |  +----------+  +-----------+  +--------------+              | |
|  |  | entities |  | relations |  | observations |              | |
|  |  +----------+  +-----------+  +--------------+              | |
|  |  20+ indexes    Vector embeddings (BLOB)    Migrations (17) | |
|  +------------------------------------------------------------+ |
|  |  AI Provider Manager                                        | |
|  |  Transformers.js (local) --> Ollama --> OpenAI / Anthropic  | |
|  +------------------------------------------------------------+ |
|  |  Integration Connectors                                     | |
|  |  Gmail (OAuth2)    LinkedIn    Apple Contacts (AppleScript) | |
|  +------------------------------------------------------------+ |
|                                                                  |
+------------------------------------------------------------------+
```

### Knowledge Graph Schema

The entire data model rests on three core tables:

| Table          | Purpose                                                  |
|----------------|----------------------------------------------------------|
| `entities`     | All domain objects (Contact, Company, Email, Phone, Note, Tag, MeetingID, Setting, User) |
| `relations`    | Typed edges between entities (has_email, works_at, tagged_with, and 10+ others) |
| `observations` | Timestamped facts and attributes attached to entities    |

This schema supports 9 entity types and 13+ relationship types without requiring table-per-type migrations.

### Service Facade Pattern

Monolithic services were decomposed into thin facades that delegate to specialized services, reducing individual file sizes by 75-85% while preserving backward-compatible APIs:

| Facade Service        | Facade Lines | Specialized Services                                       |
|-----------------------|--------------|------------------------------------------------------------|
| EntityService         | 303          | CRUD, Batch, Query, Cache, Contacts, Validation            |
| RelationshipService   | 362          | CRUD, Helper, Network, Query                               |
| SearchService         | 318          | FullText, Semantic, Duplicate, Network, Entity              |
| IntelligenceService   | 269          | Embedding, Extraction, Inference, Dedup, Insights           |
| SettingsService       | ~300         | Settings, Preferences, Consent                              |
| UserService           | ~500         | Auth, Sessions, CRUD, Statistics                            |
| WorkflowService       | ~400         | Workflow execution, Validation                              |

For detailed architecture documentation, see:
- [Architecture Overview](04-specification/00-architecture-overview.md)
- [Service Architecture](04-specification/01-service-architecture.md)
- [Data Architecture](04-specification/02-data-architecture.md)
- [Service Facade Migrations](05-implementation/service-facade-migrations.md)

---

## 4. Technology Stack

### Runtime and Framework

| Layer        | Technology                          | Version   | Purpose                                |
|--------------|-------------------------------------|-----------|----------------------------------------|
| Desktop      | Electron                            | 38        | Cross-platform desktop shell           |
| Frontend     | React                               | 19        | UI component framework                 |
| Language     | TypeScript                          | 5.9       | Type-safe development                  |
| Build        | electron-vite (Vite)                | 5 (Vite 7)| Fast bundling and HMR                  |
| Styling      | Tailwind CSS                        | v4        | Utility-first CSS                      |
| Components   | Radix UI + shadcn/ui                | --        | Accessible component primitives        |
| State        | Zustand                             | 5         | Lightweight state management           |
| Routing      | React Router                        | v7        | Hash-based routing with lazy loading   |
| i18n         | i18next                             | 25        | English and French localization         |
| Rich Text    | TipTap                              | 3         | Note and content editing               |
| Graph Viz    | XY Flow (React Flow)                | 12        | Network graph visualization            |
| Tables       | TanStack Table                      | 8         | Data table rendering                   |

### Backend and Data

| Layer        | Technology                          | Version   | Purpose                                |
|--------------|-------------------------------------|-----------|----------------------------------------|
| Database     | better-sqlite3-multiple-ciphers     | 12        | Encrypted SQLite with KG schema        |
| Vector Search| sqlite-vec                          | 0.1.7     | Vector similarity search extension     |
| Migrations   | Umzug                               | 3         | Database migration framework           |
| Validation   | Zod                                 | 4         | Runtime schema validation              |
| Auth         | bcrypt + keytar                     | 6 / 7     | Password hashing and OS keychain       |
| Phone        | libphonenumber-js                   | 1.12      | Phone number parsing and formatting    |

### AI and Intelligence

| Layer        | Technology                          | Details                                |
|--------------|-------------------------------------|----------------------------------------|
| Embeddings   | Xenova/all-MiniLM-L6-v2             | 384-dimension vectors, stored as BLOBs |
| Text Gen     | Xenova/flan-t5-base                 | 580M parameter model                   |
| Runtime      | Transformers.js + ONNX Runtime      | Local inference, no network required   |
| Fallback     | Ollama, OpenAI, Anthropic           | Optional cloud providers               |
| Fuzzy Match  | fuzzball                            | String similarity for deduplication    |

### Integrations

| Integration    | Protocol         | Capabilities                          |
|----------------|------------------|---------------------------------------|
| Gmail          | OAuth2 + Google APIs | Send, fetch, search emails         |
| LinkedIn       | Web scraping     | Profile search, data enrichment       |
| Apple Contacts | AppleScript      | Bidirectional sync with delta tracking|
| PostHog        | Analytics SDK    | Opt-in usage analytics                |

### Development and Testing

| Tool           | Version   | Purpose                                |
|----------------|-----------|----------------------------------------|
| Vitest         | 4         | Unit and integration testing           |
| Playwright     | 1.52      | End-to-end testing                     |
| Storybook      | 9         | Component development and visual tests |
| ESLint         | 9         | Code linting with security plugins     |
| Prettier       | 3         | Code formatting                        |
| Husky          | 9         | Git hooks (pre-commit checks)          |
| lint-staged    | 16        | Staged file validation                 |

---

## 5. Key Features

### Contact and Company Management
- Full CRUD for contacts and companies with multi-step creation modals
- Automatic relationship linking (emails, phones, addresses, notes, tags)
- Company association and employment history with temporal validity
- Bulk import from CSV with field mapping and duplicate detection
- Apple Contacts synchronization with conflict resolution

### Knowledge Graph and Network Visualization
- Interactive network graph showing entity relationships
- Relationship traversal and network analysis
- Entity merge operations for deduplication
- Flexible tagging system stored as graph relationships

### AI-Powered Intelligence
- Semantic search across all entities using vector embeddings
- Automatic duplicate detection with configurable thresholds
- Entity extraction from unstructured text (names, companies, emails)
- Relationship inference and insight generation
- All AI processing runs locally by default

### Communication Integration
- Gmail OAuth2 integration for sending and fetching emails
- Email threading and association with contacts
- LinkedIn profile search and data enrichment
- Meeting ID management and scheduling context

### Privacy and Security
- Database encryption via better-sqlite3-multiple-ciphers
- OS keychain integration for credential storage
- No cloud dependency for core functionality
- Explicit consent management for optional analytics
- Soft deletes with audit trails

### Internationalization
- Full English and French language support
- Automated i18n key validation in CI pipeline
- Language detection with browser preference fallback

### Developer Experience
- Code generation CLI for services, entities, migrations, handlers, and tests
- Storybook for isolated component development
- Database seeding scripts for development environments
- Comprehensive quality gates (typecheck, lint, test, component size checks)

---

## 6. Target Users

| User Segment                      | Primary Needs                                                     |
|-----------------------------------|-------------------------------------------------------------------|
| **Privacy-conscious professionals** | Local data storage, no cloud upload, encryption at rest          |
| **Sales professionals**           | Contact management, relationship tracking, email integration      |
| **Founders and entrepreneurs**    | Network visualization, company intelligence, flexible data model  |
| **Regulated industry professionals** | Data sovereignty, audit trails, consent management             |
| **Technical users**               | Knowledge graph flexibility, API access, customizable workflows   |

For detailed user personas, see [User Personas](00-vision/personas.md).

---

## 7. Repository Structure

```
PersonalFlow/
|
|-- src/
|   |-- main/                          # Electron main process
|   |   |-- db/                        # Database service layer
|   |   +-- ...
|   |
|   |-- renderer/                      # React frontend
|   |   |-- src/
|   |   |   |-- components/            # 361 TSX component files
|   |   |   |-- hooks/                 # 80+ custom hooks
|   |   |   |-- pages/                 # Route page components
|   |   |   |-- stores/               # Zustand state stores
|   |   |   |-- i18n/                  # Localization (EN, FR)
|   |   |   +-- lib/                   # Shared utilities
|   |   +-- ...
|   |
|   |-- services/kg/                   # Knowledge Graph services
|   |   |-- EntityService.ts           # Entity facade (303 lines)
|   |   |-- RelationshipService.ts     # Relationship facade (362 lines)
|   |   |-- SearchService.ts           # Search facade (318 lines)
|   |   |-- IntelligenceService.ts     # AI facade (269 lines)
|   |   |-- SettingsService.ts         # Settings facade
|   |   |-- UserService.ts             # User management facade
|   |   +-- workflows/                 # Workflow services
|   |       |-- ContactWorkflowService.ts
|   |       |-- ContactRelationService.ts
|   |       |-- EntityMergeService.ts
|   |       |-- BulkImportService.ts
|   |       +-- WorkflowExecutionService.ts
|   |
|   |-- repositories/                  # Data access layer
|   |   |-- BaseRepository.ts
|   |   |-- EntityRepository.ts
|   |   +-- RepositoryManager.ts
|   |
|   |-- electron/handlers/migrated/    # IPC handler layer
|   |   |-- entityHandlers.ts
|   |   |-- relationHandlers.ts
|   |   |-- searchHandlers.ts
|   |   |-- workflowHandlers.ts
|   |   |-- settingsHandlers.ts
|   |   |-- userHandlers.ts
|   |   +-- intelligenceHandlers.ts
|   |
|   |-- database/
|   |   |-- migrations/                # 17 migration files
|   |   +-- schema.ts                  # KG schema definition
|   |
|   +-- preload/                       # Electron preload scripts
|
|-- tests/
|   |-- unit/                          # Vitest unit tests
|   |-- integration/                   # Integration tests
|   |-- e2e/                           # Playwright end-to-end tests
|   +-- performance/                   # Performance benchmarks
|
|-- docs/                              # 200 documentation files
|   |-- 00-vision/                     # Product vision and personas
|   |-- 01-roadmap/                    # Epic map and roadmap
|   |-- 02-epics/                      # Feature epics (9 epics)
|   |-- 04-specification/              # Technical specifications
|   |-- 05-implementation/             # Implementation records
|   |-- 06-reviews/                    # Code reviews
|   |-- api/                           # API documentation
|   |-- architecture-decisions/        # ADRs
|   |-- testing/                       # Test strategy and reports
|   +-- user-guide/                    # End-user documentation
|
|-- scripts/                           # 130+ utility scripts
|   |-- rebuild-native.cjs             # Native module management
|   |-- seed-database.cjs              # Development data seeding
|   |-- generate.cjs                   # Code generation CLI
|   +-- ...
|
|-- .github/workflows/                 # 7 CI/CD workflows
|-- .storybook/                        # Storybook configuration
+-- assets/                            # Application icons and resources
```

---

## 8. Links to Detailed Documentation

### Vision and Planning

| Document | Path | Description |
|----------|------|-------------|
| Product Vision | [docs/00-vision/product-vision.md](00-vision/product-vision.md) | Full product vision statement |
| User Personas | [docs/00-vision/personas.md](00-vision/personas.md) | Target user profiles |
| Epic Map | [docs/01-roadmap/epic-map.md](01-roadmap/epic-map.md) | Feature roadmap and priorities |
| Epic Overview | [docs/02-epics/00-overview.md](02-epics/00-overview.md) | KG architecture and epic listing |

### Architecture and Specifications

| Document | Path | Description |
|----------|------|-------------|
| Architecture Overview | [docs/04-specification/00-architecture-overview.md](04-specification/00-architecture-overview.md) | System architecture |
| Service Architecture | [docs/04-specification/01-service-architecture.md](04-specification/01-service-architecture.md) | Service layer design |
| Data Architecture | [docs/04-specification/02-data-architecture.md](04-specification/02-data-architecture.md) | Knowledge Graph data model |
| Database Architecture | [docs/04-specification/03-database-architecture.md](04-specification/03-database-architecture.md) | SQLite schema and indexes |
| Vector Architecture | [docs/04-specification/06-vector-architecture.md](04-specification/06-vector-architecture.md) | Embedding storage and search |
| Network Graph | [docs/04-specification/06-network-graph-architecture.md](04-specification/06-network-graph-architecture.md) | Graph visualization architecture |

### Patterns and Conventions

| Document | Path | Description |
|----------|------|-------------|
| Naming Conventions | [docs/04-specification/patterns/naming-conventions.md](04-specification/patterns/naming-conventions.md) | snake_case vs camelCase rules |
| KG Development Patterns | [docs/04-specification/patterns/kg-development-patterns.md](04-specification/patterns/kg-development-patterns.md) | Entity and relationship patterns |

### Implementation Records

| Document | Path | Description |
|----------|------|-------------|
| Service Facade Migrations | [docs/05-implementation/service-facade-migrations.md](05-implementation/service-facade-migrations.md) | Monolith-to-facade migration |
| Database Optimizations | [docs/05-implementation/database-performance-optimizations.md](05-implementation/database-performance-optimizations.md) | Index and PRAGMA tuning |
| Code Generation CLI | [docs/05-implementation/code-generation-cli.md](05-implementation/code-generation-cli.md) | Scaffolding tool reference |

### Architecture Decision Records

| Document | Path | Description |
|----------|------|-------------|
| ADR-003 | [docs/architecture-decisions/ADR-003-apple-sync-state-storage.md](architecture-decisions/ADR-003-apple-sync-state-storage.md) | Apple Contacts sync strategy |
| ADR-004 | [docs/architecture-decisions/ADR-004-contact-methods-query-optimization.md](architecture-decisions/ADR-004-contact-methods-query-optimization.md) | Query optimization decisions |
| ADR-005 | [docs/architecture-decisions/ADR-005-integration-sync-state-readiness.md](architecture-decisions/ADR-005-integration-sync-state-readiness.md) | Integration sync design |
| ADR-006 | [docs/architecture-decisions/ADR-006-data-connector-architecture.md](architecture-decisions/ADR-006-data-connector-architecture.md) | Connector architecture |

### Feature Epics

| Epic | Path | Description |
|------|------|-------------|
| Contact Management | [docs/02-epics/01-contact-management](02-epics/01-contact-management) | Contact CRUD and workflows |
| Company Intelligence | [docs/02-epics/02-company-intelligence](02-epics/02-company-intelligence) | Company tracking and enrichment |
| Gmail Integration | [docs/02-epics/03-gmail-integration](02-epics/03-gmail-integration) | Email send/fetch via OAuth2 |
| Deduplication | [docs/02-epics/04-contact-deduplication](02-epics/04-contact-deduplication) | AI-powered duplicate detection |
| CSV Import/Export | [docs/02-epics/05-csv-import-export](02-epics/05-csv-import-export) | Bulk data operations |
| Analytics | [docs/02-epics/06-analytics-observability](02-epics/06-analytics-observability) | Usage analytics (opt-in) |
| Settings | [docs/02-epics/07-settings-configuration](02-epics/07-settings-configuration) | Application configuration |
| Apple Contacts | [docs/02-epics/08-apple-contacts-integration](02-epics/08-apple-contacts-integration) | macOS contact sync |
| Auto-Update | [docs/02-epics/09-application-update-management](02-epics/09-application-update-management) | Application update system |

---

*This document was generated on 2026-01-28 for PersonalFlow CRM v1.0.5.*
