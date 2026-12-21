// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4 (D2): the typed envelope and the "via PersonalFLOW" marker.
 *
 * - Every result carries MCP `_meta: { via: "PersonalFLOW" }`, errors and
 *   gate or scope refusals included. There is no text prefix, so the text
 *   stays parseable JSON (and error texts are unchanged).
 * - A success payload keeps its keys at the top level and gains `via`,
 *   `entity_refs` (every returned entity), `omitted_fields` (the host's
 *   configured redaction kinds, never only the ones removed: D3) and
 *   `summaries_only`.
 */
import type { RedactionField } from '../../../shared/agentSurface/agentHostGrant';

export const AGENT_SURFACE_VIA = 'PersonalFLOW';

/** One returned entity, as `entity_refs` declares it. */
export interface EntityRef {
  id: string;
  type: string | null;
}

/** A result shape with the optional MCP `_meta`. */
interface MetaCarrier {
  _meta?: Record<string, unknown>;
}

/** `result` with the marker in its `_meta` (a copy; other `_meta` keys kept). */
export function withAgentMarker<T extends object>(
  result: T
): T & { _meta: Record<string, unknown> } {
  const meta = (result as MetaCarrier)._meta ?? {};
  return { ...result, _meta: { ...meta, via: AGENT_SURFACE_VIA } };
}

/** The success payload with the envelope keys added after today's keys. */
export function envelopePayload(
  payload: Record<string, unknown>,
  envelope: {
    entity_refs: EntityRef[];
    omitted_fields: readonly RedactionField[];
    summaries_only: boolean;
  }
): Record<string, unknown> {
  return {
    ...payload,
    via: AGENT_SURFACE_VIA,
    entity_refs: envelope.entity_refs,
    omitted_fields: [...envelope.omitted_fields],
    summaries_only: envelope.summaries_only,
  };
}
