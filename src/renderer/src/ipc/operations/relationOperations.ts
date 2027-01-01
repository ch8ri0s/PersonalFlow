// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation IPC Operations
 *
 * Type definitions for relation-level IPC operations.
 * These map to the `kg:relation:*` IPC channels.
 */

import type { ServiceResult } from '../createIPCClient';
import type {
  PersonRelationSide,
  PersonRelationType,
} from '../../../../shared/relations/personRelationTypes';

/** Single inference signal in slice 1. */
export type InferenceSignalType = 'co_attendance';

/**
 * Renderer-side (camelCase) shape of an inferred connection. The backend wire
 * format is snake_case; the kgRelationClient transform converts on the way out.
 */
export interface InferredConnection {
  fromEntityId: string;
  toEntityId: string;
  signalType: InferenceSignalType;
  /** Aggregate confidence in [0,1]. */
  confidence: number;
  /** Human-readable evidence (may contain meeting titles). */
  evidence: string;
  breakdown: {
    coAttendance: {
      sharedMeetingCount: number;
      mostRecentMeeting: { title: string; at: string };
      organizerLink: boolean;
      recurringLink: boolean;
    };
  };
}

/**
 * Shape of a relation row returned by kg:relation:query.
 * Fields mirror the SQL columns (snake_case) — this is the transport layer.
 */
export interface RelationQueryRow {
  id?: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, unknown>;
}

/**
 * Story 95.2 — renderer-side (camelCase) shape of one person relation as the
 * contact profile lists it. `side` is the listed contact's endpoint: word the
 * type with `relationTypes.<type>.<side>`.
 */
export interface ContactPersonRelation {
  relationId: string;
  relationType: PersonRelationType;
  side: PersonRelationSide;
  otherContactId: string;
  otherContactName: string | null;
  isCurrent: boolean;
  /** When the relation was added (the row's `created_at`). */
  createdAt: string;
  /** End date of an ended relation; null while current. */
  validTo: string | null;
}

/** Story 95.2 — the stored relation that refused a create (camelCase). */
export interface DuplicateRelationRefusal {
  fromEntityId: string;
  /** Null when the contact has no name (word it as "unnamed"). */
  fromName: string | null;
  toEntityId: string;
  toName: string | null;
  relationType: PersonRelationType;
  /** The stored row has ended: it is listed under Past. */
  isEnded: boolean;
}

/** Story 95.3 — whether the user knows a contact personally (camelCase). */
export interface KnownPersonallyState {
  contactId: string;
  knownPersonally: boolean;
}

/** The relation row a `create` returns (camelCase). */
export interface CreatedRelation {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  relationType: string;
}

/**
 * Relation operations available through IPC.
 * Channel pattern: kg:relation:${methodName}
 */
export interface RelationOperations {
  /**
   * Create a relation. A person relation refused by the duplicate rule fails
   * with `code: 'DUPLICATE_RELATION'` (`DUPLICATE_RELATION_CODE`) and
   * `details`: a {@link DuplicateRelationRefusal} naming the stored relation;
   * `error` holds the service's English text (what MCP assistants read).
   * Channel: kg:relation:create
   */
  create: (params: {
    fromEntityId: string;
    toEntityId: string;
    relationType: PersonRelationType;
  }) => Promise<ServiceResult<CreatedRelation>>;

  /**
   * End a relation as of today (local date, computed in main).
   * Channel: kg:relation:end
   */
  end: (params: { id: string }) => Promise<ServiceResult<unknown>>;

  /**
   * Soft-delete a relation, current or ended.
   * Channel: kg:relation:delete
   */
  delete: (params: { id: string }) => Promise<ServiceResult<void>>;

  /**
   * A contact's person relations, both directions, current and ended.
   * Channel: kg:relation:listForContact
   */
  listForContact: (params: {
    contactId: string;
  }) => Promise<ServiceResult<ContactPersonRelation[]>>;

  /**
   * Story 95.3 — whether the contact is marked "I know them".
   * Channel: kg:relation:getKnownPersonally
   */
  getKnownPersonally: (params: {
    contactId: string;
  }) => Promise<ServiceResult<KnownPersonallyState>>;

  /**
   * Story 95.3 — switch "I know them" on or off. On while on / off while off
   * succeeds without a write. Off ends the marker as of today (local date).
   * Channel: kg:relation:setKnownPersonally
   */
  setKnownPersonally: (params: {
    contactId: string;
    known: boolean;
  }) => Promise<ServiceResult<KnownPersonallyState>>;

  /**
   * Traverse relations from a given entity
   * Channel: kg:relation:traverse
   */
  traverse: (params: {
    entityId: string;
    depth?: number;
    relation_type?: string;
    direction?: 'incoming' | 'outgoing' | 'both';
  }) => Promise<ServiceResult<unknown[]>>;

  /**
   * Query relations by filter (from_entity_id, to_entity_id, relation_type).
   * Channel: kg:relation:query
   */
  query: (params: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    limit?: number;
  }) => Promise<ServiceResult<RelationQueryRow[]>>;

  /**
   * Infer ephemeral co-attendance connections for a focal contact.
   * Channel: kg:relation:inferConnections (read — no writes).
   */
  inferConnections: (params: {
    contactId: string;
    sizeCap?: number;
    floor?: number;
    halfLifeMonths?: number;
  }) => Promise<ServiceResult<InferredConnection[]>>;

  /**
   * Promote an inferred connection to a real met_at relation.
   * Channel: kg:relation:promoteInferred.
   */
  promoteInferred: (params: {
    fromEntityId: string;
    toEntityId: string;
    signalType: InferenceSignalType;
    confidence: number;
    evidence: string;
  }) => Promise<ServiceResult<{ relationId: string; alreadyExisted: boolean }>>;

  /**
   * Dismiss an inferred connection so it stops resurfacing.
   * Channel: kg:relation:dismissInferred.
   */
  dismissInferred: (params: {
    fromEntityId: string;
    toEntityId: string;
    signalType: InferenceSignalType;
  }) => Promise<ServiceResult<{ suppressed: true }>>;
}
