// SPDX-License-Identifier: EUPL-1.2
/**
 * DegreeConnectionHelper - DEPRECATED re-export shim
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * The implementation moved to the canonical repository layer
 * (`GraphConnectionRepository`), routing all SQLite access through
 * BaseRepository's cached prepared statements + performance monitoring
 * instead of direct `db.db.prepare`.
 *
 * @deprecated Use `GraphConnectionRepository` from
 * `src/repositories/GraphConnectionRepository`. This shim preserves the old
 * class name and exported types for existing imports and will be removed once
 * all callers are migrated.
 */

export {
  GraphConnectionRepository as DegreeConnectionHelper,
  GraphConnectionRepository,
} from '../../../../repositories/GraphConnectionRepository';

export type {
  ConnectionDegreeStats,
  DegreeConnection,
  DegreeConnectionResult,
  DegreeConnectionOptions,
} from '../../../../repositories/GraphConnectionRepository';
