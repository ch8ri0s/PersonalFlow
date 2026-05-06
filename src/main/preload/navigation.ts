// SPDX-License-Identifier: EUPL-1.2
/**
 * Navigation tracking sub-API: navigation:* channels.
 * Story 3.8
 */
import { ipcRenderer } from 'electron';

export const navigationAPI = {
  trackVisit: (params: {
    entityId: string;
    entityType: 'Contact' | 'Company';
    entityName?: string;
  }) => ipcRenderer.invoke('navigation:trackVisit', params),
  getRecent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => ipcRenderer.invoke('navigation:getRecent', params || {}),
  getFrequent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => ipcRenderer.invoke('navigation:getFrequent', params || {}),
  clearHistory: () => ipcRenderer.invoke('navigation:clearHistory', {}),
  removeEntry: (params: { entityId: string }) =>
    ipcRenderer.invoke('navigation:removeEntry', params),
};
