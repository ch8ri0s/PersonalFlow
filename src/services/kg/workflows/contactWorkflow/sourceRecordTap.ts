// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure, dependency-light helpers for Story 52.1 Phase B — routing LIVE
 * writes into the raw source-record layer (`ContactSourceRecordRepository`,
 * Phase A). These helpers contain no DB access so they're unit-testable in
 * isolation; the call sites (ContactWorkflowFacade, entityHandlers) own the
 * try/catch + repository construction and are responsible for making the
 * actual write non-fatal.
 */

import type { SourceConnector } from '../../../../types/merge-source';
import { isSourceConnector } from '../../../../types/merge-source';
import type { ContactSourceRecordInput } from '../../../../repositories/ContactSourceRecordRepository';

/**
 * Map an entity's `source` string to a source-record connector, or `null`
 * when it doesn't correspond to one of the four connectors that own a raw
 * per-contact record (`linkedin` | `gmail` | `apple` | `manual`).
 */
export function mapSourceToConnector(
  source: string | undefined | null
): SourceConnector | null {
  if (!source) return null;
  // Normalize casing/whitespace so 'LinkedIn' / 'apple ' / ' GMAIL' still map
  // to their connector instead of silently no-op'ing the raw-record write.
  // (Story 52.1 review)
  const normalized = source.trim().toLowerCase();
  if (normalized === 'apple_contacts' || normalized === 'apple') return 'apple';
  return isSourceConnector(normalized) ? normalized : null;
}

/**
 * Resolve the `remote_id` to key the source record on, per connector:
 * - linkedin: the profile URL (falls back to the entity id when absent)
 * - manual: always the entity id
 * - gmail/apple: the email address (falls back to the entity id when absent)
 */
function resolveRemoteId(
  connector: SourceConnector,
  entityId: string,
  contactData: { linkedin_url?: string; email?: string }
): string {
  // `||` (not `??`) so an empty-string linkedin_url/email (e.g. a scraper that
  // emits '' instead of omitting the field) falls back to the unique entityId
  // rather than keying every such record on (connector, '') and colliding.
  // (Story 52.1 review)
  if (connector === 'linkedin') return contactData.linkedin_url || entityId;
  if (connector === 'manual') return entityId;
  return contactData.email || entityId;
}

/**
 * Build the source-record input for a create-path write. Returns `null`
 * when `contactData.source` doesn't map to a known connector — callers
 * should treat that as "nothing to record" and skip the write entirely.
 */
export function buildCreateSourceRecordInput(
  entityId: string,
  contactData: {
    source?: string;
    linkedin_url?: string;
    email?: string;
    [k: string]: unknown;
  },
  observedAt: number
): { connector: SourceConnector; input: ContactSourceRecordInput } | null {
  const connector = mapSourceToConnector(contactData.source);
  if (!connector) return null;

  const remoteId = resolveRemoteId(connector, entityId, contactData);
  const input: ContactSourceRecordInput = {
    entityId,
    connector,
    source: connector,
    remoteId,
    payload: contactData,
    provenance: {
      source: connector,
      method: 'create',
      observed_at: observedAt,
    },
    observedAt,
  };
  return { connector, input };
}

/**
 * Build the source-record input for a manual field edit (`kg:entity:update`
 * on a Contact). `remote_id` is always the entity id — a manual edit has no
 * external identifier to key on.
 */
export function buildManualSourceRecordInput(
  entityId: string,
  payload: unknown,
  observedAt: number
): ContactSourceRecordInput {
  return {
    entityId,
    connector: 'manual',
    source: 'manual',
    remoteId: entityId,
    payload,
    provenance: {
      source: 'manual',
      method: 'manual-edit',
      observed_at: observedAt,
    },
    observedAt,
  };
}
