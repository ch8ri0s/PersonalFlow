// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact detail sub-API: contact:* channels.
 * Feature: 006-contact-details-page
 */
import { ipcRenderer } from 'electron';

export const contactDetailAPI = {
  getDetail: (params: {
    id: string;
    includeEmployment?: boolean;
    includeNotes?: boolean;
    includeLastInteraction?: boolean; // Story 3-4
  }) => ipcRenderer.invoke('contact:getDetail', params),
  updateTags: (params: {
    contactId: string;
    tags: string[];
    operation?: 'set' | 'add' | 'remove';
  }) => ipcRenderer.invoke('contact:updateTags', params),
  getAvailableTags: (params?: { search?: string; limit?: number }) =>
    ipcRenderer.invoke('contact:getAvailableTags', params || {}),
  // Story 1.8: Update employment relationship dates and job title
  updateEmployment: (params: {
    contactId: string;
    relationId: string;
    jobTitle?: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
  }) => ipcRenderer.invoke('contact:updateEmployment', params),
  // Story 3-4, Task 4: Batch fetch last interactions for contact list
  batchLastInteractions: (params: { contactIds: string[] }) =>
    ipcRenderer.invoke('contact:batchLastInteractions', params),
  // Change company — closes previous employment via ContactRelationService
  changeCompany: (params: {
    contactId: string;
    companyId?: string;
    companyName?: string;
    jobTitle?: string;
  }) => ipcRenderer.invoke('contact:changeCompany', params),
  // Story 1.13: Bulk operations on contacts
  bulkDelete: (params: { contactIds: string[] }) =>
    ipcRenderer.invoke('contact:bulkDelete', params),
  bulkUpdateTags: (params: {
    contactIds: string[];
    tags: string[];
    operation: 'add' | 'remove' | 'set';
  }) => ipcRenderer.invoke('contact:bulkUpdateTags', params),
  bulkExport: (params: {
    contactIds: string[];
    format?: 'csv' | 'json' | 'vcard';
  }) => ipcRenderer.invoke('contact:bulkExport', params),
  bulkRestore: (params: { snapshots: Array<{ id: string; data: any }> }) =>
    ipcRenderer.invoke('contact:bulkRestore', params),
};
