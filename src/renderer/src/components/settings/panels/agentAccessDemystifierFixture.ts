// SPDX-License-Identifier: EUPL-1.2
/**
 * "What does my assistant see?" sample for Story 69.9, rebuilt by Story 72.4
 * (DW-288) from the response filter's real output.
 *
 * Shows what `find-contacts` returns to an assistant with the default grant
 * settings: email addresses, phone numbers, notes and observations are
 * redacted, and the typed envelope declares the returned entities and the
 * omitted kinds. `AGENT_ACCESS_SAMPLE_RESPONSE` must equal
 * `applyResponseFilter` run on the real `mapEntityToContact` output for
 * `AGENT_ACCESS_SAMPLE_ENTITIES` under the defaults; the MCPSettingsSection
 * test runs both and fails on any drift. The renderer does not import the
 * filter itself: this module stays a static sample.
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
 * The JSON `find-contacts` returns for the seeded entities under the default
 * grant (the text content of the tool result): no email addresses, and the
 * envelope keys after the tool's own.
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
    },
    {
      id: 'ent_sample_002',
      first_name: 'Sam',
      last_name: 'Okonkwo',
      company: 'Acme Corp',
      job_title: 'Product Lead',
      tags: [],
    },
  ],
  total: 2,
  via: 'PersonalFLOW',
  entity_refs: [
    { id: 'ent_sample_001', type: 'Contact' },
    { id: 'ent_sample_002', type: 'Contact' },
  ],
  omitted_fields: ['email', 'phone', 'notes', 'observations'],
  summaries_only: false,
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
