// SPDX-License-Identifier: EUPL-1.2
/**
 * User sub-API: kg:user:* channels.
 */
import { ipcRenderer } from 'electron';

export const userAPI = {
  getCurrent: () => ipcRenderer.invoke('kg:user:getCurrent'),
  update: (data: any) => ipcRenderer.invoke('kg:user:update', data),
  getPreferences: () => ipcRenderer.invoke('kg:user:getPreferences'),
  setPreference: (key: string, value: any) =>
    ipcRenderer.invoke('kg:user:setPreference', { key, value }),
  getOnboarding: () => ipcRenderer.invoke('kg:user:getOnboarding'),
  updateOnboarding: (step: number, completed: boolean) =>
    ipcRenderer.invoke('kg:user:updateOnboarding', { step, completed }),
  getEmails: () => ipcRenderer.invoke('kg:user:getEmails'),
  addEmail: (params: {
    address: string;
    type?: string;
    is_primary?: boolean;
  }) => ipcRenderer.invoke('kg:user:addEmail', params),
  updateEmail: (params: {
    email_id: string;
    address?: string;
    type?: string;
    is_primary?: boolean;
  }) => ipcRenderer.invoke('kg:user:updateEmail', params),
  removeEmail: (params: { email_id: string }) =>
    ipcRenderer.invoke('kg:user:removeEmail', params),
};
