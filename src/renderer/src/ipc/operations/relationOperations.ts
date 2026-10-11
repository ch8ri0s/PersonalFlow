// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation IPC Operations
 *
 * Type definitions for relation-level IPC operations.
 * These map to the `kg:relation:*` IPC channels.
 */

import type { ServiceResult } from '../createIPCClient';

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
 * Relation operations available through IPC.
 * Channel pattern: kg:relation:${methodName}
 */
export interface RelationOperations {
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
