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
import { ExtendedContactService } from './types';
import { ContactEvents } from '../../../contracts/contacts';

export const TAG_EVENTS = {
  ADD_TAG: ContactEvents.addTag,
  REMOVE_TAG: ContactEvents.removeTag,
  GET_TAGS: ContactEvents.getTags,
  UPDATE_TAGS: ContactEvents.updateTags,
};

export function registerTagHandlers(
  ipcMain: IpcMain,
  services: Services,
  contactCrudConfig: EntityConfig
): string[] {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  if (typeof extendedContactService.addTag === 'function') {
    const addTagEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      TAG_EVENTS.ADD_TAG,
      (id: string, tag: string) => extendedContactService.addTag(id, tag),
      {
        context: `${contactCrudConfig.entityName} Tag Handler`,
        operation: `Add Tag to ${contactCrudConfig.entityName}`,
        requiredParams: ['id', 'tag'],
        middleware: contactCrudConfig.middleware,
      }
    );
    registeredEvents.push(addTagEvent);
  }

  if (typeof extendedContactService.removeTag === 'function') {
    const removeTagEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      TAG_EVENTS.REMOVE_TAG,
      (id: string, tag: string) => extendedContactService.removeTag(id, tag),
      {
        context: `${contactCrudConfig.entityName} Tag Handler`,
        operation: `Remove Tag from ${contactCrudConfig.entityName}`,
        requiredParams: ['id', 'tag'],
        middleware: contactCrudConfig.middleware,
      }
    );
    registeredEvents.push(removeTagEvent);
  }

  if (
    typeof extendedContactService.getTags === 'function' ||
    typeof extendedContactService.getContactTags === 'function'
  ) {
    const getTagsMethod =
      extendedContactService.getTags || extendedContactService.getContactTags;
    const getTagsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      TAG_EVENTS.GET_TAGS,
      (id: string) => getTagsMethod.call(extendedContactService, id),
      {
        context: `${contactCrudConfig.entityName} Tag Handler`,
        operation: `Get ${contactCrudConfig.entityName} Tags`,
        requiredParams: ['id'],
        middleware: contactCrudConfig.middleware,
      }
    );
    registeredEvents.push(getTagsEvent);
  }

  if (typeof extendedContactService.updateTags === 'function') {
    const updateTagsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      TAG_EVENTS.UPDATE_TAGS,
      (id: string, tags: string[]) =>
        extendedContactService.updateTags(id, tags),
      {
        context: `${contactCrudConfig.entityName} Tag Handler`,
        operation: `Update ${contactCrudConfig.entityName} Tags`,
        requiredParams: ['id', 'tags'],
        middleware: contactCrudConfig.middleware,
      }
    );
    registeredEvents.push(updateTagsEvent);
  }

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
  const contactSpecificEvents = HandlerFactory.createContactSpecificHandlers(
    ipcMain,
    extendedContactService,
    'contact'
  );
  registeredEvents.push(...contactSpecificEvents);

  return registeredEvents;
}
