// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: host-identifying keys are stripped anywhere in a success
 * payload, relation `properties` included. No host is named to another
 * today (DW-290), so every one of them is stripped. `observations` keys go
 * too when that kind is redacted.
 */
export const PROVENANCE_KEYS: readonly string[] = [
  'created_by',
  'updated_by',
  'host_id',
  'authored_by',
  'source_host',
  'agent_host',
  'source_context',
  'session_id',
];

/** Bound on nesting: deeper values are dropped rather than walked. */
const MAX_DEPTH = 32;

/** `value` without any key in `denied`, at any depth (a fresh copy). */
export function stripKeysDeep(
  value: unknown,
  denied: ReadonlySet<string>,
  depth = 0
): unknown {
  if (depth > MAX_DEPTH) return null;
  if (Array.isArray(value)) {
    return value.map((item) => stripKeysDeep(item, denied, depth + 1));
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      if (denied.has(key)) continue;
      // eslint-disable-next-line security/detect-object-injection -- copying own entries
      out[key] = stripKeysDeep(child, denied, depth + 1);
    }
    return out;
  }
  return value;
}
