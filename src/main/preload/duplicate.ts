// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate detection sub-API: duplicate:* channels.
 * Feature: 002-dedup-merge-optimization
 */
import { ipcRenderer } from 'electron';
import type { FindAllDuplicatesRequest } from '../../contracts/dedup/duplicate-detection.contract';

export const duplicateAPI = {
  findAll: (params?: {
    entityType?: 'Contact' | 'Company';
    similarityThreshold?: number;
  }) => {
    // Zod schema will apply defaults for missing fields in options
    const payload = {
      entity_type: params?.entityType ?? 'Contact',
      options:
        params?.similarityThreshold === undefined
          ? undefined
          : { threshold: params.similarityThreshold },
    } as FindAllDuplicatesRequest;

    return ipcRenderer.invoke('duplicate:find-all', payload);
  },
  findForEntity: (
    entityId: string,
    params?: { similarityThreshold?: number }
  ) =>
    ipcRenderer.invoke('duplicate:find-for-entity', {
      entity_id: entityId,
      options: params?.similarityThreshold
        ? {
            threshold: params.similarityThreshold,
          }
        : undefined,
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
  createBatch: (params: { groupIds: string[]; batchName?: string }) =>
    ipcRenderer.invoke('duplicate:create-batch', {
      group_ids: params.groupIds,
      batch_name: params.batchName,
    }),
  getBatchQueue: (batchId: string) =>
    ipcRenderer.invoke('duplicate:get-batch-queue', { batch_id: batchId }),
  createManualGroup: (params: {
    entityIds: string[];
    entityType: 'Contact' | 'Company';
  }) =>
    ipcRenderer.invoke('duplicate:create-manual-group', {
      entity_ids: params.entityIds,
      entity_type: params.entityType,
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
  runHistoricalSweep: (params?: { autoMerge?: boolean }) =>
    ipcRenderer.invoke('duplicate:run-historical-sweep', {
      auto_merge: params?.autoMerge,
    }),
  /** PERF-02 — abort in-flight duplicate:find-all */
  cancelScan: () => ipcRenderer.invoke('duplicate:cancel-scan', {}),
};
