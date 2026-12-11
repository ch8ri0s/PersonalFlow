# ADR-008: Architecture Governance and Drift Prevention

**Status:** Accepted
**Date:** 2026-04-02
**Deciders:** Architecture Team
**Related:** Epic A1 (Composition Root), Epic A2 (Transport Contracts), Epic A4 (Source Hygiene)

## Context

PersonalFLOW completed a series of architecture remediation work (Epics A1–A4) that introduced a shared composition root, typed service containers, IPC contract validation, and source hygiene cleanup. Without governance, these boundaries will degrade as new code is added.

## Decision

Enforce architecture boundaries via CI-runnable tests and document all compatibility layers with explicit ownership and exit conditions.

## Governance Gates (CI)

These architecture gates run as part of the normal test suite and lint:

| Gate | File | What it catches |
|------|------|-----------------|
| **IPC Contract Integrity** | `tests/unit/architecture/ipc-contract-integrity.test.ts` | Handler channels not in preload/security allowlists, dead prefixes, channel snapshot drift |
| **Composition Root Gate** | `tests/unit/architecture/composition-root-gate.test.ts` | Direct construction of `MainDatabaseService`, `CoreServiceRegistry`, `ElectronAdapter`, `McpAdapter` outside approved locations |
| **Source Hygiene Gate** | `tests/unit/architecture/source-hygiene.test.ts` | `.bak`, `.backup`, `.old`, `.example.ts`, `.sample.ts` files in `src/` |
| **AD-29 Single Generation Port** (Story 91.11) | `eslint.config.js` (`AD29_RESTRICTED_SYNTAX`) + `tests/unit/architecture/ad29-single-generation-port.test.ts` | Outside `src/services/ai/OllamaProvider.ts` (the port's client) and `src/services/ai/ollamaConfig.ts` (the constant module): static, dynamic, `require` or re-export imports of `ollama`, `ai-sdk-ollama`, `@ai-sdk/*` or `TextGenerationService`; a `'text-generation'` literal; any `11434` literal. The test pins the lint rule in every `src/` block region and scans the shipped files ESLint does not lint (`.js`, preload, migrations, `extensions/**`); an allowance that no longer matches fails |

The tests are in `tests/unit/architecture/` and run in the Vitest `node` project.

## Compatibility Layers and Exit Conditions

| Layer | File | Owner | Exit Condition |
|-------|------|-------|----------------|
| Legacy `Services` bag | `src/types/serviceManager.ts` | Epic A1 | Remove when all IPC handlers accept typed containers (Epic A3) |
| `toLegacyServices()` bridge | `src/core/composition/legacyBridge.ts` | Epic A1 | Remove alongside `Services` bag (Epic A3) |
| `(db as any).db.pragma()` | `src/core/composition/CoreServiceRegistry.ts:160` | Epic A1 | Expose `setPragma()` on `MainDatabaseService` |
| `ServiceContainer` alias | `src/mcp/headlessInit.ts` | Epic A1 | Remove when MCP plugins use `McpServices` directly |
| `DuplicateDetectionService` in MCP | `src/mcp/headlessInit.ts` | Epic A1 | Remove when MCP maintenance plugin uses correct service type |
| Bundled generation path (AD-29 allowances) | `src/services/kg/transformers/TransformersFacade.ts` (`TextGenerationService` import), `src/services/kg/transformers/pipeline/TransformersPipelineManager.ts` (`'text-generation'` pipeline) | Epic 94 / Story 91.6 | Unreachable since Story 91.3. Delete the bundled generation code (Story 91.6 moves the eval harness to the port, Epic 94 deletes the model), then drop both `eslint-disable-next-line` lines and their `ALLOWANCES` entries in the AD-29 test (DW-1250) |

No new compatibility layer or privileged exception may be introduced without adding an entry to this table with an explicit exit condition.

## Migration Playbook

When future architecture changes are needed, follow this controlled sequence:

### 1. Define Typed Boundaries First
Create interface types before implementation. Types are cheap to review and lock in the contract. (Example: `src/core/composition/types.ts` was Task 1 of Epic A1.)

### 2. Build the New Path Alongside the Old
Create the new composition/bootstrap path without removing the old one. Both run in parallel until proven equivalent. (Example: `CoreServiceRegistry` was built while `serviceManager.ts` still used the old path.)

### 3. Migrate Consumers Incrementally
Switch consumers one at a time. Start with the simpler runtime (MCP) to validate, then tackle the complex one (Electron). (Example: `headlessInit.ts` migrated first, `serviceManager.ts` second.)

### 4. Bridge, Don't Break
When the old interface must be preserved temporarily, create an explicit bridge function with `@deprecated` + exit condition. (Example: `toLegacyServices()` maps new containers to old `Services` bag.)

### 5. Add Governance Before Moving On
Add a CI gate that prevents regression before declaring the migration complete. (Example: composition root gate was added immediately after migration.)

### 6. Clean Up
Remove bridges, deprecated types, and compatibility code once all consumers are migrated. Track exit conditions in this ADR.

## Consequences

**Positive:**
- Architecture drift is caught in CI before merge
- New developers see immediate feedback when they violate boundaries
- Compatibility layers have explicit owners and removal criteria

**Negative:**
- Tests must be maintained as the architecture evolves
- False positives from governance tests require investigation
- Snapshot updates are needed when new handlers are added (by design — makes changes visible in PR review)
