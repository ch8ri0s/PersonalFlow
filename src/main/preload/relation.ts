// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation sub-API: kg:relation:* channels.
 */
import { ipcRenderer } from 'electron';

export const relationAPI = {
  create: (params: {
    from: string;
    to: string;
    type: string;
    properties?: any;
  }) =>
    ipcRenderer.invoke('kg:relation:create', {
      from_entity_id: params.from,
      to_entity_id: params.to,
      relation_type: params.type,
      properties: params.properties,
    }),
  get: (id: string) => ipcRenderer.invoke('kg:relation:get', { id }),
  delete: (id: string) => ipcRenderer.invoke('kg:relation:delete', { id }),
  findRelations: (params: { fromEntityId: string; relationType: string }) =>
    ipcRenderer.invoke('kg:relation:query', {
      from_entity_id: params.fromEntityId,
      relation_type: params.relationType,
    }),
  traverse: (entityId: string, options?: any) =>
    ipcRenderer.invoke('kg:relation:traverse', {
      entity_id: entityId,
      ...options,
    }),
  network: (entityId: string, degrees?: number, relationTypes?: string[]) =>
    ipcRenderer.invoke('kg:relation:network', {
      entity_id: entityId,
      depth: degrees,
      relation_types: relationTypes,
    }),
  query: (params: {
    from_entity_id?: string | string[];
    to_entity_id?: string | string[];
    relation_type?: string;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:relation:query', params),
  getGraphEdges: (params: { entity_ids: string[]; limit?: number }) =>
    ipcRenderer.invoke('kg:relation:getGraphEdges', params),
};
