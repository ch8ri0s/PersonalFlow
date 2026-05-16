// SPDX-License-Identifier: EUPL-1.2
/**
 * Secured invoke API with channel whitelist validation.
 * Prevents arbitrary IPC channel access from renderer code.
 */
import { ipcRenderer } from 'electron';
import { isAllowedChannel } from './helpers/channels';
import { log } from './helpers/log';

export const invokeAPI = {
  invoke: (channel: string, params?: any): Promise<any> => {
    if (!isAllowedChannel(channel)) {
      log.error(`Blocked IPC invoke to non-whitelisted channel: ${channel}`);
      return Promise.reject(
        new Error(
          `IPC channel "${channel}" is not allowed. Contact support if this is a legitimate channel.`
        )
      );
    }
    return ipcRenderer.invoke(channel, params);
  },
  query: (operation: string, params?: any): Promise<any> => {
    if (!isAllowedChannel(operation)) {
      log.error(`Blocked IPC query to non-whitelisted channel: ${operation}`);
      return Promise.reject(
        new Error(
          `IPC channel "${operation}" is not allowed. Contact support if this is a legitimate channel.`
        )
      );
    }
    return ipcRenderer.invoke(operation, params);
  },
};
