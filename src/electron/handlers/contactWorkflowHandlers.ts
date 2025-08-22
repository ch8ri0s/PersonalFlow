import { ipcMain } from 'electron';
import { serviceManager } from '../serviceManager';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

export function registerContactWorkflowHandlers() {
  logger.info('Registering contact workflow handlers');

  const registeredEvents: string[] = [];

  // Create contact workflow
  const createWorkflowEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:workflow:create',
    (workflowData) => {
      logger.debug('Handler: contact:workflow:create', { workflowData });
      const orchestrator = serviceManager.getContactWorkflowOrchestrator();
      return orchestrator.executeCreateWorkflow(workflowData);
    },
    {
      context: 'Contact Workflow Handler',
      operation: 'Create Contact Workflow'
    }
  );
  registeredEvents.push(createWorkflowEvent);

  // Update contact workflow  
  const updateWorkflowEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:workflow:update',
    (contactId, informationData) => {
      logger.debug('Handler: contact:workflow:update', { contactId, informationData });
      const orchestrator = serviceManager.getContactWorkflowOrchestrator();
      return orchestrator.executeUpdateWorkflow(contactId, informationData);
    },
    {
      context: 'Contact Workflow Handler',
      operation: 'Update Contact Workflow'
    }
  );
  registeredEvents.push(updateWorkflowEvent);

  // Note: contact:checkDuplicates is handled by contactDeduplicationHandlers.ts

  // Search companies
  const searchCompaniesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:search',
    ({ query, limit = 10 }) => {
      logger.debug('Handler: company:search', { query, limit });
      const orchestrator = serviceManager.getContactWorkflowOrchestrator();
      return orchestrator.searchCompanies(query, limit);
    },
    {
      context: 'Contact Workflow Handler',
      operation: 'Search Companies',
      requiredParams: ['query']
    }
  );
  registeredEvents.push(searchCompaniesEvent);

  logger.info('Contact workflow handlers registered successfully', { 
    registeredEvents: registeredEvents.length 
  });
  return registeredEvents;
}