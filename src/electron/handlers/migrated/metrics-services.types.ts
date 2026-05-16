// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Metrics IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Metrics handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin and applied to entity/search/system
 * handlers in the Phase 3.1 pilots
 * (entity-services.types.ts, search-services.types.ts,
 * system-services.types.ts).
 *
 * The Metrics handlers consume the singleton `metrics` collector imported
 * directly from `src/services/MetricsCollectionService` and do not read any
 * field from the injected services container. The interface is therefore
 * deliberately empty — it documents that contract and makes any future
 * service dependency an explicit, reviewed change rather than an implicit
 * widening through `Services`.
 *
 * The wide `Services` aggregate is structurally assignable to this empty
 * interface, so the call site in src/electron/handlers/registerHandlers.ts
 * needs no change.
 */

export interface MetricsHandlerServices {
  // Intentionally empty — Metrics handlers depend only on the
  // MetricsCollectionService singleton, not on any injected service.
}
