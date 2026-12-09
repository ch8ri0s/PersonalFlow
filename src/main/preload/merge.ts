// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge sub-API: merge:* channels.
 * Feature: 002-dedup-merge-optimization
 * Feature: 004-merge-field-selection (N-way merge with field selections)
 *
 * Param casing: the only production caller is the renderer's
 * `mergeDirectClient`, whose config snake-cases every outgoing key
 * (`transformToSnakeCase: true` — N-way `executeWithSelections` relies on
 * it). So these methods receive snake_case params and must read snake_case
 * keys. Reading camelCase here made `duplicateEntityIds` undefined and every
 * two-record merge from the Duplicates page threw "not iterable".
 */
import { ipcRenderer } from 'electron';

/** Two-record merge params as they arrive from `mergeDirectClient`. */
interface MergeEntitiesParams {
  primary_entity_id: string;
  duplicate_entity_ids: string[];
  field_selections?: Record<string, string>;
  create_snapshot?: boolean;
}

const toSourceEntityIds = (params: MergeEntitiesParams): string[] => [
  params.primary_entity_id,
  ...params.duplicate_entity_ids,
];

export const mergeAPI = {
  preview: (params: MergeEntitiesParams) =>
    ipcRenderer.invoke('merge:preview', {
      source_entity_ids: toSourceEntityIds(params),
      field_selections: params.field_selections || {},
    }),
  execute: (params: MergeEntitiesParams) =>
    ipcRenderer.invoke('merge:execute', {
      source_entity_ids: toSourceEntityIds(params),
      field_selections: params.field_selections,
    }),
  validate: (params: MergeEntitiesParams) =>
    ipcRenderer.invoke('merge:validate', {
      source_entity_ids: toSourceEntityIds(params),
      field_selections: params.field_selections,
    }),
  undo: (mergeId: string) =>
    ipcRenderer.invoke('merge:undo', { merge_history_id: mergeId }),
  canUndo: (mergeId: string) =>
    ipcRenderer.invoke('merge:can-undo', { merge_history_id: mergeId }),
  getHistory: (params?: {
    entity_id?: string;
    limit?: number;
    offset?: number;
  }) =>
    ipcRenderer.invoke('merge:get-history', {
      entity_id: params?.entity_id,
      ...(params?.limit !== undefined && { limit: params.limit }),
      ...(params?.offset !== undefined && { offset: params.offset }),
    }),
  getRecent: (limit?: number) =>
    ipcRenderer.invoke('merge:get-recent', { limit: limit || 10 }),
  createSnapshot: (params: {
    entity_id: string;
    metadata?: Record<string, any>;
  }) =>
    ipcRenderer.invoke('merge:create-snapshot', {
      entity_id: params.entity_id,
      ...(params.metadata && { metadata: params.metadata }),
    }),
  getSnapshots: (entityId: string) =>
    ipcRenderer.invoke('merge:get-snapshots', { entity_id: entityId }),
  restoreFromSnapshot: (snapshotId: string) =>
    ipcRenderer.invoke('merge:restore-from-snapshot', {
      snapshot_id: snapshotId,
    }),

  // Feature: 004-merge-field-selection - N-way merge with field selections
  getCandidates: (groupId: string) =>
    ipcRenderer.invoke('merge:get-candidates', { duplicate_group_id: groupId }),
  executeWithSelections: (request: {
    duplicate_group_id: string;
    representative_entity_id: string;
    duplicate_entity_ids: string[];
    field_selections: {
      first_name: string | null;
      last_name: string | null;
      company_id: string | null;
      selected_email_ids: string[];
      selected_phone_ids: string[];
      selected_meeting_ids: string[];
    };
  }) => ipcRenderer.invoke('merge:execute-with-selections', request),
  previewWithSelections: (request: {
    duplicate_group_id: string;
    field_selections: {
      first_name: string | null;
      last_name: string | null;
      company_id: string | null;
      selected_email_ids: string[];
      selected_phone_ids: string[];
      selected_meeting_ids: string[];
    };
  }) => ipcRenderer.invoke('merge:preview-with-selections', request),
  validateSelections: (selections: {
    first_name: string | null;
    last_name: string | null;
    company_id: string | null;
    selected_email_ids: string[];
    selected_phone_ids: string[];
    selected_meeting_ids: string[];
  }) =>
    ipcRenderer.invoke('merge:validate-selections', {
      field_selections: selections,
    }),
};
