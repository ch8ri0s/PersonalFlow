// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Contact Company IPC handler factory
 * function.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) inside
 * contactCompanyHandlers.ts. The narrow interface lists only the two
 * fields this handler actually consumes, so missing-field bugs are caught
 * at compile time and unrelated service refactors no longer cascade
 * through the contact:changeCompany surface.
 *
 * Scope note: contactCompanyHandlers.ts is registered directly from
 * registerHandlers.ts (it is NOT delegated through
 * contactWorkflowHandlers.ts orchestrator), so it gets its own narrow
 * interface separate from `ContactWorkflowHandlerServices`.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (apple-contacts plugin handlers) and the Phase 3.1 pilots
 * (system / search / entity / relation / network / etc. handlers).
 *
 * Phase 3.1 wider — batch 7.
 */

import type { ContactRelationService } from '../../../../services/kg/workflows/ContactRelationService';

export interface ContactCompanyHandlerServices {
  /**
   * EntityService facade — `getEntity` is used to load the contact and
   * (when `company_id` is supplied) the target company entity before
   * creating the works_at relation.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than the real `EntityServiceFacade` class for the same reasons noted
   * in contact-workflow-services.types.ts: the canonical `EntityService`
   * interface is incomplete and importing the concrete facade exposes
   * pre-existing Entity-shape mismatches that the legacy `any | null`
   * masked. Tighten when the upstream drift is resolved.
   */
  kgEntityService: any | null;

  /**
   * Contact relation service — `findOrCreateCompany` (deduplicated lookup
   * when only `company_name` is supplied) and `createWorksAtRelation`
   * (which internally closes the previous current employment) implement
   * the change-company workflow.
   */
  kgContactRelationService: ContactRelationService | null;
}
