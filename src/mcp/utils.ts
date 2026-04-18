// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Server Utilities — shared response helpers and entity mappers.
 */

/** Build a successful MCP tool response with JSON text content. */
export function textResponse(data: unknown): {
  content: { type: 'text'; text: string }[];
} {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

/** Build an MCP tool error response. */
export function errorResponse(message: string): {
  content: { type: 'text'; text: string }[];
  isError: true;
} {
  return {
    content: [
      {
        type: 'text' as const,
        text: message,
      },
    ],
    isError: true,
  };
}

/** Extract base contact fields from an entity. */
function baseContact(entity: any): Record<string, any> {
  const props = entity.properties || {};
  return {
    id: entity.id,
    first_name: props.first_name || '',
    last_name: props.last_name || '',
    company: props.company || null,
    job_title: props.job_title || null,
    tags: props.tags || [],
    emails: props.emails?.map((e: any) => e.address || e) || [],
  };
}

/** Augment a contact record with optional extra fields. */
function addOptionalFields(
  contact: Record<string, any>,
  entity: any,
  opts?: { phones?: boolean; linkedin?: boolean; created_at?: boolean }
): void {
  const props = entity.properties || {};
  if (opts?.phones)
    contact.phones = props.phones?.map((p: any) => p.number || p) || [];
  if (opts?.linkedin) contact.linkedin_url = props.linkedin_url || null;
  if (opts?.created_at) contact.created_at = entity.created_at || null;
}

/**
 * Map an entity's properties to a contact summary object.
 * Used by multiple tools to avoid duplicated property extraction.
 */
export function mapEntityToContact(
  entity: any,
  opts?: { phones?: boolean; linkedin?: boolean; created_at?: boolean }
): Record<string, any> {
  const contact = baseContact(entity);
  addOptionalFields(contact, entity, opts);
  return contact;
}
