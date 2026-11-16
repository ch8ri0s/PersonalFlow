// SPDX-License-Identifier: EUPL-1.2
/**
 * "What does my assistant see?" sample for Story 69.9.
 *
 * Shows what `find-contacts` returns TODAY — there is no default response
 * filter yet (that is Story 72.4), so the sample includes email addresses.
 * `AGENT_ACCESS_SAMPLE_RESPONSE.contacts` must equal the real
 * `mapEntityToContact` output for `AGENT_ACCESS_SAMPLE_ENTITIES`; the
 * MCPSettingsSection test runs the real mapper and fails on any drift.
 *
 * After Story 69.3's catalog lands, rebuild this from catalog + response
 * filter and delete the module (CA-8).
 */

export const AGENT_ACCESS_SAMPLE_TOOL = 'find-contacts' as const;

/** Seeded entities the sample response is derived from (test input). */
export const AGENT_ACCESS_SAMPLE_ENTITIES = [
  {
    id: 'ent_sample_001',
    type: 'Contact',
    properties: {
      first_name: 'Alex',
      last_name: 'Rivera',
      company: 'Acme Corp',
      job_title: 'VP Engineering',
      tags: ['partner'],
      emails: [{ address: 'alex.rivera@acme.example' }],
      phones: [{ number: '+41 79 000 00 01' }],
    },
  },
  {
    id: 'ent_sample_002',
    type: 'Contact',
    properties: {
      first_name: 'Sam',
      last_name: 'Okonkwo',
      company: 'Acme Corp',
      job_title: 'Product Lead',
      tags: [],
      emails: [{ address: 'sam@acme.example' }],
    },
  },
] as const;

/** The MCP `tools/call` request an assistant sends. */
export const AGENT_ACCESS_SAMPLE_REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: {
    name: AGENT_ACCESS_SAMPLE_TOOL,
    arguments: {
      query: 'Acme',
      limit: 2,
    },
  },
} as const;

/**
 * The JSON `find-contacts` returns for the seeded entities (the text content
 * of the tool result). Phone numbers are absent because `find-contacts` does
 * not include them; `get-contact` does, together with notes.
 */
export const AGENT_ACCESS_SAMPLE_RESPONSE = {
  contacts: [
    {
      id: 'ent_sample_001',
      first_name: 'Alex',
      last_name: 'Rivera',
      company: 'Acme Corp',
      job_title: 'VP Engineering',
      tags: ['partner'],
      emails: ['alex.rivera@acme.example'],
    },
    {
      id: 'ent_sample_002',
      first_name: 'Sam',
      last_name: 'Okonkwo',
      company: 'Acme Corp',
      job_title: 'Product Lead',
      tags: [],
      emails: ['sam@acme.example'],
    },
  ],
  total: 2,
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
