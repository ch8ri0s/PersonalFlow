# PersonalFLOW Documentation Index

> Privacy-focused desktop application with Knowledge Graph-first architecture

**Getting started?** See the [Development Guide](./development-guide.md) for setup, commands, and patterns.

---

## Product Vision

| Document | Description |
|----------|-------------|
| [Product Vision](./00-vision/product-vision.md) | Core product vision and philosophy |
| [User Personas](./00-vision/personas.md) | Target user personas and use cases |
| [KG Architecture Overview](./02-epics/00-overview.md) | Knowledge Graph architecture and epic overview |

Epics, stories, and PRD are managed in [`_bmad-output/`](../_bmad-output/planning-artifacts/) (product planning workflow).

---

## Technical Specifications

| Document | Description |
|----------|-------------|
| [Architecture Overview](./04-specification/00-architecture-overview.md) | System architecture and layers |
| [Service Architecture](./04-specification/01-service-architecture.md) | Service facade pattern and decomposition |
| [Data Architecture](./04-specification/02-data-architecture.md) | KG schema, entities, relations, observations |
| [Contact Modal Workflow](./04-specification/03-contact-modal-workflow-architecture.md) | Multi-step modal data flow |
| [Vector Architecture](./04-specification/04-vector-architecture.md) | Embedding storage and vector search |
| [Network Graph](./04-specification/05-network-graph-architecture.md) | Network visualization architecture |

### Patterns (`04-specification/patterns/`)

| Document | Description |
|----------|-------------|
| [Naming Conventions](./04-specification/patterns/naming-conventions.md) | Backend snake_case / Frontend camelCase |
| [KG Development Patterns](./04-specification/patterns/kg-development-patterns.md) | Entity creation, relationships, queries |
| [Component Patterns](./04-specification/patterns/component-patterns.md) | React component conventions |
| [Contact Deduplication](./04-specification/patterns/contact-deduplication-system.md) | Deduplication system design |
| [Dependency Injection](./04-specification/patterns/dependency-injection-pattern.md) | DI pattern |
| [Repository Pattern for Integrations](./04-specification/patterns/repository-pattern-for-integrations.md) | Sync state repository pattern |
| [Request Context](./04-specification/patterns/request-context-implementation.md) | RequestContext pattern |
| [Contact Workflow](./04-specification/patterns/streamlined-contact-workflow-architecture.md) | Contact workflow architecture |
| [Testing Conventions](./04-specification/patterns/testing-conventions.md) | Test naming and structure |

### Data Models (`04-specification/data-models/`)

| Document | Description |
|----------|-------------|
| [CRM Ontology](./04-specification/data-models/personalflow-crm-ontology.ttl) | OWL/TTL ontology |
| [Database Schema](./04-specification/data-models/personalflow-crm-schema.dbml) | DBML schema |
| [SQL to Graph Mapping](./04-specification/data-models/sql-to-graph-mapping.md) | SQL ↔ KG mapping |
| [Vector Search](./04-specification/data-models/vector-search-knowledge-graph-recommendations.md) | Vector search recommendations |
| [Electron Vector Search](./04-specification/data-models/electron-vector-search-implementation.md) | Electron vector search impl |

### Testing (`04-specification/testing/`)

| Document | Description |
|----------|-------------|
| [Testing Strategy](./04-specification/testing/testing-strategy.md) | Overall test strategy |
| [KG Test Patterns](./04-specification/testing/knowledge-graph-test-patterns.md) | KG-specific test patterns |
| [Mock Architecture](./04-specification/testing/mock-architecture-patterns.md) | Mock patterns |
| [KG Optimizations Testing](./04-specification/testing/kg-optimizations-testing.md) | Performance test patterns |

### Diagrams (`04-specification/diagrams/`)

PlantUML diagrams: system context, service architecture, data model, security, integration, deployment.

---

## Implementation

| Document | Description |
|----------|-------------|
| [Implementation Summary](./05-implementation/IMPLEMENTATION_SUMMARY.md) | Overall implementation status |
| [Observability Guide](./05-implementation/observability-guide.md) | Logging, metrics, and Opik LLM observability |
| [Service Facade Migrations](./05-implementation/service-facade-migrations.md) | Monolithic → facade migration |
| [Database Performance](./05-implementation/database-performance-optimizations.md) | Indexes, PRAGMAs, N+1 fixes |
| [Contact Workflow](./05-implementation/contact-workflow-company-creation.md) | Company creation in contact flow |
| [Vitest 4 Migration](./05-implementation/vitest-4-migration.md) | Vitest migration guide |
| [Native Module Strategy](./05-implementation/NATIVE_MODULE_STRATEGY.md) | Node/Electron ABI caching |
| [Node Version](./05-implementation/NODE_VERSION.md) | Node.js version requirements |
| [IPC Channel Registry](./05-implementation/IPC/IPC_CHANNEL_REGISTRY.md) | IPC channel reference |
| [IPC Migration Guide](./05-implementation/IPC/IPC_HANDLER_MIGRATION_GUIDE.md) | IPC handler migration guide |
| [IPC Summary](./05-implementation/IPC/IPC_HANDLER_IMPLEMENTATION_SUMMARY.md) | IPC handler implementation summary |

---

## Architecture & Operations

| Document | Description |
|----------|-------------|
| [RFC 8252 Compliance](./architecture/RFC-8252-COMPLIANCE.md) | OAuth 2.0 for native apps |
| [Database Encryption](./database-encryption.md) | SQLite encryption implementation |
| [Native Modules Management](./native-modules-management.md) | Native module caching system |
| [Development Guide](./development-guide.md) | Dev setup, commands, patterns |
| [Deployment Guide](./deployment-guide.md) | Build, packaging, release process |

---

## Architecture Decision Records

| ADR | Description |
|-----|-------------|
| [ADR-003](./architecture-decisions/ADR-003-apple-sync-state-storage.md) | Apple Contacts sync state storage |
| [ADR-004](./architecture-decisions/ADR-004-contact-methods-query-optimization.md) | Contact methods query optimization |
| [ADR-005](./architecture-decisions/ADR-005-integration-sync-state-readiness.md) | Integration sync state readiness |
| [ADR-006](./architecture-decisions/ADR-006-data-connector-architecture.md) | Data connector architecture |

---

**Tech Stack**: Electron + React + TypeScript + SQLite (KG) + Tailwind + Vite — version truth is `package.json`, never prose

**Architecture**: Knowledge Graph (entities/relations/observations + satellite tables) → service facades → specialized services → factory IPC handlers (enumerate the dirs — don't trust counts)
