// SPDX-License-Identifier: EUPL-1.2
/**
 * Mac Contacts change detection sub-API: macContacts:* channels.
 * Epic 9
 */
import { ipcRenderer } from 'electron';

export const macContactsAPI = {
  detectChanges: () => ipcRenderer.invoke('macContacts:detectChanges', {}),
  getDetectedChanges: () =>
    ipcRenderer.invoke('macContacts:getDetectedChanges', {}),
  acceptChange: (params: { changeId: string }) =>
    ipcRenderer.invoke('macContacts:acceptChange', params),
  ignoreChange: (params: { changeId: string }) =>
    ipcRenderer.invoke('macContacts:ignoreChange', params),
  acceptAllChanges: (params: { contactId: string }) =>
    ipcRenderer.invoke('macContacts:acceptAllChanges', params),
  getChangeStats: () => ipcRenderer.invoke('macContacts:getChangeStats', {}),
};
