---
stepsCompleted:
  - 1
workflowType: 'epics'
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
status: draft
---

# PersonalFlow - Architecture Remediation Epic Breakdown

## Overview

This document provides a separate epic and story breakdown for architecture remediation work in PersonalFlow. It is intentionally isolated from product feature planning and focuses on converging the implemented architecture toward the intended service, IPC, and maintainability model.

## Requirements Inventory

### Functional Requirements

FR1: The system must provide one shared composition root for Electron, MCP, and the host-governed connector runtime, with runtime-specific adapters layered on top rather than separate manual service assembly paths.

FR2: The system must replace the broad cast-heavy Services bag with smaller typed service containers that express actual ownership and runtime dependencies.

FR3: The system must establish a single canonical transport contract source of truth from which preload bindings, connector-contributed IPC channels, local HTTP route registration, allowlists, and validation checks can be derived.

FR4: The system must remove contract drift between preload bindings and handler registrations, including mismatched channel names and stale compatibility aliases.

FR5: Each business capability must have a single authoritative owner, including merge, bulk import, contact lifecycle, validation, workflow execution persistence, connector lifecycle, and connector-private operational state.

FR6: The system must consolidate validation responsibilities into one coherent validation package with submodules by concern rather than parallel validation services.

FR7: The system must enforce the repository and persistence boundary so schema creation, persistence logic, and raw SQL do not live inside orchestration services, handlers, or connectors without an explicit approved capability exception.

FR8: The production source tree must exclude backup files, example scaffolding, and legacy compatibility stubs that are not part of the active runtime architecture.

FR9: The system must add architecture governance checks that prevent new drift in transport contracts, service composition, connector boundaries, ownership rules, and source-tree hygiene.

FR10: The remediation must preserve user-visible behavior during migration and support incremental rollout without blocking ongoing feature work.

### NonFunctional Requirements

NFR1: No functional regression in existing user-facing behavior during architecture convergence.

NFR2: All new composition and contract boundaries must be statically typed; no new `any` types may be introduced in service container contracts.

NFR3: Architecture remediation must be incremental and deployable in slices, with each slice independently testable and reversible.

NFR4: IPC validation and composition validation must be executable in CI and produce reliable results with low false-positive noise.

NFR5: Runtime startup behavior for Electron and MCP must remain within existing operational expectations after composition-root convergence.

NFR6: Security-sensitive boundaries, especially IPC channel exposure, must move toward stricter central governance rather than looser compatibility-based expansion.

NFR7: Source-tree cleanup must not remove artifacts still required by tests or runtime without an explicit replacement path.

NFR8: Service ownership changes must preserve the existing KG-first direction and must not reintroduce relational-service drift.

### Additional Requirements

- Preserve the validated architecture decisions already present in the main architecture document: KG 3-table model, repository pattern, IPC handler factory, local-first AI, and facade-oriented decomposition.
- Favor convergence over rewrite: remediate the highest-risk boundaries first instead of replacing the architecture wholesale.
- Maintain compatibility with existing Electron and MCP entrypoints while migrating them behind a shared bootstrap path.
- Evolve the existing connector architecture into a host-governed connector runtime rather than introducing a competing extension model.
- Treat handler registration metadata plus connector manifests as the preferred authority for transport contract generation and validation.
- Keep the host authoritative for OAuth, IPC assembly, HTTP server ownership, secure storage, and lifecycle management.
- Allow connectors to persist only namespaced operational state by default; shared KG persistence remains host-governed.
- Keep runtime-specific concerns explicit: Electron owns windowing, OAuth, and renderer integration; MCP owns headless access and concurrency-safe local operation.
- Ensure all compatibility layers that remain after remediation have a named owner and an exit condition.

### UX Design Requirements

UX-DR1: Architecture remediation must not degrade Cmd+K search, settings workflows, or existing contact-detail interactions during migration.

UX-DR2: Any IPC contract migration must preserve existing renderer-facing APIs until replacement bindings are available.

UX-DR3: Cleanup of AI, settings, and workflow surfaces must preserve current user-visible feedback patterns, including notifications and settings explanations.

UX-DR4: Architecture governance work should improve development confidence without increasing friction for routine UI or backend changes.

### FR Coverage Map

| FR   | Epic                 | Description                                                      |
| ---- | -------------------- | ---------------------------------------------------------------- |
| FR1  | Architecture Epic A1 | Shared composition root for Electron, MCP, and connector runtime |
| FR2  | Architecture Epic A1 | Replace broad Services bag with typed containers                 |
| FR3  | Architecture Epic A2 | Canonical transport contract source of truth                     |
| FR4  | Architecture Epic A2 | Remove preload and handler contract drift                        |
| FR5  | Architecture Epic A3 | Single authoritative owner per capability                        |
| FR6  | Architecture Epic A3 | Consolidated validation package                                  |
| FR7  | Architecture Epic A4 | Repository and persistence boundary enforcement                  |
| FR8  | Architecture Epic A4 | Production source-tree cleanup                                   |
| FR9  | Architecture Epic A5 | Architecture governance checks                                   |
| FR10 | Architecture Epic A5 | Incremental rollout with preserved behavior                      |

## Epic List

1. Architecture Epic A1: Composition Root and Connector Runtime Convergence
2. Architecture Epic A2: Transport Contract Canonicalization
3. Architecture Epic A3: Domain Ownership, Validation, and Connector Capability Simplification
4. Architecture Epic A4: Data Access Boundary, Connector Persistence Rules, and Source Hygiene
5. Architecture Epic A5: Architecture Governance and Drift Prevention

## Architecture Epic A1: Composition Root and Connector Runtime Convergence

Establish one shared, typed service assembly path for Electron, MCP, and the host-governed connector runtime so runtime wiring becomes reliable, explicit, and testable.

### Story A1.1: Create a Shared Core Composition Root

As a developer,
I want Electron, MCP, and the connector runtime host to assemble core services through the same bootstrap path,
So that lifecycle order and dependency wiring do not drift by runtime.

**Acceptance Criteria:**

**Given** the application has separate Electron, MCP, and integration bootstrap paths
**When** core KG, workflow, and connector-host services are bootstrapped
**Then** all runtimes use a shared assembly module for common service construction
**And** runtime-specific concerns remain outside the shared bootstrap layer.

### Story A1.2: Replace the Monolithic Services Bag With Typed Containers

As a developer,
I want smaller typed service containers and host capability packs,
So that dependencies reflect actual ownership instead of a permissive global registry.

**Acceptance Criteria:**

**Given** the current broad Services contract
**When** service consumers are migrated
**Then** they depend on feature-scoped typed containers, runtime ports, or host capability packs
**And** no new `any`-typed entries are added to service container contracts
**And** required fields cannot be satisfied via blanket type casts.

### Story A1.3: Migrate Existing Entry Points Without Behavioral Regression

As a maintainer,
I want the existing Electron and MCP entrypoints plus integration bootstrap to adopt the shared composition root incrementally,
So that remediation can ship without breaking runtime behavior.

**Acceptance Criteria:**

**Given** the existing Electron, MCP, and integration startup flows
**When** they are migrated to the new composition model
**Then** startup behavior remains functionally equivalent
**And** runtime-specific concerns remain explicit
**And** migration can be rolled back in a bounded way if issues are discovered.

## Architecture Epic A2: Transport Contract Canonicalization

Make handler registration metadata plus connector manifests the canonical source of truth for transport contracts so preload, security policy, connector-contributed IPC, local HTTP routes, and validation all converge on the same interface.

### Story A2.1: Define a Canonical Transport Contract Registry

As a backend developer,
I want transport metadata to act as the authoritative contract source,
So that channel names, schemas, route ownership, and exposure policy are not duplicated manually.

**Acceptance Criteria:**

**Given** the current duplicated IPC and local route definitions
**When** a new contract registry is introduced
**Then** channel identity, route identity, validation metadata, and exposure intent are represented in one canonical place
**And** existing handlers and connector contributions can map to it without changing user-facing behavior.

### Story A2.2: Derive Preload Bindings and Allowlists From the Canonical Contract

As a frontend-platform developer,
I want preload bindings, IPC allowlists, and host-mounted route registration to be derived from the canonical contract,
So that contract drift is prevented at the boundary.

**Acceptance Criteria:**

**Given** the preload, security, and local route layers currently maintain transport definitions manually
**When** derivation is implemented
**Then** preload bindings, allowlists, and connector route registration are generated or centrally composed from the canonical contract
**And** duplicated hand-maintained transport lists are removed or reduced to runtime-specific exceptions only.

### Story A2.3: Resolve Existing Contract Drift and Make Validation Actionable

As a maintainer,
I want existing channel mismatches, route ownership drift, and broken validation assumptions resolved,
So that transport validation becomes a trustworthy quality gate.

**Acceptance Criteria:**

**Given** current mismatches such as settings-channel drift and handler detection failures
**When** contract cleanup is completed
**Then** preload-facing channel names align with actual handler registrations
**And** connector-contributed routes align with host-owned server registration
**And** transport validation tooling can detect registered handlers and route contributions reliably
**And** CI fails only on actionable contract issues rather than systemic false positives.

## Architecture Epic A3: Domain Ownership, Validation, and Connector Capability Simplification

Finish decomposition of orchestration, validation, and connector capability responsibilities so each capability has one owner and one coherent policy layer.

### Story A3.1: Assign a Single Service Owner to Each Workflow Capability

As an architect,
I want merge, bulk import, contact lifecycle, and connector lifecycle behavior to have one authoritative owner each,
So that the codebase no longer carries overlapping orchestration models.

**Acceptance Criteria:**

**Given** duplicate capability implementations across generic and specialized workflow services
**When** ownership is clarified
**Then** each capability is assigned to one authoritative service or connector-host owner
**And** overlapping methods in generic orchestration paths are deprecated or removed.

### Story A3.2: Consolidate Validation Into One Package With Submodules

As a developer,
I want validation concerns organized under one coherent package,
So that normalization and validation policy are reused instead of reimplemented.

**Acceptance Criteria:**

**Given** multiple validation services with overlapping responsibility
**When** validation is consolidated
**Then** entity, workflow, and UI-oriented validation live under one package with clear submodules
**And** services receive validators via typed dependencies instead of constructing them ad hoc.

### Story A3.3: Define Connector Persistence Ownership and Workflow Execution Boundaries

As a maintainer,
I want workflow execution persistence and connector-private operational persistence to have explicit ownership rules,
So that table shape, write semantics, and reporting logic do not drift.

**Acceptance Criteria:**

**Given** workflow execution state and connector operational state are currently persisted in overlapping or implicit ways
**When** persistence ownership is unified
**Then** one service or repository owns workflow execution persistence
**And** connector-private state is limited to namespaced operational storage by default
**And** duplicate persistence paths are removed
**And** schema evolution becomes explicit and testable.

## Architecture Epic A4: Data Access Boundary, Connector Persistence Rules, and Source Hygiene

Enforce repository and connector persistence boundaries and clean the source tree so the active production architecture is clear and maintainable.

### Story A4.1: Move Direct Workflow Persistence and SQL Behind Repositories

As a backend developer,
I want raw workflow persistence and connector-owned persistence moved behind repositories or explicit ports,
So that domain services no longer own schema and SQL details.

**Acceptance Criteria:**

**Given** orchestration services and connector-adjacent code currently create tables or execute raw SQL directly
**When** persistence extraction is complete
**Then** schema and query logic live in repositories or explicit data-access abstractions
**And** domain services interact through typed persistence ports.

### Story A4.2: Remove Raw Database Boundary Bypass From Runtime and Handler Paths

As a maintainer,
I want handlers, runtime bootstraps, and connectors to stop reaching through raw database handles unless strictly runtime-specific and explicitly approved,
So that the repository pattern becomes real rather than optional.

**Acceptance Criteria:**

**Given** certain services, bootstraps, and connectors currently reach into raw db handles
**When** boundary enforcement is applied
**Then** only bounded runtime configuration access remains outside repositories
**And** application logic no longer bypasses data-access abstractions for convenience
**And** connector-specific exceptions require a named owner and exit condition.

### Story A4.3: Clean Backup Files, Example Scaffolding, and Legacy Runtime Stubs From Source

As a developer,
I want the production source tree to contain only active runtime code and one authoritative connector runtime model,
So that architectural reasoning is not polluted by artifacts and dead scaffolding.

**Acceptance Criteria:**

**Given** backup files, example artifacts, and legacy compatibility stubs exist under active source paths
**When** source hygiene remediation is completed
**Then** those artifacts are removed, relocated, or explicitly isolated from production runtime discovery
**And** any remaining compatibility shims or superseded connector experiments have a documented owner and exit condition.

## Architecture Epic A5: Architecture Governance and Drift Prevention

Convert the remediated architecture into enforceable practice through tests, checks, explicit ownership rules, and connector-runtime governance.

### Story A5.1: Add Architecture Gates for Composition, IPC, and Source Hygiene

As a platform maintainer,
I want automated checks that detect architectural drift early,
So that the system does not regress after remediation.

**Acceptance Criteria:**

**Given** the remediated architecture boundaries
**When** governance checks are added
**Then** CI can detect violations in composition-root usage, transport contract ownership, connector boundary rules, and source-tree hygiene
**And** failures are clear enough for developers to act on immediately.

### Story A5.2: Add Capability Ownership Rules and Exit Criteria for Compatibility Layers

As an architect,
I want each compatibility layer, capability boundary, and privileged connector exception to have explicit ownership and removal criteria,
So that temporary migration structures do not become permanent architecture.

**Acceptance Criteria:**

**Given** remaining compatibility layers after initial remediation
**When** ownership rules are documented and enforced
**Then** each compatibility layer or privileged boundary has an owner, a justification, and an exit condition
**And** no new compatibility alias or privileged connector capability is introduced without the same metadata.

### Story A5.3: Establish an Incremental Migration Playbook for Future Architecture Changes

As a maintainer,
I want a repeatable migration playbook,
So that future architecture cleanup follows a controlled pattern instead of ad hoc work.

**Acceptance Criteria:**

**Given** architecture remediation has multiple incremental slices
**When** the playbook is created
**Then** it defines how to introduce shared boundaries, evolve the connector runtime, deprecate old paths, preserve behavior, and remove compatibility code
**And** future refactors can follow the same controlled sequence.
