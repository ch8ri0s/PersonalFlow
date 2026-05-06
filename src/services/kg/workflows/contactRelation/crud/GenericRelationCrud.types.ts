// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `GenericRelationCrud`.
 *
 * `relationshipService` stays as `any` here — pre-existing Phase 3.1
 * deferral carried across from the monolithic ContactRelationService.
 * Per Sonar S6564, no `type X = any` alias indirection is introduced.
 */

export interface GenericRelationCrudServices {
  relationshipService: any;
}
