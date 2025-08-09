/**
 * Contact Search Handler
 * Handles search and filtering operations for contacts
 */
import { IpcMain } from 'electron';
import { Services } from '../../../types/serviceManager';
import {
  UnifiedHandlerFactory as HandlerFactory,
  EntityConfig,
} from '../UnifiedHandlerFactory';
import { ExtendedContactService } from './types';
import { ContactEvents } from '../../../contracts/contacts';

export const SEARCH_EVENTS = {
  SEARCH: ContactEvents.search,
};

export function registerSearchHandlers(
  ipcMain: IpcMain,
  services: Services,
  contactCrudConfig: EntityConfig
): string[] {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // SEARCH AND FILTERING
  const searchEvents = HandlerFactory.createSearchHandler(
    ipcMain,
    extendedContactService,
    contactCrudConfig
  );
  registeredEvents.push(...searchEvents);

  return registeredEvents;
}
