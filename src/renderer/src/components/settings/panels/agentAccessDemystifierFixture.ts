// SPDX-License-Identifier: EUPL-1.2
/**
 * Pinned "What does my assistant see?" sample for Story 69.9.
 *
 * Until Story 69.3's agent catalog ships, the demystifier uses this fixture
 * (default redaction: name, company, role, summary — no email, phone, notes).
 * After the catalog lands, rebuild from catalog + response filter and delete
 * this module (CA-8).
 */

export const AGENT_ACCESS_SAMPLE_TOOL = 'find-contacts' as const;

/** Sample tool call the demystifier shows (request side). */
export const AGENT_ACCESS_SAMPLE_REQUEST = {
  tool: AGENT_ACCESS_SAMPLE_TOOL,
  arguments: {
    query: 'Acme',
    limit: 2,
  },
} as const;

/**
 * Sample filtered response after default redaction (FR-12 / AD-22).
 * Intentionally omits email, phone, and notes.
 */
export const AGENT_ACCESS_SAMPLE_RESPONSE = {
  contacts: [
    {
      id: 'ent_sample_001',
      name: 'Alex Rivera',
      company: 'Acme Corp',
      role: 'VP Engineering',
      summary: 'Met at the Q3 partner summit; mutual intro via Jordan Lee.',
    },
    {
      id: 'ent_sample_002',
      name: 'Sam Okonkwo',
      company: 'Acme Corp',
      role: 'Product Lead',
      summary: 'Works with Alex on the platform team.',
    },
  ],
  _meta: {
    via: 'personalflow-mcp',
    redacted_fields: ['email', 'phone', 'notes'],
  },
} as const;

export const AGENT_ACCESS_SAMPLE_REQUEST_JSON = JSON.stringify(
  AGENT_ACCESS_SAMPLE_REQUEST,
  null,
  2
);

export const AGENT_ACCESS_SAMPLE_RESPONSE_JSON = JSON.stringify(
  AGENT_ACCESS_SAMPLE_RESPONSE,
  null,
  2
);
