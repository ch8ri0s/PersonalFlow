---
appendix: 'A'
title: 'Architecture Remediation Epics'
status: 'draft' # 2026-07-06 review: partially overlaps the Epics 50-59 program — A5 partially done (ESLint plugin-boundary gates live), A4.3 source hygiene overlaps Epic 58; A1 (composition root — three bootstrap paths still separate) and A2 (transport contracts) remain valid but unscheduled. Reconcile into a program checkpoint or re-stamp as Phase-2 before executing.
sourceFile: 'architecture-remediation-epics.md'
---

> **Status: draft.** These architecture remediation epics are at design stage only (step 1 complete in source workflow). Promote to per-epic sharded files (`epic-A1-*.md`, etc.) when stories are validated.

# PersonalFlow — Appendix A: Architecture Remediation Epics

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
