# ADR-007: Host-Governed Connector Runtime

**Status:** Accepted
**Date:** 2026-04-01
**Deciders:** Architecture Team
**Related:** ADR-006 (Data Connector Architecture Pattern), ADR-005 (Integration Sync State Readiness), plugin-architecture-analysis.md

## Context

PersonalFLOW already has a connector abstraction in `src/services/kg/integrations/connectors/`, but the runtime model around integrations is still dominated by broad bootstrap wiring, direct construction in Electron initialization, and cast-heavy access through the global `Services` bag. At the same time, recent planning explored a broader "plugin" architecture motivated by licensing boundaries, maintainability, and faster expansion to new integrations.

That exploration surfaced two problems:

1. Creating a second runtime abstraction (`PluginRegistry`) beside `ConnectorRegistry` would duplicate lifecycle, governance, and mental models.
2. A generic plugin system is broader than the actual requirement. The immediate need is a constrained integration runtime for connectors, not arbitrary extensibility.

We need an architecture that:

1. Preserves a single integration extension model
2. Improves maintenance by shrinking bootstrap coupling
3. Supports clear licensing and source boundaries
4. Lets new connectors be added without touching core initialization paths for routine cases
5. Keeps security-sensitive transport and platform concerns under host control

## Decision

PersonalFLOW will evolve the existing connector architecture into a **host-governed connector runtime**.

### Core Decision

1. **Connector** is the canonical term for this extension model. We are not introducing a separate generic plugin platform.
2. **ConnectorRegistry** remains the authoritative runtime abstraction and will be evolved rather than replaced.
3. Connectors are **constrained modules** that run through host-owned lifecycle and capability boundaries.
4. Registration is **compile-time**, not dynamic filesystem discovery.
5. Connector metadata and manifests are **colocated** with the connector entrypoint.

### Host Responsibilities

The host owns:

1. Connector lifecycle
2. OAuth orchestration primitives
3. IPC contract assembly and registration
4. Local HTTP server ownership and route mounting
5. Secure credential and secret storage
6. Settings namespace access
7. Health reporting
8. Background task scheduling

### Connector Responsibilities

Connectors provide:

1. A colocated manifest
2. Capability implementations for their domain behavior
3. IPC declarations for host assembly
4. Optional route handlers for host mounting
5. Connector-specific operational logic

### Persistence Rules

1. Connectors may persist **connector-private operational state** only, under explicit namespacing.
2. Connectors do **not** get raw database access by default.
3. Connectors do **not** own shared KG repositories in phase 1.
4. Shared KG reads and writes happen through host-governed ports.
5. Any future privileged connector capability requires explicit ADR review.

### Transport Rules

1. Connector-contributed IPC is manifest-driven and assembled by the host into the canonical contract registry.
2. Connector-contributed local HTTP behavior is route contribution only; connectors do not own server lifecycle.
3. Connector failure must degrade only that connector, never the application boot path.

## Scope Boundaries

### In Scope (Phase 1)

1. Evolving `ConnectorRegistry` into the host-governed runtime
2. Manifest-driven connector registration
3. Host-owned IPC and route assembly
4. Host-owned OAuth primitives
5. Narrow capability packs for connectors
6. Namespaced connector-private operational persistence
7. Failure isolation and governance checks

### Out of Scope (Phase 1)

1. Hot-loading connectors at runtime
2. Filesystem discovery of connectors
3. Generic workflow plugins
4. Raw database capability packs
5. Connector-defined windowing or UI runtime behavior
6. Apple Contacts extraction before Gmail and LinkedIn validate the narrow model

## Architectural Shape

```text
Host Runtime
  -> ConnectorRegistry
  -> Contract Assembly (IPC + HTTP routes)
  -> OAuth / Secure Storage / Settings / Scheduling ports
  -> KG capability ports

Connector
  -> colocated manifest
  -> capability implementations
  -> route contributions
  -> IPC declarations
  -> namespaced operational state
```

## Migration Strategy

1. Shrink the current integration bootstrap into host runtime assembly.
2. Evolve `ConnectorRegistry` instead of introducing a parallel `PluginRegistry`.
3. Migrate Gmail first as the first connector-runtime extraction.
4. Use LinkedIn to validate host-owned route contribution and host-owned OAuth.
5. Defer Apple Contacts until Gmail and LinkedIn prove the narrow capability model.
6. Build Outlook as the first net-new connector directly against the new runtime.

## Consequences

### Positive

1. One extension model instead of competing connector and plugin abstractions
2. Better governance of IPC, HTTP, OAuth, and secure storage boundaries
3. Lower maintenance cost for new connectors
4. Cleaner source and licensing boundaries
5. Better fault isolation for integration startup failures

### Negative

1. Existing connector wrappers need refactoring because they currently construct concrete services directly.
2. Some integrations, especially Apple Contacts, may pressure the design toward privileged exceptions.
3. The host capability surface must be kept intentionally small or it will become another service bag.

### Neutral

1. This does not yet create a third-party plugin marketplace.
2. This does not require runtime package loading in phase 1.
3. This preserves the option to evolve to external packages later if business needs justify it.

## Validation Criteria

This decision is working when:

1. Electron integration bootstrap no longer constructs Gmail and LinkedIn integration services directly.
2. New connectors do not require routine edits to core initialization files.
3. The global `Services` bag stops growing new cast-heavy integration entries.
4. Host-owned validation catches connector IPC and route mistakes before runtime.
5. One broken connector does not break application boot.

## Follow-Up

1. Update epic planning to describe connector runtime evolution instead of a separate plugin platform.
2. Update architecture remediation planning to explicitly absorb connector-runtime boundaries.
3. Revisit ADR-006 implementation details to align interfaces, manifests, and capability packs with this decision.
