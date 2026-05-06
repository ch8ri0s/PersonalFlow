// SPDX-License-Identifier: EUPL-1.2
/**
 * Generic event subscription API: on/off/removeAllListeners across all
 * whitelisted event channels.
 */
import { ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  isValidEventChannel,
  VALID_EVENT_CHANNELS,
} from './helpers/channels';
import { listenerRegistry } from './helpers/listenerRegistry';
import { log } from './helpers/log';

export const eventAPI = {
  on: (channel: string, callback: (arg?: any) => void) => {
    if (isValidEventChannel(channel)) {
      const listener = (_: IpcRendererEvent, arg: any) => callback(arg);

      let channelListeners = listenerRegistry.get(channel);
      if (!channelListeners) {
        channelListeners = new Map();
        listenerRegistry.set(channel, channelListeners);
      }
      channelListeners.set(callback, listener);

      ipcRenderer.on(channel, listener);
      return () => {
        ipcRenderer.removeListener(channel, listener);
        channelListeners.delete(callback);
        if (channelListeners.size === 0) {
          listenerRegistry.delete(channel);
        }
      };
    }

    log.warn(`Invalid event channel: ${channel}`);
    return () => {};
  },

  off: (channel: string, callback?: (arg?: any) => void) => {
    if (callback) {
      const channelListeners = listenerRegistry.get(channel);
      if (!channelListeners) {
        log.warn(`No registered listener found for channel: ${channel}`);
        return;
      }
      const listener = channelListeners.get(callback);
      if (listener) {
        ipcRenderer.removeListener(channel, listener);
        channelListeners.delete(callback);
        if (channelListeners.size === 0) {
          listenerRegistry.delete(channel);
        }
      } else {
        log.warn(`No registered listener found for channel: ${channel}`);
      }
      return;
    }

    ipcRenderer.removeAllListeners(channel);
    listenerRegistry.delete(channel);
  },

  removeAllListeners: (channel?: string) => {
    if (channel) {
      ipcRenderer.removeAllListeners(channel);
      listenerRegistry.delete(channel);
    } else {
      // Remove all listeners for valid event channels (from single source of truth)
      for (const eventChannel of VALID_EVENT_CHANNELS) {
        ipcRenderer.removeAllListeners(eventChannel);
      }
      listenerRegistry.clear();
    }
  },
};
