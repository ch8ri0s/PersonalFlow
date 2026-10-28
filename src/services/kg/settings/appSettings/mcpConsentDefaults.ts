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
