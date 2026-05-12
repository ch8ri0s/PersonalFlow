// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation Repository — facade re-export shim.
 *
 * The implementation lives in `./relation/RelationRepositoryFacade`
 * (Phase 2.6 split — composes 5 sub-repositories). This file is kept
 * so existing imports of `RelationRepository` from
 * `repositories/RelationRepository` continue to resolve to the same
 * class. New code should import sub-repositories directly when only
 * a slice is needed.
 */
export { RelationRepositoryFacade as RelationRepository } from './relation/RelationRepositoryFacade';
