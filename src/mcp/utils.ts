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

/**
 * Story 72.5: the one answer for an entity or relation id an agent may not
 * see — unknown, non-current, of a hidden type, Sensitive, or attached to a
 * Sensitive record. Untyped, and identical in every case, so the answer never
 * tells a private record from a missing one.
 */
export const AGENT_RECORD_NOT_FOUND_TEMPLATE =
  'No PersonalFLOW record with id `<id>` was found.';

/** The not-found error response for `id` ({@link AGENT_RECORD_NOT_FOUND_TEMPLATE}). */
export function recordNotFoundResponse(id: string): {
  content: { type: 'text'; text: string }[];
  isError: true;
} {
  return errorResponse(
    AGENT_RECORD_NOT_FOUND_TEMPLATE.replace('<id>', () => id)
  );
}

/**
 * Typed error codes a host can branch on. Only the codes this server emits
 * today are listed; the full AR-29 set lands with the shared host types.
 */
export type McpErrorCode = 'MCP_DISABLED';

/**
 * Build an MCP tool error response whose text is JSON carrying a typed code:
 * `{"error":{"code":"MCP_DISABLED","message":"..."}}`.
 */
export function typedErrorResponse(
  code: McpErrorCode,
  message: string
): {
  content: { type: 'text'; text: string }[];
  isError: true;
} {
  return errorResponse(JSON.stringify({ error: { code, message } }));
}

/**
 * Extract base contact fields from an entity. `company` and `job_title` fall
 * back to the keys the app's contact view (`entityToContact`) and the gap
 * engine (`gapPresence`) also read — `company_name`; `current_position`, then
 * `title` — so an assistant sees the role or company a gap says is there
 * (user decision 2026-12-12). The hidden-company rule strips every company
 * key, `company_name` included, before this runs (`AgentReadService`).
 */
function baseContact(entity: any): Record<string, any> {
  const props = entity.properties || {};
  return {
    id: entity.id,
    first_name: props.first_name || '',
    last_name: props.last_name || '',
    company: props.company || props.company_name || null,
    job_title: props.job_title || props.current_position || props.title || null,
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

/**
 * Map any entity to a compact summary. Contacts get the full contact shape;
 * other entity types (Company, Tag, Note, …) get id/type/name.
 */
export function mapEntitySummary(entity: any): Record<string, any> {
  if (entity?.type === 'Contact') {
    return { type: 'Contact', ...mapEntityToContact(entity) };
  }
  return {
    id: entity?.id,
    type: entity?.type || null,
    name: entity?.name || entity?.properties?.name || null,
  };
}
