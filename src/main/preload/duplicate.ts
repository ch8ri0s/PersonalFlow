// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate detection sub-API: duplicate:* channels.
 * Feature: 002-dedup-merge-optimization
 *
 * Param casing: the renderer reaches these through `duplicateDirectClient`,
 * whose config snake-cases every outgoing key — so object params arrive as
 * `entity_type` / `similarity_threshold` / `group_ids`, never camelCase.
 * (`pinField` / `unpinField` go through the no-transform `duplicatePinClient`.)
 * Reading camelCase here dropped company scans to Contact, lost thresholds,
 * and sent create-batch and create-manual-group (Manual Merge) empty payloads.
 */
import { ipcRenderer } from 'electron';
import type { FindAllDuplicatesRequest } from '../../contracts/dedup/duplicate-detection.contract';

export const duplicateAPI = {
  findAll: (params?: {
    entity_type?: 'Contact' | 'Company';
    similarity_threshold?: number;
  }) => {
    // Zod schema will apply defaults for missing fields in options
    const payload = {
      entity_type: params?.entity_type ?? 'Contact',
      options:
        params?.similarity_threshold === undefined
          ? undefined
          : { threshold: params.similarity_threshold },
    } as FindAllDuplicatesRequest;

    return ipcRenderer.invoke('duplicate:find-all', payload);
  },
  findForEntity: (
    entityId: string,
    params?: { similarity_threshold?: number }
  ) =>
    ipcRenderer.invoke('duplicate:find-for-entity', {
      entity_id: entityId,
      options:
        params?.similarity_threshold === undefined
          ? undefined
          : { threshold: params.similarity_threshold },
    }),
  getGroups: (params?: {
    filters?: {
      status?: 'pending' | 'reviewed' | 'dismissed';
      entity_type?: 'Contact' | 'Company';
      confidence_min?: number;
      confidence_max?: number;
      batch_id?: string;
    };
    pagination?: {
      limit?: number;
      offset?: number;
    };
    include_members?: boolean;
  }) => ipcRenderer.invoke('duplicate:get-groups', params || {}),
  getGroup: (groupId: string) =>
    ipcRenderer.invoke('duplicate:get-group', { group_id: groupId }),
  createBatch: (params: { group_ids: string[]; batch_name?: string }) =>
    ipcRenderer.invoke('duplicate:create-batch', {
      group_ids: params.group_ids,
      batch_name: params.batch_name,
    }),
  getBatchQueue: (batchId: string) =>
    ipcRenderer.invoke('duplicate:get-batch-queue', { batch_id: batchId }),
  createManualGroup: (params: {
    entity_ids: string[];
    entity_type: 'Contact' | 'Company';
  }) =>
    ipcRenderer.invoke('duplicate:create-manual-group', {
      entity_ids: params.entity_ids,
      entity_type: params.entity_type,
    }),
  markReviewed: (groupId: string, action: 'merge' | 'keep-separate') =>
    ipcRenderer.invoke('duplicate:mark-reviewed', {
      group_id: groupId,
      decision: action === 'merge' ? 'merge' : 'skip',
    }),
  dismiss: (groupId: string) =>
    ipcRenderer.invoke('duplicate:dismiss', { group_id: groupId }),
  pinField: (params: { entityId: string; field: string; value: unknown }) =>
    ipcRenderer.invoke('duplicate:pin-field', {
      entity_id: params.entityId,
      field: params.field,
      value: params.value,
    }),
  unpinField: (params: { entityId: string; field: string }) =>
    ipcRenderer.invoke('duplicate:unpin-field', {
      entity_id: params.entityId,
      field: params.field,
    }),
  // Story 52.7 — user-invoked historical dedup sweep over the existing corpus.
  runHistoricalSweep: (params?: { auto_merge?: boolean }) =>
    ipcRenderer.invoke('duplicate:run-historical-sweep', {
      auto_merge: params?.auto_merge,
    }),
  /** PERF-02 — abort in-flight duplicate:find-all */
  cancelScan: () => ipcRenderer.invoke('duplicate:cancel-scan', {}),
};
