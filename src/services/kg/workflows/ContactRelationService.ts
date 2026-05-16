// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Relation Service — facade re-export shim.
 *
 * The implementation lives in `./contactRelation/ContactRelationFacade`
 * (Phase 2.5a split). This file is kept so existing imports of
 * `ContactRelationService` from `services/kg/workflows/ContactRelationService`
 * continue to resolve to the same class. New code should prefer importing
 * the sub-services directly.
 */
export { ContactRelationFacade as ContactRelationService } from './contactRelation/ContactRelationFacade';
