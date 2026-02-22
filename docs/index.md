# PersonalFLOW Documentation Index

> Privacy-focused desktop application with Knowledge Graph-first architecture

---

## Project Documentation (Generated)

These documents provide a comprehensive, AI-retrievable reference for the entire PersonalFLOW codebase. Generated via exhaustive scan on 2026-01-28.

| Document | Description | Size |
|----------|-------------|------|
| [Project Overview](./project-overview.md) | Executive summary, product vision, architecture overview, tech stack, key features, target users | 23 KB |
| [Architecture](./architecture.md) | System layers, KG schema, service facade pattern, IPC pipeline, AI/ML system, security, performance, data flow diagrams, ADRs | 52 KB |
| [Source Tree Analysis](./source-tree-analysis.md) | Annotated directory tree for all source, test, config, and build files with file counts | 59 KB |
| [Component Inventory](./component-inventory.md) | Complete React component catalog (361 TSX), 89 hooks, pages, routes, state management, UI library, Storybook | 59 KB |
| [Data Models](./data-models.md) | Knowledge Graph schema (3 core + 8 operational tables), 18 entity types, 19 relation types, 40+ indexes, migrations, vector embeddings, TypeScript types | 49 KB |
| [Development Guide](./development-guide.md) | Prerequisites, quick start, commands, project structure, patterns, testing, CI/CD, environment, common tasks, troubleshooting | 36 KB |
| [Deployment Guide](./deployment-guide.md) | Build system, packaging, platform builds (macOS/Windows/Linux), CI/CD pipelines, release process, auto-update, database deployment, security | 34 KB |

---

## Product Vision and Roadmap

| Document | Description |
|----------|-------------|
| [Product Vision](./00-vision/product-vision.md) | Core product vision and philosophy |
| [User Personas](./00-vision/personas.md) | Target user personas and use cases |
| [Epic Map](./01-roadmap/epic-map.md) | Feature roadmap and epic prioritization |
| [KG Architecture Overview](./02-epics/00-overview.md) | Knowledge Graph architecture and epic overview |

---

## Epics and User Stories

| Epic | Directory | Description |
|------|-----------|-------------|
| 01 - Contact Management | [02-epics/01-contact-management/](./02-epics/01-contact-management/) | Contact CRUD, company linking, enrichment, validation |
| 02 - Company Intelligence | [02-epics/02-company-intelligence/](./02-epics/02-company-intelligence/) | Company extraction, classification, enrichment |
| 03 - Gmail Integration | [02-epics/03-gmail-integration/](./02-epics/03-gmail-integration/) | OAuth, suggestions, bulk operations, rate limiting |
| 04 - Contact Deduplication | [02-epics/04-contact-deduplication/](./02-epics/04-contact-deduplication/) | Duplicate detection, merge, LLM-powered dedup |
| 05 - CSV Import/Export | [02-epics/05-csv-import-export/](./02-epics/05-csv-import-export/) | Bulk import, format detection, validation, export |
| 06 - Analytics & Observability | [02-epics/06-analytics-observability/](./02-epics/06-analytics-observability/) | LLM monitoring, A/B testing, performance dashboards |

---

## Technical Specifications

| Document | Description |
|----------|-------------|
| [04-specification/](./04-specification/) | Technical specifications and patterns |
| [Naming Conventions](./04-specification/patterns/naming-conventions.md) | Backend snake_case / Frontend camelCase rules |
| [KG Development Patterns](./04-specification/patterns/kg-development-patterns.md) | Entity creation, relationships, queries |

---

## Implementation Records

| Document | Description |
|----------|-------------|
| [05-implementation/](./05-implementation/) | Implementation details and reports |
| [Service Facade Migrations](./05-implementation/service-facade-migrations.md) | Monolithic to facade pattern migration (6,882 -> 1,252 lines) |
| [Database Performance](./05-implementation/database-performance-optimizations.md) | Index strategy, PRAGMA tuning, N+1 fixes |
| [IPC Handler Implementation](./05-implementation/IPC/) | IPC handler implementation reports |

---

## Additional Documentation

| Document / Directory | Description |
|----------------------|-------------|
| [Architecture Decisions](./architecture-decisions/) | ADR records |
| [Architecture Details](./architecture/) | Architecture deep-dives |
| [API Documentation](./api/) | API reference |
| [Diagrams](./diagrams/) | System diagrams |
| [Patterns](./patterns/) | Design pattern references |
| [Testing](./testing/) | Test strategy and guides |
| [User Guide](./user-guide/) | End-user documentation |
| [Security Reviews](./06-reviews/) | Security audit reports |
| [Database Encryption](./database-encryption.md) | Encryption implementation |
| [Native Modules](./native-modules-management.md) | Native module management |

---

## Quick Reference

**Tech Stack**: Electron 38 | React 19 | TypeScript 5.9 | SQLite (KG) | Tailwind CSS v4 | Vite 7

**Architecture**: Knowledge Graph (3 tables) -> 7 Service Facades -> 20+ Specialized Services -> 7 IPC Handlers -> 150+ Channels

**Scale**: 1,196 source files | 524 test files | 210 docs | 345 scripts | 89 hooks | 361 components

---

*Generated by BMAD Document Project workflow (exhaustive scan) on 2026-01-28*
