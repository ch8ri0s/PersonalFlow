# ADR-0005: Layer-direction architecture gate (sentrux) + layer-neutral `src/config`

**Status:** Accepted
**Date:** 2026-06-17
**PR:** #528

## Context

PersonalFLOW already documents a layered architecture (renderer → electron → services → repositories → database) and backs the renderer/plugin isolation rules with ESLint. What it lacked was a machine-checked gate on *layer direction* — the rule that lower layers must not reach up into higher ones. The sentrux architectural gate, run against the live codebase, surfaced exactly one real violation: four service-layer modules (`SecureStorageService`, `DatabaseEncryptionService`, `SettingsServiceFacade`, `E2EEncryptionService`) imported the `paths` object from `src/electron/appSetup` — a service reaching up into the Electron main-process layer purely to read filesystem locations.

The fix needed to remove the upward dependency without churning the 7 legitimate electron-layer importers of `paths`, and the project needed a durable, binary CI gate so this class of break can't silently return.

## Decision

1. **Adopt `.sentrux/rules.toml` as a CI architecture gate.** It hard-gates the binary structural invariants that are clean today: a 5-layer order (renderer=0, electron=1, services=2, repositories=3, database=4), six explicit boundary rules (renderer↛services/repositories/database, plugins↛services/repositories, repositories↛services), and a no-new-cycles ratchet (`max_cycles = 21`, to be lowered over time). Gradual per-function debt (complexity, length) is left advisory, governed by the continuous quality signal rather than a gameable hard line.
2. **Establish `src/config/` as a layer-neutral home for cross-cutting modules.** `paths` and the `ApplicationPaths` interface moved to `src/config/applicationPaths.ts`, which depends only on the `electron` npm package (with a headless fallback), not on any `src/electron` module. Cross-cutting dirs (`src/utils`, `src/types`, `src/shared`, `src/lib`, `src/config`) are deliberately omitted from the layer ranking — they are imported by every layer, so ranking them only generates noise.
3. **Preserve existing importers via re-export.** `src/electron/appSetup.ts` imports `paths` from the new config module and re-exports it, so the 7 electron/main importers stay unchanged; only the 4 services retarget their import to `src/config/applicationPaths`.

Note on layer semantics: sentrux's engine is empirically the *inverse* of its README prose — a layer may depend only on layers of equal-or-higher `order`, and depending on a lower order is the violation (foundations get the highest order, per the Stable Dependencies Principle). The `rules.toml` header documents this so future calibration trusts the engine, not the docs.

## Consequences

- Layer-direction breaks now fail `sentrux check .` (exit 1) in CI rather than accumulating silently; the cycle ratchet blocks any new import cycle and invites incremental reduction of the existing 21.
- A canonical place now exists for code that must be readable from any layer without creating an upward dependency. Future "a service needs something the electron layer owns" cases should relocate the shared piece to `src/config` (or another cross-cutting dir) rather than weakening a boundary.
- `no_god_files` stays `false` until the top facades are split (30 files exceed fan-out 15); flipping it is deferred follow-up work.
- The re-export keeps the change small but means `paths` is now reachable via two import paths (`src/config/applicationPaths` canonical, `./appSetup` for electron-internal convenience) — new service code must use the config path to stay gate-clean.

## Alternatives considered

- **Add a per-rule ESLint `no-restricted-imports` entry** instead of adopting sentrux: this catches the specific `electron/appSetup` import but doesn't model layer order or cycles generally, and would need hand-maintenance for every new boundary. Sentrux gives a declarative, whole-graph gate.
- **Leave `paths` in `appSetup` and exempt the services**: rejected — it normalizes services depending on the Electron layer, the exact inversion the gate exists to prevent.
- **Hard-gate complexity/length too**: rejected for now as gameable and noisy against a large existing backlog (67 functions over CC 25, 299 over 100 lines); left to the continuous quality signal.
