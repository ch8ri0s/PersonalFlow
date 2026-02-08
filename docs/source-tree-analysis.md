# PersonalFlow CRM -- Annotated Source Tree Analysis

This document provides a comprehensive, annotated guide to the PersonalFlow source tree. PersonalFlow is a monolith Electron desktop application built on a Knowledge Graph-first architecture, using React for the renderer process, SQLite for local storage, and local-first AI for privacy-preserving intelligence features.

**Version**: 1.0.5
**Runtime**: Electron (Node.js 22+ main process, browser runtime renderer)
**Build System**: electron-vite (3-target: main, preload, renderer)
**Last Updated**: January 2026

---

## Table of Contents

1. [Project Root Overview](#1-project-root-overview)
2. [Source Code Structure (src/)](#2-source-code-structure-src)
3. [Critical Entry Points](#3-critical-entry-points)
4. [Core Architecture Directories](#4-core-architecture-directories)
5. [Frontend Component Organization](#5-frontend-component-organization)
6. [Test Structure](#6-test-structure)
7. [Configuration Files](#7-configuration-files)
8. [Build Artifacts and Output Directories](#8-build-artifacts-and-output-directories)
9. [File Count Summary Table](#9-file-count-summary-table)

---

## 1. Project Root Overview

```
PersonalFlow/
├── .github/workflows/              # CI/CD pipeline definitions (7 active workflows)
├── .storybook/                     # Storybook 9 component development environment
├── docs/                           # Project documentation (210 files)
├── scripts/                        # Build, migration, and utility scripts (345 files)
├── src/                            # Application source code (1,196 TypeScript files)
├── tests/                          # Test suite (524 test files)
├── dist/                           # Renderer build output (git-ignored)
├── dist-electron/                  # Main + preload build output (git-ignored)
├── node_modules/                   # Dependencies (git-ignored)
├── .scratch/                       # Temporary planning documents (git-ignored)
├── electron.vite.config.js         # 3-target Vite build configuration
├── electron-builder.config.js      # Desktop packaging configuration
├── vitest.config.ts                # Unit/integration test runner config
├── playwright.config.ts            # E2E test runner config
├── tsconfig.json                   # Root TypeScript configuration
├── tsconfig.main.json              # Main process TypeScript config
├── tsconfig.renderer.json          # Renderer process TypeScript config
├── tsconfig.test.json              # Test TypeScript config
├── eslint.config.js                # ESLint flat config
├── postcss.config.cjs              # PostCSS configuration (Tailwind v4)
├── tailwind.config.cjs             # Tailwind CSS configuration
├── package.json                    # Dependencies and 130+ npm scripts
└── package-lock.json               # Dependency lockfile
```

### Top-Level Directory Purposes

| Directory | Purpose | Git-Tracked |
|-----------|---------|-------------|
| `.github/workflows/` | CI/CD pipelines, code review automation | Yes |
| `.storybook/` | Component-driven development configuration | Yes |
| `docs/` | Product vision, specifications, implementation records | Yes |
| `scripts/` | Build tooling, database seeding, code generation, quality gates | Yes |
| `src/` | All application source code across both Electron processes | Yes |
| `tests/` | Unit, integration, E2E, performance, and security tests | Yes |
| `dist/` | Compiled renderer output | No |
| `dist-electron/` | Compiled main process and preload scripts | No |
| `.scratch/` | Ephemeral planning documents, deleted after implementation | No |

---

## 2. Source Code Structure (src/)

The `src/` directory is the heart of the application. It contains 1,196 TypeScript/TSX files organized by architectural concern. The directory structure reflects the Electron dual-process model: backend logic runs in the main process, while the React UI runs in the renderer process.

```
src/
├── config/                         # Application-wide configuration
│   ├── ai.config.ts                    # AI model selection, provider fallback chain
│   ├── deduplication.config.ts         # Deduplication thresholds and strategy config
│   ├── deduplication.ts                # Dedup runtime parameters
│   └── initializationConfig.ts         # Phased startup configuration
│
├── contracts/                      # Service contract interfaces
│   ├── dedup/                          # Deduplication pipeline contracts
│   ├── ai.ts                           # AI provider contracts
│   ├── contacts.ts                     # Contact domain contracts
│   ├── organizations.ts                # Organization domain contracts
│   └── index.ts                        # Contract barrel exports
│
├── database/                       # Database layer (SQLite Knowledge Graph)
│   ├── migrations/                     # 17 Umzug migration files (schema evolution)
│   ├── scripts/                        # Database utility scripts
│   ├── seeds/                          # Test data seeding
│   ├── migrationConfig.ts              # Umzug migration runner configuration
│   ├── migrationCli.ts                 # CLI interface for migrations
│   ├── sqliteLoader.ts                 # SQLite native module initialization
│   └── types.ts                        # Database-specific type definitions
│
├── electron/                       # Electron main process modules (60 files)
│   ├── handlers/                       # IPC handler system (see Section 4)
│   ├── initialization/                 # Phased initialization system
│   ├── native/                         # Platform-specific native code (macOS)
│   ├── oauth/                          # OAuth redirect handler
│   ├── validation/                     # Zod validation schemas for IPC
│   ├── appSetup.ts                     # Directory creation, permissions
│   ├── serviceManager.ts              # Service lifecycle orchestration
│   └── windowManager.ts               # Window creation, CSP headers
│
├── main/                           # Main process entry (ENTRY POINTS)
│   ├── db/
│   │   ├── MainDatabaseService.ts      # Database init, migrations, encryption
│   │   └── helpers/
│   │       ├── encryption-helpers.ts   # SQLCipher encryption utilities
│   │       └── vector-extension-loader.ts  # sqlite-vec extension loader
│   ├── initialization/
│   │   └── InitializationManager.ts    # 3-phase startup orchestrator
│   ├── index.ts                        # [ENTRY] Application main entry point
│   └── preload.ts                      # [ENTRY] Secure IPC bridge (contextBridge)
│
├── renderer/                       # React frontend (see Section 5)
│   ├── src/                            # Frontend source root
│   │   ├── components/                 # 361 TSX component files in 36 directories
│   │   ├── contexts/                   # React context providers
│   │   ├── hooks/                      # 89 custom React hooks
│   │   ├── i18n/                       # Internationalization (English, French)
│   │   ├── ipc/                        # IPC client-side call wrappers
│   │   ├── layout/                     # Application shell layout
│   │   ├── pages/                      # 27 route page components
│   │   ├── services/                   # Frontend-only services
│   │   ├── stores/                     # Zustand state stores
│   │   ├── styles/                     # Tailwind CSS v4 stylesheets
│   │   ├── types/                      # Frontend TypeScript type definitions
│   │   ├── ui/                         # UI component library (shadcn/ui)
│   │   ├── utils/                      # Frontend utility functions
│   │   ├── App.tsx                     # [ENTRY] Root React component
│   │   └── main.tsx                    # [ENTRY] React DOM mount point
│   ├── index.html                      # [ENTRY] HTML shell for renderer
│   └── public/                         # Static assets (icons, images)
│
├── repositories/                   # Repository pattern data access (24 files)
│   ├── BaseRepository.ts              # Abstract base with generic CRUD
│   ├── EntityRepository.ts            # Entity-specific queries and operations
│   ├── RelationRepository.ts          # Relation queries and graph traversal
│   ├── RepositoryManager.ts           # Dependency injection container
│   ├── AppleSyncStateRepository.ts    # Apple Contacts sync state tracking
│   ├── ContactSnapshotRepository.ts   # Contact snapshot persistence (merge undo)
│   ├── DuplicateGroupRepository.ts    # Duplicate group management
│   ├── MergeHistoryRepository.ts      # Merge audit trail
│   ├── helpers/                        # 9 repository helper modules
│   ├── interfaces/                     # IRepository, IEntityRepository contracts
│   ├── vector/                         # Vector similarity search implementation
│   └── index.ts                        # Barrel exports
│
├── services/                       # Business logic services (194 files)
│   ├── kg/                             # Knowledge Graph core services (see Section 4)
│   ├── ai/                             # AI provider system
│   ├── company/                        # Company domain services
│   ├── contact/                        # Contact domain services
│   ├── database/                       # Database utility services
│   ├── transformers/                   # Entity-to-domain object converters
│   └── update/                         # Auto-update service
│
├── types/                          # Global TypeScript type definitions
│   ├── kg/                             # Knowledge Graph entity types
│   ├── shared/                         # Cross-process shared types
│   ├── entity.ts                       # Core entity types
│   ├── ipc.ts                          # IPC channel type definitions
│   ├── merge.ts                        # Merge operation types
│   ├── database.ts                     # Database schema types
│   ├── graph.ts                        # Graph visualization types
│   └── ...                             # 20+ additional type files
│
├── utils/                          # Shared utility functions
│   ├── helpers/                        # General-purpose helpers
│   ├── logging/                        # Structured logging utilities
│   ├── metrics/                        # Performance metrics collection
│   ├── security/                       # Security validation utilities
│   ├── errorHandling.ts                # Centralized error handling
│   ├── inputValidation.ts              # Input sanitization
│   ├── featureFlags.ts                 # Feature flag management
│   ├── piiSanitizer.ts                 # PII redaction for logs
│   └── ...                             # 50+ utility modules
│
├── lib/                            # Minimal utility library
│   └── utils.ts                        # Core utility functions (cn, etc.)
│
├── prompts/                        # AI prompt templates (YAML)
│   ├── company-analysis.yaml           # Company entity analysis prompts
│   ├── contact-deduplication.yaml      # Dedup scoring prompts
│   ├── gmail-contact-analysis.yaml     # Gmail contact extraction prompts
│   └── public-profile-enhancement.yaml # Profile enrichment prompts
│
└── mcp/                            # Model Context Protocol
    └── server.ts                       # MCP server implementation
```

---

## 3. Critical Entry Points

Entry points are the files where execution begins for each Electron process target. PersonalFlow uses electron-vite's 3-target build system, producing separate bundles for the main process, preload script, and renderer.

### Main Process Entry

**File**: `/src/main/index.ts`
**Build Target**: `dist-electron/main/index.js`
**Format**: ES Modules

This is the Electron application entry point. It initializes the `BrowserWindow`, sets up IPC handlers, runs database migrations, and orchestrates the 3-phase startup sequence via `InitializationManager`.

**Startup Flow**:
```
index.ts
  -> InitializationManager.ts (3-phase boot)
     Phase 1: core-services.ts      (database, repositories, base services)
     Phase 2: integration-services.ts (Gmail, LinkedIn, Apple Contacts)
     Phase 3: intelligence-services.ts (AI providers, embeddings)
              workflow-services.ts     (dedup, merge, import pipelines)
  -> registerHandlers.ts (IPC channel registration)
  -> windowManager.ts (BrowserWindow creation with CSP)
```

### Preload Script Entry

**File**: `/src/main/preload.ts`
**Build Target**: `dist-electron/preload/preload.cjs`
**Format**: CommonJS (required by Electron preload)

The preload script runs in a sandboxed context with access to both Node.js and DOM APIs. It uses Electron's `contextBridge` to expose a type-safe IPC API to the renderer process, enforcing security boundaries.

**Security Model**:
- Exposes only explicitly whitelisted IPC channels
- All channel names validated against `securityConfig.ts`
- No direct `require()` or Node.js API access leaks to renderer

### Renderer Entry

**Files**:
- `/src/renderer/index.html` -- HTML shell loaded by BrowserWindow
- `/src/renderer/src/main.tsx` -- React DOM mount point
- `/src/renderer/src/App.tsx` -- Root React component with routing

**Build Target**: `dist/` (SPA)
**Format**: ES Modules (browser)

The renderer boots as a standard React SPA with `react-router-dom` for client-side routing. The HTML file includes the Vite dev server script in development and references the bundled output in production.

**Boot Sequence**:
```
index.html
  -> main.tsx (ReactDOM.createRoot)
     -> App.tsx (providers, routing)
        -> AppLayout.tsx (sidebar, header, content area)
           -> AppRoutes.tsx (route definitions -> page components)
```

### Entry Point Summary

| Entry Point | File | Build Output | Format | Process |
|-------------|------|-------------|--------|---------|
| Main | `src/main/index.ts` | `dist-electron/main/index.js` | ESM | Main (Node.js) |
| Preload | `src/main/preload.ts` | `dist-electron/preload/preload.cjs` | CJS | Preload (sandboxed) |
| HTML Shell | `src/renderer/index.html` | `dist/index.html` | -- | Renderer |
| React Mount | `src/renderer/src/main.tsx` | `dist/assets/main-*.js` | ESM | Renderer (browser) |
| React Root | `src/renderer/src/App.tsx` | (bundled with main) | ESM | Renderer (browser) |

---

## 4. Core Architecture Directories

### 4.1 Knowledge Graph Services (`src/services/kg/`)

This is the central nervous system of the application. All business logic flows through Knowledge Graph services that operate on three database tables: `entities`, `relations`, and `observations`.

```
src/services/kg/
├── EntityServiceFacade.ts              # Facade: delegates to 6 specialized services
├── EntityService.types.ts              # Entity type definitions
├── EntityCRUDService.ts                # Direct entity CRUD operations
├── RelationshipServiceFacade.ts        # Facade: delegates to 4 relationship services
├── RelationshipService.types.ts        # Relationship type definitions
├── SearchServiceFacade.ts              # Facade: delegates to 5+ search services
├── SearchService.ts                    # Legacy search (being replaced by facade)
├── SearchService.types.ts              # Search type definitions
├── IntelligenceServiceFacade.ts        # Facade: delegates to 5 intelligence services
├── IntelligenceService.types.ts        # Intelligence type definitions
├── SettingsService.ts                  # Application settings (stored as KG entities)
├── UserService.ts                      # User preferences and profiles
├── WorkflowService.ts                  # High-level workflow orchestration
├── TransactionManager.ts              # Database transaction coordination
├── DatabaseAccess.ts                   # Low-level database access abstraction
├── ValidationService.ts               # Entity validation rules
├── TransformersService.ts             # Transformers.js AI integration
├── SecureConfigService.ts             # Encrypted configuration management
├── PlatformSecureStorage.ts           # Keychain/credential storage
├── HTMLParserService.ts               # HTML content extraction
├── StructuredOutputValidator.ts       # AI output validation
│
├── crud/                               # Entity CRUD operations
├── batch/                              # Batch entity operations
├── cache/                              # Entity caching layer
├── contacts/                           # Contact list hydration and queries
├── embedding/                          # Embedding generation pipeline
│   ├── EmbeddingGenerationHelpers.ts       # Text-to-embedding conversion
│   ├── EmbeddingHealthCheck.ts             # Embedding quality monitoring
│   ├── EmbeddingMetrics.ts                 # Embedding performance metrics
│   ├── EmbeddingQueueHelpers.ts            # Async embedding queue
│   ├── EntityEventHandlers.ts              # Event-driven embedding updates
│   └── RateLimiter.ts                      # AI provider rate limiting
│
├── events/                             # Event emitter services
├── helpers/                            # Service helper utilities
│
├── intelligence/                       # AI intelligence services
│   ├── DuplicationIntelligenceService.ts   # AI-assisted duplicate detection
│   ├── EmbeddingService.ts                 # Embedding storage and retrieval
│   ├── EntityExtractionService.ts          # NER from text content
│   ├── InsightsService.ts                  # Contact/company AI insights
│   ├── RelationshipInferenceService.ts     # Relationship graph inference
│   └── helpers/                            # Intelligence helper utilities
│
├── integrations/                       # External platform connectors
│   ├── GmailService.ts                     # Gmail API integration
│   ├── LinkedInService.ts                  # LinkedIn profile scraping
│   ├── AppleContactsSyncService.ts         # macOS Contacts.app bridge
│   ├── PostHogService.ts                   # Product analytics (opt-in)
│   ├── OpikService.ts                      # AI observability
│   ├── ContactImportService.ts             # Generic contact import
│   └── connectors/                         # Connector framework (pluggable)
│
├── parsers/                            # Content parsers
├── query/                              # Query building utilities
│
├── relationship/                       # Relationship services
│   ├── RelationshipCRUDService.ts          # Relationship create/update/delete
│   ├── RelationshipHelperService.ts        # Relationship utility operations
│   ├── RelationshipNetworkService.ts       # Network graph traversal
│   ├── RelationshipQueryService.ts         # Relationship search queries
│   └── helpers/                            # Relationship helper utilities
│
├── schemas/                            # JSON schemas for entity types
│
├── search/                             # Search services
│   ├── DuplicateSearchService.ts           # Duplicate candidate search
│   ├── EntitySearchService.ts              # General entity search
│   ├── FullTextSearchService.ts            # FTS5 full-text search
│   ├── NetworkSearchService.ts             # Graph-aware search
│   ├── SearchIndexService.ts               # Search index management
│   ├── SearchQueryBuilder.ts               # Query construction
│   ├── SemanticSearchService.ts            # Vector similarity search
│   └── helpers/                            # Search helper utilities
│
├── validation/                         # Validation services
├── validators/                         # Entity validators
│
├── interfaces/                         # Service interface definitions
├── agents/                             # AI agent definitions
│
└── workflows/                          # Workflow services
    ├── ContactWorkflowService.ts           # Contact create/update workflows
    ├── ContactRelationService.ts           # Contact relationship management
    ├── EntityMergeService.ts               # Entity merge operations
    ├── BulkImportService.ts                # CSV/bulk import pipeline
    ├── WorkflowExecutionService.ts         # Workflow state machine
    ├── DuplicateDetectionService.ts        # Duplicate scanning orchestration
    ├── DuplicateReviewService.ts           # Human review workflow
    ├── CSVParserService.ts                 # CSV file parsing
    ├── ColumnMappingService.ts             # CSV column-to-entity mapping
    ├── ValidationService.ts                # Import data validation
    │
    ├── deduplication/                      # Deduplication pipeline
    │   ├── DeduplicationService.ts             # Pipeline orchestrator
    │   ├── DedupeKeyService.ts                 # Blocking key generation
    │   ├── ContactDeduplicationStrategy.ts     # Contact-specific dedup logic
    │   ├── CompanyDeduplicationStrategy.ts     # Company-specific dedup logic
    │   ├── interfaces.ts                       # Dedup interface contracts
    │   ├── schemas.ts                          # Dedup data schemas
    │   ├── clustering/                         # Candidate clustering algorithms
    │   ├── scoring/                            # Match confidence scoring
    │   ├── similarity/                         # String/field similarity metrics
    │   ├── normalization/                      # Data normalization
    │   ├── orchestration/                      # Pipeline orchestration
    │   ├── merge/                              # Auto-merge execution
    │   └── config/                             # Dedup configuration
    │
    ├── merge/                              # Entity merge operations
    └── helpers/                            # Workflow helper utilities
```

**Facade Pattern**: The four primary services (Entity, Relationship, Search, Intelligence) use a facade pattern. Each facade is a thin delegation layer (250-360 lines) that routes calls to specialized sub-services. This replaced monolithic services that had grown to 1,000-2,300 lines each.

### 4.2 IPC Handler System (`src/electron/handlers/`)

The IPC handler system bridges the renderer and main processes. All handlers use a factory pattern (`ipcHandlerFactory.ts`) that wraps each handler with input validation, error handling, and logging.

```
src/electron/handlers/
├── ipcHandlerFactory.ts                # [CORE] Factory: validation, error handling, logging
├── registerHandlers.ts                 # Registration orchestrator (called at startup)
├── securityConfig.ts                   # IPC channel security policies and whitelists
│
├── utils/                              # Handler utilities
│   ├── CacheUtils.ts                       # Response caching
│   ├── ServiceUtils.ts                     # Service access helpers
│   ├── ValidationUtils.ts                  # Input validation helpers
│   └── helpers/                            # Additional handler helpers
│
└── migrated/                           # Handler modules (25 files)
    ├── entityHandlers.ts                   # Entity CRUD: entity:create, entity:get, etc.
    ├── relationHandlers.ts                 # Relations: relation:create, relation:traverse
    ├── searchHandlers.ts                   # Search: search:semantic, search:full-text
    ├── settingsHandlers.ts                 # Settings: settings:get, settings:update
    ├── intelligenceHandlers.ts             # AI: intelligence:insights, intelligence:extract
    ├── userHandlers.ts                     # User: user:get, user:update
    ├── duplicateHandlers.ts                # Dedup: duplicate:scan, duplicate:review
    ├── mergeHandlers.ts                    # Merge: merge:execute, merge:undo
    ├── mergeFieldSelectionHandlers.ts      # Field-level merge selection
    ├── mergeWorkflowHandlers.ts            # Merge workflow orchestration
    ├── gmailHandlers.ts                    # Gmail: gmail:auth, gmail:sync
    ├── linkedinHandlers.ts                 # LinkedIn: linkedin:enhance
    ├── macContactHandlers.ts               # macOS: contacts:import, contacts:sync
    ├── bulkImportHandlers.ts               # Import: import:csv, import:validate
    ├── importWorkflowHandlers.ts           # Import workflow state management
    ├── companyHandlers.ts                  # Company operations
    ├── connectorHandlers.ts                # External connector management
    ├── contactWorkflowHandlers.ts          # Contact workflow operations
    ├── contactIntelligenceHandlers.ts      # Contact AI operations
    ├── aiHandlers.ts                       # AI provider management
    ├── analyticsHandlers.ts                # Analytics events
    ├── metricsHandlers.ts                  # Performance metrics
    ├── systemHandlers.ts                   # System info, health checks
    ├── updateHandlers.ts                   # Auto-update operations
    │
    └── contact/                            # Contact sub-handlers (6 files)
        ├── contactCRUDHandlers.ts              # Contact create/read/update/delete
        ├── contactDetailHandlers.ts            # Contact detail view data
        ├── contactQueryHandlers.ts             # Contact search and filtering
        ├── contactBatchHandlers.ts             # Batch contact operations
        ├── contactNotesHandlers.ts             # Contact notes management
        └── contactTagHandlers.ts               # Contact tag operations
```

### 4.3 Initialization System (`src/electron/initialization/`)

The application uses a phased initialization system that starts services in dependency order, ensuring the database and core services are available before dependent services attempt to initialize.

```
src/electron/initialization/
├── core-services.ts                    # Phase 1: Database, repositories, entity/relation services
├── integration-services.ts             # Phase 2: Gmail, LinkedIn, Apple Contacts connectors
├── intelligence-services.ts            # Phase 3a: AI providers, embedding pipeline
└── workflow-services.ts                # Phase 3b: Dedup, merge, import workflows
```

### 4.4 Repository Layer (`src/repositories/`)

Repositories implement the data access pattern, abstracting SQLite queries behind typed interfaces. `BaseRepository` provides generic CRUD operations; specialized repositories add domain-specific query methods.

```
src/repositories/
├── BaseRepository.ts                   # Abstract: create, getById, update, delete, list
├── EntityRepository.ts                 # findByType, findByObservation, entity-specific queries
├── RelationRepository.ts              # traverse, getNetwork, graph queries, recursive CTEs
├── RepositoryManager.ts               # DI container: instantiates and wires repositories
├── AppleSyncStateRepository.ts        # Apple Contacts sync state tracking
├── ContactSnapshotRepository.ts       # Pre-merge snapshots for undo capability
├── DuplicateGroupRepository.ts        # Duplicate group lifecycle management
├── MergeHistoryRepository.ts          # Merge audit trail and history
├── helpers/                            # 9 helper modules (query building, result mapping)
├── interfaces/                         # IRepository<T>, IEntityRepository, etc.
├── vector/                             # sqlite-vec based vector similarity search
└── index.ts                            # Barrel exports
```

### 4.5 AI Provider System (`src/services/ai/`)

The AI system uses a provider manager that implements automatic fallback: Ollama (local LLM server) is preferred, with Transformers.js (in-process) as the fallback. All AI processing runs locally for privacy.

```
src/services/ai/
├── AIProviderManager.ts                # Provider selection, health checks, fallback chain
├── OllamaProvider.ts                   # Ollama REST API client
├── TransformersProvider.ts             # Transformers.js in-process inference
├── helpers/                            # Provider helper utilities
├── types.ts                            # AI provider type definitions
└── index.ts                            # Barrel exports
```

### 4.6 Native Platform Code (`src/electron/native/`)

Platform-specific code for macOS integration, primarily for Apple Contacts synchronization.

```
src/electron/native/
├── MacContactsBridge.ts                # Node.js to AppleScript bridge
├── AppleScriptTemplates.ts            # AppleScript command templates
└── helpers/                            # AppleScript execution helpers
```

---

## 5. Frontend Component Organization

The renderer process contains 361 TSX component files organized across 36 subdirectories, following a domain-driven structure where each feature area has its own directory.

### 5.1 Component Directory Layout

```
src/renderer/src/components/
│
├── AIAssistant/                        # AI chat interface, processing indicators, insights
├── BulkImport/                         # CSV import workflow (30+ files)
│                                         Multi-step wizard: upload, mapping, validation, review
├── CompaniesTable/                     # Company list with filtering, sorting
├── Company/                            # Company sub-components
├── CompanyAutocomplete/                # Company search with 5 supporting hooks
├── CompanyDetail/                      # Company detail view with tabs
├── CompanyInsightsPanel/               # AI-generated company analytics
├── CompanyTracking/                    # Company activity tracking
├── ContactDetail/                      # Contact detail with tabbed sections
├── ContactEnhancement/                 # LinkedIn profile enrichment UI
├── ContactEnrichment/                  # Data enrichment workflow
├── ContactIntelligence/                # AI-powered contact insights
├── ContactMethods/                     # Phone, email, address management
├── ContactModal/                       # Contact create/edit wizard (22 components)
│                                         Multi-step form with data collection pattern
├── ContactTable/                       # Virtualized contact list (TanStack Virtual)
├── DuplicateManagement/                # Duplicate review, merge UI, merge history
├── Employment/                         # Employment history components
├── ErrorBoundary/                      # React error boundary wrappers
├── Interaction/                        # Contact interaction tracking
├── Notes/                              # Rich text notes (Tiptap editor)
├── RelationshipGraph/                  # Interactive network visualization (@xyflow/react)
├── DetailPage/                         # Shared detail page layout
├── Drawer/                             # Slide-out drawer panels
├── SidePanel/                          # Side panel containers
├── Toolbar/                            # Action toolbar components
│
├── contact/                            # Contact-specific sub-components
├── debug/                              # Debug and diagnostic panels
├── dialogs/                            # Modal dialog components
├── intelligence/                       # Intelligence feature components
├── molecules/                          # Mid-level composed components
├── organisms/                          # Complex multi-molecule components
├── settings/                           # Settings panels (11 files)
│                                         General, Privacy, AI, Integrations, etc.
├── shared/                             # Cross-feature shared components
├── sidebar/                            # Navigation sidebar
├── ui/                                 # (component-level UI utilities)
├── __stories__/                        # Storybook stories
│
├── AboutModal.tsx                      # Application about dialog
├── AddContactModal.tsx                 # Quick-add contact modal
├── BusinessMetrics.tsx                 # Business metrics dashboard widgets
├── CompanyAutocomplete.tsx             # Standalone company autocomplete
├── CompanyInsightsPanel.tsx            # Standalone insights panel
├── ConnectorAnalyticsDashboard.tsx     # Integration analytics
├── ContactList.tsx                     # Contact list wrapper
├── ContactTable.tsx                    # Contact table wrapper
├── ContactTable.analytics.tsx          # Table analytics overlay
├── ContactsModal.tsx                   # Contact selection modal
├── EngagementMetrics.tsx               # Engagement score display
├── ErrorMessage.tsx                    # Error message component
├── ErrorState.tsx                      # Error state placeholder
├── FeedbackWidget.tsx                  # User feedback collection
├── FormField.tsx                       # Form field wrapper
├── GlobalConfirmationModal.tsx         # App-wide confirmation dialog
├── Header.tsx                          # Application header bar
├── LoadingSpinner.tsx                  # Loading indicator
├── MergeContactDialog.tsx              # Quick merge dialog
├── ServiceStatusDebug.tsx              # Service health debug panel
├── UpdateNotification.tsx              # Auto-update notification
├── UserNav.tsx                         # User navigation menu
└── index.ts                            # Barrel exports
```

### 5.2 Page Components

Page components correspond to top-level routes. Each page assembles feature components into a complete view.

```
src/renderer/src/pages/
├── Dashboard.tsx                       # Home dashboard with metrics and recent activity
├── Contacts.tsx                        # Contact list page with filters and bulk actions
├── ContactDetail.tsx                   # Individual contact detail page
├── Companies.tsx                       # Company list page
├── CompanyDetail.tsx                   # Individual company detail page
├── ImportContacts.tsx                  # Bulk import wizard page
├── Duplicates.tsx                      # Duplicate management page
├── BatchReview.tsx                     # Batch duplicate review page
├── MergeHistory.tsx                    # Merge history audit page
├── Network.tsx                         # Relationship network graph page
├── Settings.tsx                        # Application settings page
├── OAuthCallback.tsx                   # OAuth redirect callback handler
├── NotFound.tsx                        # 404 fallback page
├── ErrorBoundaryTest.tsx               # Error boundary testing page
│
├── contacts/                           # Contact page sub-routes
├── companies/                          # Company page sub-routes
├── settings/                           # Settings page sub-routes
├── Network/                            # Network page sub-components
└── __tests__/                          # Page-level tests
```

### 5.3 Custom Hooks (89 files)

Hooks are organized by concern into four categories:

```
src/renderer/src/hooks/
│
├── app/                                # Application-level hooks (13 hooks)
│   ├── useAppState.ts                      # Global application state
│   ├── useSettings.ts                      # Settings access and mutation
│   ├── useTheme.ts                         # Theme management (light/dark)
│   ├── useTranslation.ts                   # i18n translation access
│   ├── useSidebar.ts                       # Sidebar open/close state
│   ├── useAnalytics.ts                     # Analytics event tracking
│   ├── usePostHogAnalytics.ts              # PostHog integration
│   ├── useConnectors.ts                    # External connector status
│   ├── useIntegrationStatus.ts             # Integration health status
│   ├── useServiceReadiness.ts              # Service initialization tracking
│   ├── useStartupOptimization.ts           # Startup performance monitoring
│   └── useToast.ts                         # Toast notification dispatch
│
├── domain/                             # Business logic hooks (22 hooks)
│   ├── useContactDetail.ts                 # Contact detail data loading
│   ├── useContactForm.ts                   # Contact form state management
│   ├── useContactOperations.ts             # Contact CRUD operations
│   ├── useContactNavigation.ts             # Contact list navigation
│   ├── useContactNotes.ts                  # Contact notes CRUD
│   ├── useContactTags.ts                   # Contact tag operations
│   ├── useCompanyDetail.ts                 # Company detail data loading
│   ├── useCompanyIntelligence.ts           # Company AI insights
│   ├── useCompanyOperations.ts             # Company CRUD operations
│   ├── useDuplicateDetection.ts            # Duplicate scanning UI state
│   ├── usePreSaveDuplicateCheck.ts         # Pre-save duplicate validation
│   ├── useStreamlinedContact.ts            # Streamlined contact workflow
│   ├── useStreamlinedContactForm.ts        # Streamlined form management
│   ├── useStreamlinedWorkflow.ts           # Streamlined workflow state
│   ├── useGraphData.ts                     # Graph visualization data
│   ├── useGraphInteractions.ts             # Graph node/edge interactions
│   ├── useGraphNavigation.ts               # Graph pan/zoom navigation
│   ├── useEntityNavigation.ts              # Entity routing navigation
│   ├── useEntityNotes.ts                   # Generic entity notes
│   ├── useTagOperations.ts                 # Tag management operations
│   └── useUnifiedData.ts                   # Unified data layer access
│
├── ui/                                 # UI utility hooks (17 hooks)
│   ├── useAsync.ts                         # Async operation state
│   ├── useAsyncOperation.ts                # Extended async with cancellation
│   ├── useClickOutside.ts                  # Outside-click detection
│   ├── useColumnPersistence.ts             # Table column state persistence
│   ├── useConfirmationModal.ts             # Confirmation dialog state
│   ├── useDebounce.ts                      # Value debouncing
│   ├── useDeleteConfirmation.ts            # Delete confirmation flow
│   ├── useFormValidation.ts                # Form field validation
│   ├── useIntersectionObserver.ts          # Viewport intersection detection
│   ├── useKeyPress.ts                      # Keyboard shortcut handling
│   ├── useLocalStorage.ts                  # LocalStorage persistence
│   ├── usePagination.ts                    # List pagination state
│   ├── useSettingsSearch.ts                # Settings search/filter
│   ├── useTableActions.ts                  # Table row action handlers
│   └── useTableState.ts                    # Table sort/filter state
│
├── mergeOperations/                    # Merge workflow hooks (6 hooks + types)
│   ├── useMergeExecution.ts                # Merge execution with rollback
│   ├── useMergeHistory.ts                  # Merge history browsing
│   ├── useMergeOperations.ts               # Merge operation coordination
│   ├── useMergePreview.ts                  # Pre-merge preview generation
│   ├── useMergeSnapshots.ts                # Snapshot management for undo
│   ├── useMergeUndo.ts                     # Merge undo operations
│   ├── types.ts                            # Merge hook type definitions
│   └── utils.ts                            # Merge utility functions
│
└── (root-level hooks)                  # 20 additional hooks at root level
    ├── useAnalytics.ts                     # Analytics wrapper
    ├── useCompanyDetail.ts                 # Company detail (re-export)
    ├── useCompanyIntelligence.ts            # Company intel (re-export)
    ├── useDebounce.ts                      # Debounce (re-export)
    ├── useGraphData.ts                     # Graph data (re-export)
    ├── useStreamlinedContact.ts            # Streamlined contact (re-export)
    ├── useUnifiedData.ts                   # Unified data (re-export)
    └── ...                                 # Additional root-level hooks
```

### 5.4 UI Component Library

The UI library is built on shadcn/ui (Radix primitives) with custom extensions for data-heavy CRM views.

```
src/renderer/src/ui/
├── shadcn/                             # Base Radix UI primitives (19 components)
│   ├── button.tsx                          # Button variants (primary, secondary, etc.)
│   ├── dialog.tsx                          # Modal dialog
│   ├── dropdown-menu.tsx                   # Dropdown menus
│   ├── input.tsx                           # Text input
│   ├── select.tsx                          # Select dropdown
│   ├── checkbox.tsx                        # Checkbox
│   ├── switch.tsx                          # Toggle switch
│   ├── card.tsx                            # Card container
│   ├── alert-dialog.tsx                    # Alert confirmation dialog
│   ├── scroll-area.tsx                     # Custom scrollbar container
│   ├── skeleton.tsx                        # Loading skeleton
│   └── ...                                 # 8 more primitives
│
├── VirtualizedDataTable/               # High-performance virtualized table
│   └── VirtualizedDataTable.tsx            # TanStack Table + TanStack Virtual
├── TiptapEditor/                       # Rich text editor (Tiptap/ProseMirror)
│   └── TiptapEditor.tsx                    # Notes and content editing
├── __stories__/                        # Storybook stories for UI components
│
├── Alert.tsx                           # Alert component
├── Avatar.tsx                          # User/contact avatar
├── Badge.tsx                           # Status badges
├── Card.tsx                            # Enhanced card
├── ConfirmationModal.tsx               # Reusable confirmation modal
├── DataTableToolbar.tsx                # Table toolbar (search, filters, actions)
├── DateRangePicker.tsx                 # Date range selection
├── Form.tsx                            # Form wrapper with validation
├── Label.tsx                           # Form labels
├── Popover.tsx                         # Popover/tooltip
├── Progress.tsx                        # Progress bar
├── RadioGroup.tsx                      # Radio button group
├── Separator.tsx                       # Visual separator
├── Table.tsx                           # Basic table
├── TableShared.tsx                     # Shared table utilities
├── Tabs.tsx                            # Tab navigation
├── Textarea.tsx                        # Multi-line text input
├── Tooltip.tsx                         # Hover tooltips
└── index.ts                            # Barrel exports
```

### 5.5 State Management

```
src/renderer/src/stores/               # Zustand state stores
├── contactFormStore.ts                 # Contact form wizard state
├── uiStore.ts                          # Global UI state (modals, panels, etc.)
└── index.ts                            # Barrel exports

src/renderer/src/contexts/             # React context providers
└── ConfirmationModalContext.tsx         # Global confirmation modal context
```

### 5.6 IPC Client Layer

```
src/renderer/src/ipc/                  # Renderer-side IPC wrappers
├── createIPCClient.ts                  # Generic IPC client factory
├── clients.ts                          # Pre-built IPC clients by domain
├── contactsClient.ts                   # Contact-specific IPC client
├── operations/                         # Operation-specific IPC wrappers
├── __tests__/                          # IPC client tests
└── index.ts                            # Barrel exports
```

### 5.7 Frontend Services

```
src/renderer/src/services/            # Frontend-only services
├── AnalyticsService.ts                 # Client-side analytics
├── LinkedInEnhancementService.ts       # LinkedIn enrichment coordination
├── UnifiedDataService.ts               # Unified data access layer
├── domain/                             # Domain-specific frontend services
└── __tests__/                          # Frontend service tests
```

---

## 6. Test Structure

The test suite contains 524 test files organized by test type. Tests use Vitest for unit and integration tests, and Playwright for E2E tests. All backend tests use real in-memory SQLite databases rather than mocks.

```
tests/
├── unit/                               # Unit tests (isolated component/function testing)
│   ├── components/                         # React component tests
│   ├── handlers/                           # IPC handler tests
│   ├── hooks/                              # Custom hook tests
│   ├── repositories/                       # Repository tests (in-memory SQLite)
│   ├── services/                           # Service logic tests
│   ├── stores/                             # Zustand store tests
│   ├── connectors/                         # Connector tests
│   ├── contracts/                          # Contract validation tests
│   ├── database/                           # Database operation tests
│   ├── electron/                           # Electron process tests
│   ├── helpers/                            # Helper function tests
│   ├── ipc/                                # IPC client tests
│   ├── pages/                              # Page component tests
│   ├── renderer/                           # Renderer utility tests
│   ├── security/                           # Security function tests
│   ├── types/                              # Type guard tests
│   ├── utils/                              # Utility function tests
│   ├── validation/                         # Validation logic tests
│   ├── oauth/                              # OAuth handler tests
│   ├── preload/                            # Preload script tests
│   └── performance/                        # Performance utility tests
│
├── integration/                        # Integration tests (multi-component with real DB)
│   ├── kg/                                 # Knowledge Graph integration tests
│   ├── handlers/                           # Handler integration tests
│   ├── services/                           # Service integration tests
│   ├── workflows/                          # Workflow end-to-end tests
│   ├── company/                            # Company workflow tests
│   ├── contact/                            # Contact workflow tests
│   ├── deduplication/                      # Dedup pipeline tests
│   ├── graph/                              # Graph traversal tests
│   ├── vector/                             # Vector search tests
│   └── ...                                 # 60+ integration test files
│
├── e2e/                                # Playwright E2E tests
│   ├── fixtures/                           # Test fixtures and data
│   ├── pages/                              # Page object models
│   ├── specs/                              # E2E test specifications
│   ├── helpers/                            # E2E test helpers
│   ├── utils/                              # E2E utility functions
│   ├── settings/                           # Settings E2E tests
│   ├── screenshots/                        # Screenshot capture tests
│   ├── visual-baselines/                   # Visual regression baselines
│   └── ...                                 # 50+ E2E test files
│
├── performance/                        # Performance benchmarks
│   ├── baselines/                          # Performance baselines
│   ├── utils/                              # Benchmark utilities
│   ├── deduplication.test.ts               # Dedup performance benchmarks
│   └── gmailSuggestions.test.ts            # Gmail suggestion performance
│
├── security/                           # Security tests
│   ├── AppSecurityService.test.ts          # Application security validation
│   └── simpleAuthorization.test.ts         # Authorization rule tests
│
├── setup/                              # Test configuration
├── helpers/                            # Shared test utilities and helpers
├── factories/                          # Test data factories
├── builders/                           # Test data builders
├── fixtures/                           # Shared test fixtures
├── __mocks__/                          # Module mocks
├── shims/                              # Module shims for test environment
├── examples/                           # Example tests
├── manual/                             # Manual test scripts
├── benchmarks/                         # Additional benchmark tests
├── scripts/                            # Test automation scripts
├── services/                           # Test service utilities
├── system/                             # System-level tests
└── utils/                              # Test utility functions
```

### Test Infrastructure

| Concern | Tool | Configuration |
|---------|------|---------------|
| Unit and Integration | Vitest | `vitest.config.ts` |
| E2E | Playwright | `playwright.config.ts` |
| Coverage | Vitest + c8/istanbul | `npm run test:coverage` |
| Mocking | Vitest mock system | `tests/__mocks__/` |
| Database | Real in-memory SQLite | `tests/setup/` |

---

## 7. Configuration Files

### Build and Toolchain

| File | Purpose |
|------|---------|
| `electron.vite.config.js` | 3-target Vite build (main: ESM, preload: CJS, renderer: SPA) |
| `electron-builder.config.js` | Desktop app packaging (DMG, NSIS, AppImage) |
| `tsconfig.json` | Root TypeScript configuration with path aliases |
| `tsconfig.main.json` | Main process TypeScript (Node.js 22, ESM) |
| `tsconfig.renderer.json` | Renderer process TypeScript (browser, DOM) |
| `tsconfig.test.json` | Test TypeScript configuration |
| `tsconfig.eslint.json` | ESLint-specific TypeScript settings |

### Code Quality

| File | Purpose |
|------|---------|
| `eslint.config.js` | ESLint flat config (--max-warnings=0 enforced) |
| `.prettierrc.json` | Prettier code formatting rules |
| `.lintstagedrc.js` | Lint-staged pre-commit hook configuration |

### Styling

| File | Purpose |
|------|---------|
| `postcss.config.cjs` | PostCSS plugins (Tailwind v4) |
| `tailwind.config.cjs` | Tailwind CSS configuration |
| `tailwind.dev.config.cjs` | Tailwind dev-mode configuration |

### Testing

| File | Purpose |
|------|---------|
| `vitest.config.ts` | Vitest runner configuration (unit + integration) |
| `vitest.shims.d.ts` | Vitest type shims |
| `playwright.config.ts` | Playwright E2E test configuration |
| `playwright-simple.config.ts` | Simplified Playwright config for quick runs |
| `cypress.config.ts` | Cypress configuration (legacy, being replaced by Playwright) |

### CI/CD Workflows

```
.github/workflows/
├── optimized-unified-ci-cd.yml        # Primary CI/CD: lint, typecheck, test, build
├── quality-gate.yml                    # Code quality enforcement gate
├── native-modules-check.yml           # Native module compatibility verification
├── legacy-check.yml                    # Legacy code pattern detection
├── release.yml                         # Automated release pipeline
├── release-production.yml              # Production release with signing
└── claude-code-review.yml              # AI-assisted code review
```

### Storybook

```
.storybook/
├── main.ts                             # Storybook 9 config: stories, addons, framework
├── preview.tsx                         # Global decorators, mock Electron API
├── tailwind.css                        # Storybook Tailwind styles
└── vitest.setup.ts                     # Storybook test setup
```

### Other Root Configuration

| File | Purpose |
|------|---------|
| `package.json` | Dependencies, 130+ scripts, engine requirements (Node 22+) |
| `.mcp.json` | Model Context Protocol configuration |
| `.legacy-baseline.json` | Legacy code detection baseline |
| `.electron-rebuild.config.js` | Native module rebuild configuration |
| `proxy.config.json` | Development proxy configuration |

---

## 8. Build Artifacts and Output Directories

These directories are generated during build and are excluded from version control via `.gitignore`.

| Directory | Contents | Generated By |
|-----------|----------|-------------|
| `dist/` | Compiled renderer SPA (HTML, JS, CSS, assets) | `electron-vite build` (renderer target) |
| `dist-electron/main/` | Compiled main process bundle (ESM) | `electron-vite build` (main target) |
| `dist-electron/preload/` | Compiled preload script (CJS) | `electron-vite build` (preload target) |
| `release/` | Packaged desktop installers (DMG, EXE, AppImage) | `electron-builder` |
| `node_modules/` | Installed npm dependencies | `npm install` |
| `coverage/` | Test coverage reports | `npm run test:coverage` |
| `playwright-report/` | Playwright HTML test reports | `npx playwright test` |
| `ai-models-cache/` | Downloaded AI model weights (Transformers.js) | Runtime download on first use |
| `.logs/` | Application log files | Runtime logging |

---

## 9. File Count Summary Table

| Category | Location | Count | Description |
|----------|----------|------:|-------------|
| **Source (TypeScript/TSX)** | `src/` | 1,196 | All application source files |
| -- Components (TSX) | `src/renderer/src/components/` | 361 | React component files |
| -- Component directories | `src/renderer/src/components/*/` | 36 | Feature-organized subdirectories |
| -- Custom hooks | `src/renderer/src/hooks/` | 89 | React custom hooks |
| -- Page components | `src/renderer/src/pages/` | 27 | Route-level page components |
| -- Services (backend) | `src/services/` | 194 | Business logic services |
| -- Electron (main process) | `src/electron/` | 60 | Main process modules |
| -- IPC handlers | `src/electron/handlers/migrated/` | 25 | Handler modules (plus 6 contact sub-handlers) |
| -- Repositories | `src/repositories/` | 24 | Data access layer files |
| -- Database migrations | `src/database/migrations/` | 17 | Schema migration files |
| -- Global types | `src/types/` | 20+ | Shared TypeScript type definitions |
| -- Utilities | `src/utils/` | 60+ | Shared utility modules |
| **Tests** | `tests/` | 524 | All test files |
| -- Unit tests | `tests/unit/` | ~300 | Isolated unit tests |
| -- Integration tests | `tests/integration/` | ~100 | Multi-component integration tests |
| -- E2E tests | `tests/e2e/` | ~70 | Playwright end-to-end tests |
| -- Performance tests | `tests/performance/` | ~10 | Performance benchmarks |
| -- Security tests | `tests/security/` | 2 | Security validation tests |
| **Documentation** | `docs/` | 210 | Markdown documentation files |
| **Scripts** | `scripts/` | 345 | Build, utility, and automation scripts |
| **CI/CD Workflows** | `.github/workflows/` | 7 | Active GitHub Actions workflows |
| **Storybook Config** | `.storybook/` | 4 | Component development environment |
| **AI Prompt Templates** | `src/prompts/` | 4 | YAML prompt definitions |

### Total Project Scale

| Metric | Value |
|--------|------:|
| Total TypeScript/TSX source files | 1,196 |
| Total test files | 524 |
| Total documentation files | 210 |
| Total scripts | 345 |
| Database tables (Knowledge Graph) | 3 |
| Core KG services (facades) | 4 |
| Specialized sub-services | 20+ |
| IPC handler modules | 31 |
| React custom hooks | 89 |
| npm scripts | 130+ |
| CI/CD workflows | 7 |
