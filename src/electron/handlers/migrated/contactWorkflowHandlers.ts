// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Workflow IPC Handlers - Main Orchestrator
 * Delegates to specialized sub-modules for better maintainability
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ContactWorkflowHandlerServices } from './contact-workflow-services.types';
import { logger } from '../../../utils/logger';

// Import sub-module registration functions
import { registerContactCRUDHandlers } from './contact/contactCRUDHandlers';
import { registerContactNotesHandlers } from './contact/contactNotesHandlers';
import { registerContactQueryHandlers } from './contact/contactQueryHandlers';
import { registerContactBatchHandlers } from './contact/contactBatchHandlers';

/**
 * Register all contact workflow handlers by delegating to sub-modules
 *
 * Sub-modules:
 * - contactCRUDHandlers: createContact, updateContact, streamlinedCreate
 * - contactNotesHandlers: getNotes, addNote, deleteNote
 * - contactQueryHandlers: getRelationships, validate, checkDuplicates, checkDuplicatesWithDecision
 * - contactBatchHandlers: batchCreate, export, import, addContactMethod
 */
export function registerContactWorkflowHandlers(
  factory: IPCHandlerFactory,
  services: ContactWorkflowHandlerServices
): void {
  logger.info('Registering contact workflow handlers...');

  // Register CRUD operations (create, update, streamlined create)
  registerContactCRUDHandlers(factory, services);

  // Register notes operations (get, add, delete)
  registerContactNotesHandlers(factory, services);

  // Register query operations (relationships, validation, duplicate checking)
  registerContactQueryHandlers(factory, services);

  // Register batch operations (batch create, import, export, add contact methods)
  registerContactBatchHandlers(factory, services);

  logger.info('✅ Contact workflow handlers registered');
}
