<!--
Version Change: 1.1.0 → 1.2.0 (ALIGN WITH ARCHITECTURE SPINE)
Modified Sections: Principle I (satellite tables), Principle VIII (local models),
  Service Architecture Standards, IPC Handler Standards, Knowledge Graph Schema,
  Constitutional Authority
Reason: the "7 services / 7 handler files / 3 tables ONLY" model was withdrawn by
  _bmad-output/planning-artifacts/architecture.md (AD-1, AD-4, AD-7, AD-17 and the
  "Withdrawn (2026-02-04)" table). Spec-kit plans still gate on this file
  (.specify/templates/plan-template.md "Constitution Check"), so it is corrected
  in place rather than retired.

Previous: 1.0.0 → 1.1.0 (WORKFLOW METADATA EXCEPTION)
Modified Principles: I. Knowledge Graph First - Added workflow metadata exception
Added Sections: Approved Workflow Tables list under Principle I
Removed Sections: None
Templates Requiring Updates:
  ⏳ .specify/templates/plan-template.md - Add Workflow Metadata justification guidance
  ✅ .specify/templates/spec-template.md - Validated alignment with principles
  ✅ .specify/templates/tasks-template.md - Validated task structure aligns with testing principles
Follow-up TODOs: Review future features for similar workflow metadata patterns
-->

# PersonalFlow CRM Constitution

> **Precedence:** the architecture spine [`_bmad-output/planning-artifacts/architecture.md`](../../_bmad-output/planning-artifacts/architecture.md) (AD-1 and up) wins wherever this file disagrees with it. This file holds the strategic principles that spec-kit plans check against; the spine holds the binding architecture rules. Do not implement anything the spine lists under "Withdrawn".

## Core Principles

### I. Knowledge Graph First

**Everything is an entity.** Durable CRM data MUST be stored in the Knowledge Graph (`entities`, `relations`, `observations`) plus migration-backed satellite tables (spine AD-1, AD-17). No relational CRM schema SHALL be introduced beside the graph, and no data SHALL bypass it through ad-hoc storage mechanisms.

**Exception - Workflow Metadata Tables**: Specialized tables MAY be created for workflow orchestration, audit trails, and batch processing when:
1. The data is transient/operational rather than core business entities
2. Relational queries (filtering, sorting, time-based expiration) would be inefficient via KG traversal
3. The tables do NOT duplicate entity data but reference entities by ID
4. A constitutional justification is documented in the feature's plan.md Complexity Tracking section

**Satellite tables**: the current set is whatever `src/database/migrations/` creates (enumerate it; do not keep a list here). The v1.1.0 examples were duplicate_groups, duplicate_group_members, merge_history, contact_snapshots.

**Rationale**: Eliminates data duplication, ensures flexibility, enables rich relationship traversal, and maintains a single source of truth. The Knowledge Graph architecture is the foundational pattern that enables PersonalFlow's flexibility and scalability.

### II. Privacy by Design (NON-NEGOTIABLE)

**Local-first storage MUST be the default.** All user data SHALL be stored locally with AES-256 encryption. Cloud synchronization is OPTIONAL and MUST be explicitly opt-in with end-to-end encryption. No sensitive data SHALL be transmitted to external services without explicit user consent.

**Rationale**: PersonalFlow targets privacy-conscious professionals and regulated industries. Privacy is not a feature—it is a fundamental requirement that cannot be compromised.

### III. Repository Pattern for Data Access

**Services MUST NOT directly access the database.** All database operations SHALL go through repository classes (EntityRepository, RelationRepository) that implement the IRepository interface. Direct SQL execution in services is PROHIBITED except in repositories.

**Rationale**: Provides database abstraction, improves testability through mockability, enables query optimization and caching, and maintains consistent data access patterns across the codebase.

### IV. SOLID Principles for Service Design

**Single Responsibility**: Each service SHALL have one clear purpose. Services exceeding 1,000 lines SHOULD be evaluated for splitting.

**Open/Closed**: Services MUST be open for extension (through inheritance/composition) but closed for modification.

**Liskov Substitution**: Service implementations MUST be substitutable through their interfaces.

**Interface Segregation**: Service interfaces MUST be focused—no client should depend on methods it doesn't use.

**Dependency Injection**: Services MUST receive dependencies through constructors (DatabaseService, RepositoryManager) rather than creating them internally.

**Rationale**: Maintains code quality, enables testability, facilitates parallel development, and prevents monolithic service files. The ContactWorkflowService split (1,727 → 719 lines) demonstrates this principle's value.

### V. Test-First Development

**TDD cycle MUST be followed**: Write tests → Tests fail → Implement → Tests pass → Refactor.

**Test coverage requirements**:
- Unit tests: Core business logic MUST have unit tests
- Integration tests: Knowledge Graph operations MUST have integration tests with real SQLite
- Contract tests: IPC handlers and service interfaces SHOULD have contract tests

**Rationale**: Ensures code quality, prevents regressions, documents intended behavior, and enables confident refactoring. The Knowledge Graph migration succeeded due to comprehensive test coverage (136 tests across unit/integration).

### VI. Type Safety and Validation

**TypeScript strict mode MUST be enabled.** All code MUST pass `npm run typecheck` before commit. IPC handlers MUST use Zod schemas for request validation. Backend MUST use snake_case; Frontend MUST use camelCase with transformer layer for conversion.

**Rationale**: Prevents runtime errors, provides better IDE support, documents data contracts, and catches bugs at compile time. The snake_case/camelCase separation maintains consistency with platform conventions (SQL vs JavaScript).

### VII. Security First

**Input validation**: All external inputs (IPC, API, user input) MUST be validated using Zod schemas.

**Credential management**: OAuth credentials MUST use SecureConfigService with system keychain integration.

**PII handling**: Sensitive data MUST be sanitized before logging. User consent MUST be tracked for all data collection.

**Dependency auditing**: `npm audit` MUST be run regularly and vulnerabilities addressed.

**Rationale**: PersonalFlow handles sensitive personal and professional relationship data. Security vulnerabilities could compromise user privacy and trust.

### VIII. Local-First AI

**AI processing MUST be local by default.** Use local models (Transformers.js / ONNX; current models are named in the spine's Stack section) for entity extraction, embeddings, and deduplication, run outside the writer process (spine AD-14). External AI APIs (GPT-4/Claude) are OPTIONAL and MUST be explicitly opt-in.

**Rationale**: Aligns with privacy-first principles. Users should not be forced to send data to external services for core CRM functionality.

## Service Architecture Standards

### Facades, Specialists, Repositories

There is no fixed service count. The "7 services" model is withdrawn (spine, "Withdrawn (2026-02-04)"). Enumerate `src/services/kg/` rather than trusting a list.

**Facades**: `*ServiceFacade` classes (entity, relationship, search, and others) are the entry points handlers and other services call.

**Specialists**: focused services behind the facades and under `src/services/kg/workflows/` (deduplication, merge, import, and others) each own one job.

**Repositories**: all SQL lives in `src/repositories/` (Principle III).

**Plugins**: integrations live in `src/plugins/` and receive capabilities through `PluginContext`; they do not construct core services (spine AD-8, AD-9).

**Composition**: services are wired in the composition root `src/core/composition/`, not a DI container (spine AD-7).

**Errors**: domain services throw typed errors; IPC handlers convert them to `ServiceResult` (spine AD-6).

**Rule**: Services SHOULD NOT exceed 1,000 lines. Extract specialized services when the threshold is approached.

## IPC Handler Standards

### Unified Handler Pattern

**No fixed handler-file count**: handlers live in `src/electron/handlers/migrated/`; enumerate the directory.

**Factory pattern REQUIRED**: All handlers MUST register through `IPCHandlerFactory` with Zod schemas, and each new channel MUST be added to the security allowlist, the preload module, and the contract-integrity snapshot in the same change (spine AD-4; checker `npm run validate:ipc`).

**Validation MANDATORY**: All IPC requests MUST be validated with Zod schemas before processing.

**Error handling**: All handlers MUST return ServiceResult type with success/error discrimination.

## Database Standards

### Knowledge Graph Schema

**Core tables**: entities, relations, observations, plus migration-backed satellite tables (spine AD-1, AD-17). The "3 tables ONLY" rule is withdrawn.

**New tables** MUST ship as migrations and MUST NOT duplicate entity data; justify them in the feature's plan.md (Principle I).

**Foreign keys MUST be enabled**: `PRAGMA foreign_keys = ON` in all database connections.

**Migrations REQUIRED**: All schema changes MUST use Umzug migrations with up/down functions.

### Naming Conventions

**Database/Backend**: snake_case (first_name, last_name, is_current, created_at)

**Frontend**: camelCase (firstName, lastName, isCurrent, createdAt)

**Transformer layer**: MUST convert between conventions (entityToContact, contactToEntity)

## Testing Standards

### Test Organization

**Unit tests**: `tests/unit/` - Mocked dependencies, fast execution

**Integration tests**: `tests/integration/` - Real SQLite :memory: databases

**Contract tests**: `tests/contract/` - IPC handler and service interface tests

**E2E tests**: `tests/e2e/` - Full Electron application flows with Playwright

### Test Requirements

**Real databases**: Integration tests MUST use real SQLite (:memory:) rather than mocks.

**Foreign keys**: Integration tests MUST enable `PRAGMA foreign_keys = ON`.

**Cleanup**: All tests MUST clean up resources (close databases, clear caches) in afterEach.

**Performance validation**: Integration tests SHOULD include performance benchmarks for critical paths.

## Code Quality Gates

### Pre-Commit Requirements

**TypeScript validation**: `npm run typecheck:main` and `npm run typecheck:renderer` MUST pass.

**Linting**: `npm run lint` MUST pass with --max-warnings=0.

**Tests**: Relevant unit tests MUST pass before commit.

### Pre-Push Requirements

**All tests**: Full test suite (`npm test`) MUST pass.

**Build validation**: `npm run build` MUST succeed.

**Migration check**: `npm run migration:pending` should be reviewed.

## Documentation Standards

### Temporary Planning Documents

**Location**: `.scratch/` (git-ignored) for active development planning.

**Lifecycle**: Create during development → Implement feature → Document in /docs → DELETE from .scratch

**Source of truth**: `/docs/04-specification/` for technical specs, `/docs/05-implementation/` for implementation details.

**Rule**: .scratch/ documents MUST NOT be committed to git.

### Permanent Documentation

**Code comments**: Focus on WHY, not WHAT. Avoid obvious comments.

**ADRs**: Architectural decisions MUST be documented in /docs/architecture-decisions/

**API documentation**: Public service methods SHOULD have JSDoc comments.

**README updates**: Feature additions MUST update relevant README sections.

## Complexity Management

### File Size Limits

**Service files**: SHOULD NOT exceed 1,000 lines. Evaluate for splitting if approaching.

**Component files**: SHOULD NOT exceed 500 lines. Extract sub-components if approaching.

**Test files**: No hard limit, but consider splitting by test suite if exceeding 800 lines.

### Dependency Management

**Minimize dependencies**: Evaluate necessity before adding new npm packages.

**Security audits**: Run `npm audit` regularly and address vulnerabilities promptly.

**Bundle size**: Monitor Electron bundle size—avoid heavy dependencies that impact startup time.

## Governance

### Constitutional Authority

This constitution supersedes informal development practices, with one exception: the architecture spine (`_bmad-output/planning-artifacts/architecture.md`) takes precedence over this file where they conflict. Fix this file when such a conflict is found.

### Amendment Process

**Proposal**: Amendments MUST be proposed with clear rationale and impact analysis.

**Review**: Amendments MUST be reviewed by project maintainers.

**Documentation**: Approved amendments MUST update version number (semantic versioning) and propagate changes to dependent templates.

**Migration**: Breaking amendments MUST include migration plan for existing code.

### Version Semantics

**MAJOR**: Backward incompatible principle removals/redefinitions (e.g., removing Knowledge Graph requirement)

**MINOR**: New principles added or material expansions (e.g., adding new mandatory service pattern)

**PATCH**: Clarifications, wording improvements, typo fixes, non-semantic refinements

### Compliance Review

**Pull request reviews**: MUST verify constitutional compliance.

**Architecture reviews**: Major features MUST have architecture review checking constitutional alignment.

**Refactoring**: Code not meeting constitutional standards SHOULD be refactored when touched.

### Guidance Integration

Runtime development guidance for AI assistants (Claude Code) is maintained in `CLAUDE.md`. This file provides tactical implementation patterns while the constitution defines strategic principles.

**Version**: 1.2.0 | **Ratified**: 2025-11-04 | **Last Amended**: 2026-11-13
