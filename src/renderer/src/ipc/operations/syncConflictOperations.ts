// SPDX-License-Identifier: EUPL-1.2
/**
 * Sync Conflict IPC Operations (Story 53.2)
 *
 * Type definitions for `kg:sync:conflict:*` channels handled by
 * `src/electron/handlers/migrated/syncConflictHandlers.ts`.
 *
 * Channel pattern: kg:sync:conflict:${methodName}
 */

import type { ServiceResult } from '../createIPCClient';

export type SyncConflictFieldChoice = 'local' | 'remote';
export type SyncConflictStatus = 'open' | 'resolved' | 'superseded';
export type SyncConflictResolutionLabel =
  | 'prefer_local'
  | 'prefer_remote'
  | 'review'
  | 'manual';

/**
 * A single open (or resolved/superseded) sync conflict, as the Review Inbox
 * card renders it. `basePayload`/`localPayload`/`remotePayload` are opaque
 * per-field bags (the connector's raw record shape) -- the card renders
 * whatever keys are present rather than assuming a fixed contact shape.
 */
export interface SyncConflictRecord {
  id: string;
  source: string;
  ident: string;
  basePayload: Record<string, unknown> | null;
  localPayload: Record<string, unknown>;
  remotePayload: Record<string, unknown>;
  localVersion: string | null;
  remoteVersion: string | null;
  status: SyncConflictStatus;
  resolution: SyncConflictResolutionLabel | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplySyncConflictResolutionResult {
  outcome: 'resolved' | 'already_resolved';
  appliedFields: string[];
}

export interface SyncConflictOperations {
  listOpen: (params?: {
    source?: string;
  }) => Promise<ServiceResult<SyncConflictRecord[]>>;
  resolve: (params: {
    conflictId: string;
    perFieldChoices: Record<string, SyncConflictFieldChoice>;
  }) => Promise<ServiceResult<ApplySyncConflictResolutionResult>>;
}
