// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow sub-API: kg:workflow:* channels.
 */
import { ipcRenderer } from 'electron';

export const workflowAPI = {
  createContact: (params: { data: any }) =>
    ipcRenderer.invoke('kg:workflow:createContact', {
      contact_data: params.data,
    }),
  updateContact: (params: {
    contactId: string;
    contact_data?: Record<string, any>;
    add_emails?: Array<{
      address: string;
      type?: string;
      is_primary?: boolean;
    }>;
    remove_emails?: string[];
    update_emails?: Array<{
      id: string;
      address?: string;
      is_primary?: boolean;
      type?: string;
    }>;
    add_phones?: Array<{ number: string; type?: string; is_primary?: boolean }>;
    remove_phones?: string[];
    update_phones?: Array<{
      id: string;
      number?: string;
      is_primary?: boolean;
      type?: string;
    }>;
    user_id?: string;
  }) =>
    ipcRenderer.invoke('kg:workflow:updateContact', {
      contact_id: params.contactId,
      contact_data: params.contact_data,
      add_emails: params.add_emails,
      remove_emails: params.remove_emails,
      update_emails: params.update_emails,
      add_phones: params.add_phones,
      remove_phones: params.remove_phones,
      update_phones: params.update_phones,
      user_id: params.user_id,
    }),
  mergeEntities: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
  }) =>
    // Keys follow workflowMergeEntitiesSchema; the old primaryId /
    // secondaryIds payload was rejected by validation.
    ipcRenderer.invoke('kg:workflow:mergeEntities', {
      primary_entity_id: params.primaryEntityId,
      duplicate_entity_ids: params.duplicateEntityIds,
    }),
  importData: (params: { data: any; format: string }) =>
    ipcRenderer.invoke('kg:workflow:import', params),
  deduplicateAll: () => ipcRenderer.invoke('kg:workflow:deduplicateAll'),
};
