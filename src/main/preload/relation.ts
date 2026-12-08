// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation sub-API: kg:relation:* channels.
 */
import { ipcRenderer } from 'electron';
import {
  transformArrayResult,
  transformEmploymentAsOfFromBackend,
  transformContactAtCompanyFromBackend,
} from './helpers/transforms';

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
  // Story 56.2 — point-in-time employment. The typed relationDirectClient
  // deep-transforms args to snake_case before invoking this, so `params` is
  // already snake_case ({ contact_id, date }) — forward it opaquely. The
  // explicit result transform guarantees camelCase data regardless of the
  // client's own (idempotent) camelCase pass.
  employerAsOf: (params: Record<string, unknown>) =>
    transformArrayResult(
      ipcRenderer.invoke('kg:relation:employerAsOf', params),
      transformEmploymentAsOfFromBackend
    ),
  contactsAtCompany: (params: Record<string, unknown>) =>
    transformArrayResult(
      ipcRenderer.invoke('kg:relation:contactsAtCompany', params),
      transformContactAtCompanyFromBackend
    ),
  // Story 93.2 — the onboarding graph pane's compact read. Forwarded opaquely
  // (the typed client converts keys both ways); `{}` when called bare, since
  // the channel's schema is an object.
  getOnboardingGraph: (params?: Record<string, unknown>) =>
    ipcRenderer.invoke('kg:relation:getOnboardingGraph', params ?? {}),
};
