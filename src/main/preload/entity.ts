// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity sub-API: kg:entity:* channels.
 */
import { ipcRenderer } from 'electron';

export const entityAPI = {
  create: (params: { type: string; data: any }) =>
    ipcRenderer.invoke('kg:entity:create', params),
  createWithDuplicateCheck: (params: {
    type: string;
    data: any;
    options?: {
      userId?: string;
      confidence?: number;
      source?: string;
      skipDuplicateCheck?: boolean;
      similarityThreshold?: number;
      maxDuplicates?: number;
    };
  }) => ipcRenderer.invoke('kg:entity:createWithDuplicateCheck', params),
  get: (params: { id: string }) => ipcRenderer.invoke('kg:entity:get', params),
  // Story 55.1: stamp last_verified_at without changing any field.
  markVerified: (params: { id: string }) =>
    ipcRenderer.invoke('kg:entity:markVerified', params),
  update: (params: { id: string; updates: any }) =>
    ipcRenderer.invoke('kg:entity:update', {
      id: params.id,
      data: params.updates,
    }),
  delete: (params: { id: string }) =>
    ipcRenderer.invoke('kg:entity:delete', params),
  getCascadeImpact: (params: { id: string }) =>
    ipcRenderer.invoke('kg:entity:getCascadeImpact', params),
  restore: (params: { id: string; deletedAt: string }) =>
    ipcRenderer.invoke('kg:entity:restore', params),
  search: (params: { query: any }) =>
    ipcRenderer.invoke('kg:entity:search', params),
  getByType: (params: {
    type: string;
    filters?: any;
    sort?: any;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:entity:getByType', params),
  query: (params: {
    type?: string;
    filters?: any;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:entity:query', params),
  navigation: (params: { currentId: string; type?: string }) =>
    ipcRenderer.invoke('kg:entity:navigation', params),
  getBatch: (params: { ids: string[] }) =>
    ipcRenderer.invoke('kg:entity:getBatch', params),
};
