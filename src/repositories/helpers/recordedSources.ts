// SPDX-License-Identifier: EUPL-1.2
import { HIDDEN_SOURCES } from '../../shared/hiddenSources';

/**
 * Story 89.5 (FR-L11, AD-31): "Last contacted" counts only what the user or an
 * assistant recorded. Rows from a hidden source (Gmail, Calendar, ...) stay in
 * `contact_interactions` and in the contact's history, but no recency read or
 * write counts them.
 *
 * `column` names the `source` column (qualify it when the enclosing query has
 * another `source`, e.g. `entities.source`); bind {@link HIDDEN_SOURCES_JSON}
 * once per fragment. The value is trimmed and lower-cased like
 * `isHiddenSource`, so the SQL and JS predicates agree. The list is
 * `HIDDEN_SOURCES` itself, bound as one JSON array — never a second copy.
 */
export function recordedSourceSql(column = 'source'): string {
  return `lower(trim(${column})) NOT IN (SELECT value FROM json_each(?))`;
}

/** `HIDDEN_SOURCES` as the JSON array {@link recordedSourceSql} binds. */
export const HIDDEN_SOURCES_JSON = JSON.stringify(HIDDEN_SOURCES);
