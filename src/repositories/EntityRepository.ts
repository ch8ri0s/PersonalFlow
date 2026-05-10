// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Repository — facade re-export shim.
 *
 * The implementation lives in `./entity/EntityRepositoryFacade`
 * (Phase 2.7 split — composes 5 sub-repositories: CRUD, Query,
 * Embedding, Lifecycle, Tags). This file is kept so existing
 * imports of `EntityRepository` from `repositories/EntityRepository`
 * continue to resolve to the same class. New code should import
 * sub-repositories directly when only a slice is needed.
 */
export { EntityRepositoryFacade as EntityRepository } from './entity/EntityRepositoryFacade';
