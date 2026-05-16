// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge sub-API: merge:* channels.
 * Feature: 002-dedup-merge-optimization
 * Feature: 004-merge-field-selection (N-way merge with field selections)
 */
import { ipcRenderer } from 'electron';

export const mergeAPI = {
  preview: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections?: Record<string, string>;
  }) =>
    ipcRenderer.invoke('merge:preview', {
      source_entity_ids: [params.primaryEntityId, ...params.duplicateEntityIds],
      field_selections: params.fieldSelections || {},
    }),
  execute: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
    createSnapshot?: boolean;
  }) =>
    ipcRenderer.invoke('merge:execute', {
      source_entity_ids: [params.primaryEntityId, ...params.duplicateEntityIds],
      field_selections: params.fieldSelections,
    }),
  validate: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
  }) =>
    ipcRenderer.invoke('merge:validate', {
      source_entity_ids: [params.primaryEntityId, ...params.duplicateEntityIds],
      field_selections: params.fieldSelections,
    }),
  undo: (mergeId: string) =>
    ipcRenderer.invoke('merge:undo', { merge_history_id: mergeId }),
  canUndo: (mergeId: string) =>
    ipcRenderer.invoke('merge:can-undo', { merge_history_id: mergeId }),
  getHistory: (params?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }) =>
    ipcRenderer.invoke('merge:get-history', {
      entity_id: params?.entityId,
      ...(params?.limit !== undefined && { limit: params.limit }),
      ...(params?.offset !== undefined && { offset: params.offset }),
    }),
  getRecent: (limit?: number) =>
    ipcRenderer.invoke('merge:get-recent', { limit: limit || 10 }),
  createSnapshot: (params: {
    entityId: string;
    metadata?: Record<string, any>;
  }) =>
    ipcRenderer.invoke('merge:create-snapshot', {
      entity_id: params.entityId,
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
