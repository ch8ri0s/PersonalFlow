// SPDX-License-Identifier: EUPL-1.2
/**
 * Default settings for the External Agent Surface (MCP) consent gate.
 *
 * `mcp_enabled` is the surface-level switch, read by both agent paths
 * (`src/mcp/consent.ts`). Story 71.3 retired the per-category settings:
 * what each assistant may do is its per-host grant (`agent_host_grants`),
 * and nothing reads the old category values (no upgrade path).
 */

export const MCP_CONSENT_DEFAULT_SETTINGS = [
  {
    key: 'mcp_enabled',
    value: false,
    category: 'integrations',
    description:
      'Enable AI agent access via MCP (Model Context Protocol) server',
    is_user_configurable: true,
  },
];

/** The keys that gate assistant access and must leave an audit trail. */
export const MCP_CONSENT_KEYS: readonly string[] =
  MCP_CONSENT_DEFAULT_SETTINGS.map((setting) => setting.key);

const MCP_CONSENT_KEY_DEFAULTS: ReadonlyMap<string, boolean> = new Map(
  MCP_CONSENT_DEFAULT_SETTINGS.map((setting) => [setting.key, setting.value])
);

export function isMcpConsentKey(key: string): boolean {
  return MCP_CONSENT_KEY_DEFAULTS.has(key);
}

/** Seeded default for an `mcp_*` key (false for an unknown key). */
export function mcpConsentDefault(key: string): boolean {
  return MCP_CONSENT_KEY_DEFAULTS.get(key) ?? false;
}

/**
 * Interpret a stored consent value the way the MCP server enforces it: a raw
 * boolean or a `{ value: boolean }` record; anything else (a missing row, the
 * string `"false"`, a number) falls back to the given default.
 *
 * Shared by the MCP gate (`src/mcp/consent.ts`) and the settings handlers'
 * consent audit, so an audit row always describes what the gate will do.
 */
export function coerceMcpConsentValue(
  raw: unknown,
  fallback: boolean
): boolean {
  if (raw === true || raw === false) return raw;
  if (raw && typeof raw === 'object' && 'value' in raw) {
    const inner = (raw as { value: unknown }).value;
    if (inner === true || inner === false) return inner;
  }
  return fallback;
}
