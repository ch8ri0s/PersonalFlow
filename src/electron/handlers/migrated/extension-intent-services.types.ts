// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the macOS extension intent handler (Epic 64).
 *
 * Follows the per-handler narrow-interface pattern: only the fields
 * `kg-extension-intent.ts` actually consumes, so a missing service is a
 * compile error rather than a runtime `undefined`, and unrelated service
 * refactors do not cascade here.
 *
 * Field names match the corresponding `Services` properties exactly, so the
 * wide aggregate stays structurally assignable and the call site in
 * `registerHandlers.ts` needs no adapter.
 */
import type {
  ExtensionIntentEntityService,
  ExtensionIntentObservationRepository,
  ExtensionIntentSearchService,
} from '../../../services/kg/extensions/ExtensionIntentService.types';

export interface ExtensionIntentHandlerServices {
  /**
   * EntityService facade — contact/note creation, contact lookup, contact
   * listing for the App Intents pickers.
   *
   * Typed as `any | null` (matching the legacy `Services` field) because the
   * facade's `createEntity` is an overload set whose first signature narrows
   * `type` to `EntityType`. The service now uses the options-form overload
   * (`{ type, data, source }`) so provenance and fields land on the row, and
   * `any` avoids forcing every mock in the tree to satisfy the full facade.
   */
  kgEntityService: any;
  /** SearchService facade — `search_network` and the same-URL duplicate guard. */
  kgSearchService: any;
  /**
   * ObservationRepository, constructed in `registerHandlers.ts` from
   * `services.db` (it is not a `Services` field). Null before the database is
   * ready, which makes `log_interaction` report SERVICE_UNAVAILABLE instead of
   * throwing during boot.
   */
  observationRepository?: ExtensionIntentObservationRepository | null;
}

/** Shape the service layer is constructed with, after the narrowing above. */
export interface ExtensionIntentServiceBag {
  entityService: ExtensionIntentEntityService | null;
  searchService: ExtensionIntentSearchService | null;
  observationRepository: ExtensionIntentObservationRepository | null;
}
