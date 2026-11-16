// SPDX-License-Identifier: EUPL-1.2
/**
 * Default settings for the External Agent Surface (MCP) consent gates.
 *
 * `mcp_enabled` is the surface-level switch; the three `mcp_allow_*` keys
 * gate tool categories (ADR-013 amendment 2026-07-17). The MCP server reads
 * the same keys via `src/mcp/consent.ts` — keep defaults in sync with
 * CONSENT_DEFAULTS there.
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
  {
    key: 'mcp_allow_read',
    value: true,
    category: 'integrations',
    description:
      'Allow MCP tools that read the knowledge graph (search, query, traversal)',
    is_user_configurable: true,
  },
  {
    key: 'mcp_allow_write',
    value: true,
    category: 'integrations',
    description:
      'Allow MCP tools that create or update data (add/update contacts, notes, links, interactions, suggestions); ending relationships also needs mcp_allow_delete',
    is_user_configurable: true,
  },
  {
    key: 'mcp_allow_delete',
    value: false,
    category: 'integrations',
    description:
      'Allow assistants to end relationships (remove-relation) — off by default; replaced by per-assistant permissions later',
    is_user_configurable: true,
  },
];

/** The `mcp_*` keys that gate assistant access and must leave an audit trail. */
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
