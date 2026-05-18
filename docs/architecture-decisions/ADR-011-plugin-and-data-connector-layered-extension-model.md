# ADR-011: Plugin and Data Connector — Layered Extension Model

**Status:** Accepted
**Date:** 2026-05-18
**Amends:** ADR-007 (Host-Governed Connector Runtime)
**Related:** ADR-006 (Data Connector Architecture Pattern), CONTEXT.md (Extension layer)

## Context

ADR-007 (2026-04-01) decided that PersonalFLOW would evolve `ConnectorRegistry` as the single authoritative runtime abstraction for integrations, and **explicitly rejected** the introduction of a parallel `PluginRegistry`. The motivation was sound: avoid two competing extension models, keep host-governed boundaries, prevent a generic plugin marketplace from sprawling beyond the actual requirement.

What actually shipped after ADR-007 was a **two-registry stack**:

- `src/services/kg/integrations/connectors/ConnectorRegistry.ts` — the original ADR-006 data-source catalog
- `src/plugins/core/PluginRegistry.ts` — a new lifecycle-and-capability registry

The `/improve-codebase-architecture` walkthrough on 2026-05-18 audited every consumer and revealed that the two registries serve **disjoint caller populations**, each doing real work that the other does not cover:

| Consumer | Registry hit | What it actually needs |
|---|---|---|
| Frontend connector picker (`useConnectors.ts`, 9 IPC channels in `connectorHandlers.ts`) | `ConnectorRegistry` | Metadata, capabilities, authenticate, fetch, extract — the `IDataConnector` interface |
| External user-installed connectors (`connectorInit.ts`, called from `main/index.ts:248`) | `ConnectorRegistry` | Dynamic-import of `<userData>/connectors/*/index.js`. No plugin lifecycle. The ADR-006 marketplace path, live in production. |
| Boot orchestrator (`integration-services.ts`) | `PluginRegistry` | Wire 4 plugins, run `onLoad`, isolate failures |
| Shutdown (`serviceManager.ts:377`) | `PluginRegistry` | `unloadAll()` in reverse |
| Health monitoring (`InitializationManager.registerPluginHealth`) | `PluginRegistry` | Poll `healthCheck()` per plugin |
| Workflow retry (`activityHandlers.ts:96`) | `PluginRegistry` | Cast to `IScanCapablePlugin`, call `scanService.startScan()` — a plugin-level capability with no place on `IDataConnector` |
| Composition root (`ElectronAdapter.ts:162`) | `PluginRegistry` | `getPlugin('gmail')` with deferred resolution so enable/disable can change at runtime |

Three facts make the layered split unambiguous:

1. **`CalendarPlugin` publishes zero Data Connectors.** It is a plugin that runs a background calendar sync scheduler and contributes IPC handlers. There is no calendar entry in the user-facing data-source picker, and that is intentional. The lifecycle layer does work the data-source catalog does not.
2. **`connectorInit.ts` registers Data Connectors with no Plugin wrapper.** External user-installed Data Connectors from `<userData>/connectors/` go directly into `ConnectorRegistry`. The data-source catalog must accept non-plugin registrations.
3. **`IScanCapablePlugin.scanService.startScan()` has no analogue on `IDataConnector`.** Cross-plugin workflow invocation lives on the lifecycle layer, not the data-source layer.

These facts post-date ADR-007's decision and change the picture it was reasoning from.

## Decision

PersonalFLOW adopts a **two-layer extension model**, formally distinguishing two host-owned registries:

1. **Plugin** — a lifecycle-managed bundle the host loads at boot and unloads at shutdown. The host owns lifecycle, enable/disable settings, error isolation, health monitoring, and shutdown. A Plugin may publish zero or more Data Connectors.
2. **Data Connector** — an interface that publishes one external data source: metadata, capabilities, authentication, fetch, contact/interaction extraction. Surfaced to the frontend through the Data Connector Registry. Registered by a Plugin during `onLoad`, or directly by the host as an **External Connector**.

The four canonical terms now live in [`CONTEXT.md`](../../CONTEXT.md) under the Extension layer subsection: **Plugin**, **Plugin Context**, **Data Connector**, **External Connector**.

### What ADR-007 keeps

- Host-governed boundaries — the host owns IPC contract assembly, OAuth orchestration, local HTTP server lifecycle, secure storage, settings namespacing, health reporting, background scheduling.
- Compile-time registration — no filesystem discovery for plugins, no hot-loading at runtime.
- Constrained capability model — plugins receive a narrow capability pack via their Plugin Context.
- Failure isolation — one plugin failing to load does not block boot.
- No third-party plugin marketplace for plugins themselves. *The* `connectorInit.ts` *path for user-installed Data Connectors is acknowledged as a constrained exception — see Open Questions below.*

### What ADR-007 revises

- **Two registries are sanctioned, not one.** `PluginRegistry` (lifecycle) and `ConnectorRegistry` (data-source catalog) are both authoritative for their respective layer.
- "Connector" as a word retires from the lifecycle layer. The lifecycle bundle is called **Plugin**, not "connector plugin" or "connector."
- Cross-platform `IPluginContext` is removed (zero non-Electron hosts; cross-platform abstraction was speculative).
- Speculative cross-plugin discovery method (`IPluginContext.getConnector`) is removed (zero callers).

### Naming changes (implementation deferred to PR ladder)

| Today | Becomes |
|---|---|
| `IConnectorPlugin` | `Plugin` |
| `IPluginContext` + `ElectronConnectorContext` (extends) | `PluginContext` (single interface, host-injected) |
| `IPluginContext.getConnector(name)` | *(deleted — zero callers)* |
| `PluginRegistry.getConnector(name)` | Use the existing `getPlugin(name)` instead; method deleted in a later PR |
| `ConnectorResult` | `PluginLookup` (renamed when `getConnector` removed from `PluginRegistry`) |
| `ConnectorRegistry` | May rename to `DataConnectorRegistry` (optional, claims the unambiguous word once Plugin layer stops using "Connector") |

### Persistence and transport rules (inherited from ADR-007)

- A Plugin may persist Plugin-private operational state under its namespaced settings prefix (`plugin.{name}.*`).
- A Plugin does not get raw database access by default; the few that do (Apple Contacts, Calendar) consume `db` through the Plugin Context as an explicitly granted capability.
- A Plugin does not own shared Knowledge Graph repositories.
- Plugin-contributed IPC channels are registered via the host's `IPCHandlerFactory` capability.
- Plugin-contributed HTTP routes are mounted on the host's shared OAuth callback server via `httpServer.registerRoutes`.
- Plugin failure must degrade only that Plugin, never the application boot path.

## Open Questions

The walkthrough surfaced one question this ADR explicitly does not resolve, deferred to a future ADR:

- **External Connector path governance.** `connectorInit.ts` loads `<userData>/connectors/*/index.js` at boot via dynamic import. ADR-007 listed "filesystem discovery of connectors" and "hot-loading connectors at runtime" as Phase 1 *out of scope*. The path is shipping anyway. Either ADR-007's out-of-scope list needs amending to acknowledge this as a constrained exception (no lifecycle, no host capability pack, no OAuth — pure `IDataConnector`), or the path should be deleted. Out of scope for ADR-011; raise a follow-up ADR.

## Consequences

### Enables

- One vocabulary for the extension layer in the codebase, in CONTEXT.md, and in code reviews. No more "is this a connector or a plugin" loop.
- New plugins follow a clear template: implement `Plugin`, receive `PluginContext` in `onLoad`, optionally publish a `DataConnector` via `ctx.connectorRegistry.register`.
- Tests at the `Plugin` and `DataConnector` interfaces describe the contract surface; tests on the speculative `IPluginContext` base disappear with no loss of coverage.
- ADR-008 governance gates (IPC contract integrity, composition root, source hygiene) remain green throughout the rename ladder — no IPC channel renames, no new composition-root call sites.

### Constrains

- A Plugin contributes lifecycle + capability pack consumption. If a future extension type doesn't fit this shape (e.g. a UI plugin, an LLM provider plugin), this ADR does *not* sanction adding it under the `Plugin` umbrella. A separate ADR is required.
- The decision to remove `IPluginContext` reverses if a second non-Electron host materializes. Re-introducing the cross-platform layer is a ~30-line change driven by the real requirement at that point.
- The `External Connector` path remains an under-governed exception until the follow-up ADR resolves its status.

### Implies future work

- **PR 1:** Remove `IPluginContext.getConnector` method declaration + binding in `PluginContextFactory`. Independent of the rest.
- **PR 2:** Collapse `IPluginContext` into `ElectronConnectorContext`, rename to `PluginContext`, drop the cast in all four plugin `onLoad`s, delete `ElectronConnectorContext.ts` (its content moves into `src/plugins/core/types.ts`).
- **PR 3:** Rename `IConnectorPlugin` → `Plugin`. Replace `PluginRegistry.getConnector` callers (`activityHandlers.ts:96`, etc.) with `getPlugin`. Delete `PluginRegistry.getConnector` and rename `ConnectorResult` → `PluginLookup`.
- **PR 4 (optional):** Rename `ConnectorRegistry` → `DataConnectorRegistry`. IPC channel names (`connector:list`, etc.) stay — that is the frontend contract.
- Follow-up ADR on the External Connector path.
- CONTEXT.md note in flagged ambiguities should be removed once PRs 1–3 land (it currently documents the transition state).

## Alternatives Considered

- **Stay with ADR-007's single-runtime prescription.** Rejected — the empirical evidence (Calendar plugin, IScanCapable dispatch, external connectors) shows the two-registry split is doing real work that one registry cannot cleanly absorb without absorbing speculation along with it.
- **Three-layer model (Plugin → Capability → Data Connector).** Rejected — over-design for the current scale. Capabilities today are a small fixed set (`IScanCapablePlugin`, future possibilities); promoting them to their own layer would multiply registries without a consumer-driven need.
- **Keep `IPluginContext` as a cross-platform abstraction.** Rejected — zero non-Electron hosts use it; every plugin immediately casts past it. The two-adapters-makes-a-real-seam principle says don't introduce a port without two real adapters. Re-introduce when reality demands.
- **Rename only, don't collapse contexts.** Rejected — leaves the persistent cast tax in every plugin's `onLoad` and preserves the speculative cross-platform layer for no observable benefit.

The minimal change consistent with the evidence — sanction two layers, delete the speculative cross-platform layer, remove the zero-caller method, fix the naming — was the strongest depth-vs-locality trade-off available. The full plan and consumer audit live in the `/improve-codebase-architecture` session transcript.
