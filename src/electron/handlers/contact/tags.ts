/**
 * Contact Tags Handler
 * Handles tag management operations for contacts
 */
import { IpcMain } from 'electron';
import { Services } from '../../../types/serviceManager';
import {
  UnifiedHandlerFactory as HandlerFactory,
  EntityConfig,
} from '../UnifiedHandlerFactory';
import ContactHandlerFactory from '../ContactHandlerFactory';
import { ExtendedContactService } from './types';

export const TAG_EVENTS = {
  ADD_TAG: 'contact:addTag',
  REMOVE_TAG: 'contact:removeTag',
  GET_TAGS: 'contact:getTags',
  UPDATE_TAGS: 'contact:updateTags',
};

export function registerTagHandlers(
  ipcMain: IpcMain,
  services: Services,
  contactCrudConfig: EntityConfig
): string[] {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // TAG MANAGEMENT
  const tagEvents = HandlerFactory.createTagHandlers(
    ipcMain,
    extendedContactService,
    contactCrudConfig
  );
  registeredEvents.push(...tagEvents);

  // Additional contact-specific tag handlers if needed
  // (Most tag functionality is handled by the generic tag handlers above)

  return registeredEvents;
}

export function registerContactSpecificHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // CONTACT-SPECIFIC HANDLERS (includes last contacted, contact methods, addresses)
  const contactSpecificEvents =
    ContactHandlerFactory.createContactSpecificHandlers(
      ipcMain,
      extendedContactService,
      'contact'
    );
  registeredEvents.push(...contactSpecificEvents);

  return registeredEvents;
}
