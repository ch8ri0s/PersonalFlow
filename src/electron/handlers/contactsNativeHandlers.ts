import { IpcMain } from 'electron';
import { MacContactsBridge } from '../services/MacContactsBridge';
import { logger } from '../../utils/logger';

export function registerContactsNativeHandlers(ipcMain: IpcMain): string[] {
  // Only register on macOS
  if (process.platform !== 'darwin') {
    logger.info('Skipping macOS Contacts handlers: not running on macOS');
    return [];
  }

  const events: string[] = [];
  const bridge = MacContactsBridge.getInstance();

  ipcMain.handle('contactsNative:getStatus', async () => {
    try { return { success: true, data: await bridge.getStatus() }; } catch (e: any) {
      logger.error('contactsNative:getStatus failed', { error: e?.message || String(e) });
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:getStatus');

  ipcMain.handle('contactsNative:enable', async () => {
    try { return { success: true, data: await bridge.enable() }; } catch (e: any) {
      logger.error('contactsNative:enable failed', { error: e?.message || String(e) });
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:enable');

  ipcMain.handle('contactsNative:disable', async () => {
    try { return { success: true, data: await bridge.disable() }; } catch (e: any) {
      logger.error('contactsNative:disable failed', { error: e?.message || String(e) });
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:disable');

  // Future read APIs
  ipcMain.handle('contactsNative:list', async (_evt, params) => {
    try { return { success: true, data: await bridge.list(params) }; } catch (e: any) {
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:list');

  ipcMain.handle('contactsNative:search', async (_evt, query: string) => {
    try { return { success: true, data: await bridge.search(query) }; } catch (e: any) {
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:search');

  ipcMain.handle('contactsNative:getById', async (_evt, id: string) => {
    try { return { success: true, data: await bridge.getById(id) }; } catch (e: any) {
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:getById');

  ipcMain.handle('contactsNative:getChanges', async (_evt, sinceToken?: string) => {
    try { return { success: true, data: await bridge.getChanges(sinceToken) }; } catch (e: any) {
      return { success: false, error: e?.message || 'Unknown error' };
    }
  });
  events.push('contactsNative:getChanges');

  return events;
}
