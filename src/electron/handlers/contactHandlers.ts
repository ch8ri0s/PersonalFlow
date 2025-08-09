/**
 * Contact management IPC handlers - Modular Implementation
 * Delegates to modular contact handlers for better maintainability
 *
 * @deprecated - Use contact/index.ts directly for new implementations
 * This file is maintained for backward compatibility
 */
import { IpcMain } from 'electron';
import { Services } from '../../types/serviceManager';
import {
  registerContactHandlers as registerModularContactHandlers,
  CONTACT_EVENTS,
} from './contact';

// Re-export events for backward compatibility
export { CONTACT_EVENTS };

/**
 * Register contact-related IPC handlers
 * This is a wrapper around the modular implementation
 *
 * @deprecated - Import from './contact' directly for new code
 */
export async function registerContactHandlers(
  ipcMain: IpcMain,
  services: Services
): Promise<string[]> {
  // Delegate to the modular implementation
  return registerModularContactHandlers(ipcMain, services);
}

export default registerContactHandlers;
