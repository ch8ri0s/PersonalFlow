// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Contact Workflow IPC handler factory
 * functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) inside
 * contactWorkflowHandlers.ts and its private sub-modules under
 * src/electron/handlers/migrated/contact/. The narrow interface lists only
 * the fields these handlers actually consume, so missing-field bugs are
 * caught at compile time and unrelated service refactors no longer cascade
 * through the contact workflow surface.
 *
 * Scope note: contactWorkflowHandlers.ts is an orchestrator that delegates
 * to four sub-modules (contactCRUDHandlers, contactNotesHandlers,
 * contactQueryHandlers, contactBatchHandlers). Those sub-modules are
 * private to this handler domain — they are not registered directly from
 * registerHandlers.ts — so their factory signatures are narrowed in the
 * same change to keep the orchestrator's pass-through assignable.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable. registerHandlers.ts also
 * injects the optional survivorship tap repos (same shared instances as
 * entityHandlers) so `kg:workflow:updateContact` can write a manual
 * source record after a user edit.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (apple-contacts plugin handlers) and the Phase 3.1 pilots
 * (system / search / entity / relation / network / etc. handlers).
 *
 * Phase 3.1 wider — batch 4.
 */

import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { SearchService } from '../../../services/kg/SearchService.types';
import type { ContactRelationService } from '../../../services/kg/workflows/ContactRelationService';
import type { NoteFileService } from '../../../services/kg/NoteFileService';
import type { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import type { FieldProvenanceRepository } from '../../../repositories/FieldProvenanceRepository';
import type { FieldPinRepository } from '../../../repositories/FieldPinRepository';
import type { SurvivorshipService } from '../../../services/kg/workflows/survivorship/SurvivorshipService';

export interface ContactWorkflowHandlerServices {
  /**
   * EntityService facade — entity CRUD, batch fetch, query, soft delete.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than the real `EntityServiceFacade` class for the same reasons noted
   * in entity-services.types.ts: the canonical `EntityService` interface
   * is incomplete (omits `getEntitiesByIds`, `getEntity`, `deleteEntity`,
   * `updateEntity`, `queryEntities` used here) and importing the concrete
   * facade exposes pre-existing Entity-shape mismatches that the legacy
   * `any | null` masked. Tighten when the upstream drift is resolved.
   */
  kgEntityService: any;

  /**
   * Relationship facade — `queryRelations` and `updateRelation` for
   * has_note / references / generic outbound relation lookups used by
   * notes and contact-relationship queries.
   *
   * Typed against the canonical `RelationshipService` (alias for
   * `RelationshipServiceFacade` since PR #280) so call-site drift is
   * caught at compile time.
   */
  kgRelationshipService: RelationshipService | null;

  /**
   * Unified search facade — `findByEmail`, `findByPhone`, `searchByName`
   * used by the streamlined duplicate-check handlers.
   *
   * Typed as `SearchService` (alias for `SearchServiceFacade` since
   * PR #280) so call-site drift is caught at compile time.
   */
  kgSearchService: SearchService | null;

  /**
   * Contact-specific workflow service — `createContact`, `updateContact`,
   * `addNote`, `updateNote`. The orchestrator surface for create / update
   * / note flows.
   *
   * Kept as `any | null` because tightening to the concrete
   * `ContactWorkflowService` class surfaces pre-existing call-site drift
   * (sanitized `contact_data` losing required `first_name`/`last_name`,
   * `meeting_ids` accepted as objects but typed as `string[]`,
   * streamlinedCreate handler returning a custom shape that doesn't match
   * `ServiceResult<ContactCreationResult>`). Resolving that drift is
   * out of scope for this narrowing PR — it's a service↔handler shape
   * fix that should ship in its own change.
   */
  kgContactWorkflowService: any;

  /**
   * Contact relation service — `createEmailEntity`, `createPhoneEntity`,
   * `createVideoAccountEntity`, `createContactRelation`. Used by the
   * `contact:addContactMethod` batch handler to attach email / phone /
   * video method entities to a contact.
   */
  kgContactRelationService: ContactRelationService | null;

  /**
   * Note file service — reads / writes the on-disk Markdown files backing
   * Note entities (Story 17.1). Used by the notes sub-module to hydrate
   * note content, delete `.md` files after soft-delete, and rewrite wiki
   * links when a referenced entity is renamed.
   */
  noteFileService: NoteFileService | null;

  /**
   * Raw source-record writer used by `kg:workflow:updateContact` so a
   * user edit lands in the `manual` survivorship tier (same tap as
   * `kg:entity:update`). Optional: when unwired the handler skips the
   * write and the update still succeeds.
   */
  contactSourceRecordRepository?: ContactSourceRecordRepository | null;
  fieldProvenanceRepository?: FieldProvenanceRepository | null;
  survivorshipService?: SurvivorshipService | null;
  fieldPinRepository?: FieldPinRepository | null;
}
