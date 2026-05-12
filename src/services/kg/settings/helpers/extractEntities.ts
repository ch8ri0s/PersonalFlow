// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings-local re-export of the shared `extractEntitiesFromResult`
 * utility, kept here so the three settings sub-services + the facade
 * import the helper from a single place inside the `settings/` subtree.
 *
 * The helper itself is the project-wide canonical implementation in
 * `src/utils/extractEntities.ts`; this module is a one-line shim, not a
 * fork, so all callers stay aligned with the broader codebase.
 *
 * The signature is intentionally permissive (`any` in/out) to match the
 * monolithic SettingsService's private helper this replaces — callers
 * cast results back to the appropriate `SettingEntity`/`PreferenceEntity`
 * /`ConsentEntity` shape at the use site.
 */
import { extractEntitiesFromResult } from '../../../../utils/extractEntities';

/**
 * Helper to extract entities from EntityQueryResult.
 * Handles both EntityQueryResult format and direct array format.
 */
export function extractEntities(result: any): any[] {
  return extractEntitiesFromResult(result);
}
