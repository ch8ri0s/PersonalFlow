/**
 * AgentManager.ts
 * Service to initialize and manage AI agent instances
 */

import { logger } from '../../utils/logger';
import { IpcMain } from 'electron';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import ContactImportAgent from './ContactImportAgent';
import LinkedInEnrichmentAgent from './LinkedInEnrichmentAgent';

interface Services {
  db?: any; // DatabaseService
  transformersService?: any;
  contactService?: any;
  linkedInScraperService?: any;
}

interface AgentCapabilities {
  contactImport: boolean;
  linkedInEnrichment: boolean;
  organization: boolean;
}

interface AgentAvailability {
  agentsInitialized: boolean;
  transformersAvailable: boolean;
  availableAgents: string[];
  capabilities: AgentCapabilities;
}


class AgentManager {
  private services: Services;
  private agents: Record<string, any> = {};
  private initialized: boolean = false;

  /**
   * Create a new AgentManager instance
   * @param services - Object containing required services
   */
  constructor(services: Services) {
    this.services = services;
  }

  /**
   * Initialize all agent instances
   * @returns Success status
   */
  async initialize(): Promise<ServiceResult<boolean>> {
    if (this.initialized) {
      return ServiceResultBuilder.success(true);
    }

    try {
      logger.info('Initializing AI Agents...');

      // Initialize ContactImportAgent with the correct DatabaseService instance
      if (!this.services.db) {
        return ServiceResultBuilder.error(
          'DatabaseService is required but not available in services'
        );
      }
      this.agents.contactImport = new ContactImportAgent(this.services.db);

      // Initialize LinkedInEnrichmentAgent
      this.agents.linkedInEnrichment = new LinkedInEnrichmentAgent(
        this.services.transformersService,
        this.services.contactService,
        this.services.linkedInScraperService || null
      );

      this.initialized = true;
      logger.info('AI Agents initialized successfully');
      return ServiceResultBuilder.success(true);
    } catch (error) {
      logger.error('Error initializing AI Agents', { error: (error as Error).message });
      this.initialized = false;
      return ServiceResultBuilder.fromError(error, 'Error initializing AI Agents');
    }
  }

  /**
   * Get an agent instance by type
   * @param agentType - Type of agent to get
   * @returns Agent instance or null if not found
   */
  getAgent(agentType: string): ServiceResult<any | null> {
    if (!this.initialized) {
      return ServiceResultBuilder.error('AgentManager not initialized');
    }

    const agent = this.agents[agentType] || null;
    return ServiceResultBuilder.success(agent);
  }

  /**
   * Check if agents are available for use
   * @returns Status of agent availability
   */
  async getAgentAvailability(): Promise<ServiceResult<AgentAvailability>> {
    try {
      const transformersAvailable = !!(
        this.services.transformersService &&
        this.services.transformersService.initialized
      );

      const availability = {
        agentsInitialized: this.initialized,
        transformersAvailable,
        availableAgents: this.initialized ? Object.keys(this.agents) : [],
        capabilities: {
          contactImport: this.initialized && !!this.agents.contactImport,
          linkedInEnrichment:
            this.initialized && !!this.agents.linkedInEnrichment,
          organization: this.initialized && !!this.agents.organization,
        },
      };

      return ServiceResultBuilder.success(availability);
    } catch (error) {
      return ServiceResultBuilder.fromError(error, 'Failed to get agent availability');
    }
  }

  /**
   * Register IPC handlers for agent operations
   * @param ipcMain - Electron IPC main instance
   */
  registerIpcHandlers(ipcMain: IpcMain): void {
    if (!ipcMain) {
      throw new Error('ipcMain is required to register handlers');
    }

    // Agent availability
    ipcMain.handle('get-agent-availability', async (): Promise<ServiceResult<AgentAvailability>> => {
      return await this.getAgentAvailability();
    });

    // Contact Import Agent
    ipcMain.handle('import-contacts-from-file', async (event, filePath: string): Promise<ServiceResult<any>> => {
      try {
        if (!this.initialized) {
          const initResult = await this.initialize();
          if (!initResult.success) {
            return initResult;
          }
        }

        const agentResult = this.getAgent('contactImport');
        if (!agentResult.success || !agentResult.data) {
          return ServiceResultBuilder.error('Contact Import Agent not available');
        }

        const result = await agentResult.data.importFile(filePath);
        return ServiceResultBuilder.success(result);
      } catch (error) {
        return ServiceResultBuilder.fromError(error, 'Failed to import contacts from file');
      }
    });

    // LinkedIn Enrichment Agent
    ipcMain.handle('enrich-contact', async (event, contactId: string, forceRefresh?: boolean): Promise<ServiceResult<any>> => {
      try {
        if (!this.initialized) {
          const initResult = await this.initialize();
          if (!initResult.success) {
            return initResult;
          }
        }

        const agentResult = this.getAgent('linkedInEnrichment');
        if (!agentResult.success || !agentResult.data) {
          return ServiceResultBuilder.error('LinkedIn Enrichment Agent not available');
        }

        const result = await agentResult.data.enrichContact(contactId, forceRefresh);
        return ServiceResultBuilder.success(result);
      } catch (error) {
        return ServiceResultBuilder.fromError(error, 'Failed to enrich contact');
      }
    });

    ipcMain.handle(
      'batch-enrich-contacts',
      async (event, contactIds: string[], forceRefresh?: boolean): Promise<ServiceResult<any>> => {
        try {
          if (!this.initialized) {
            const initResult = await this.initialize();
            if (!initResult.success) {
              return initResult;
            }
          }

          const agentResult = this.getAgent('linkedInEnrichment');
          if (!agentResult.success || !agentResult.data) {
            return ServiceResultBuilder.error('LinkedIn Enrichment Agent not available');
          }

          const result = await agentResult.data.batchEnrichContacts(
            contactIds,
            forceRefresh
          );
          return ServiceResultBuilder.success(result);
        } catch (error) {
          return ServiceResultBuilder.fromError(error, 'Failed to batch enrich contacts');
        }
      }
    );

    // Organization Agent
    ipcMain.handle(
      'create-organization-from-domain',
      async (event, domain: string, contactIds?: string[]): Promise<ServiceResult<any>> => {
        try {
          if (!this.initialized) {
            const initResult = await this.initialize();
            if (!initResult.success) {
              return initResult;
            }
          }

          const agentResult = this.getAgent('organization');
          if (!agentResult.success || !agentResult.data) {
            return ServiceResultBuilder.error('Organization Agent not available');
          }

          // Get related contacts if contactIds provided
          let relatedContacts: any[] = [];
          if (contactIds && contactIds.length > 0) {
            relatedContacts = await Promise.all(
              contactIds.map((id) =>
                this.services.contactService.getContact(id)
              )
            );
            // Filter out null results
            relatedContacts = relatedContacts.filter((contact) => !!contact);
          }

          const result = await agentResult.data.createOrganizationFromDomain(
            domain,
            relatedContacts
          );
          return ServiceResultBuilder.success(result);
        } catch (error) {
          return ServiceResultBuilder.fromError(error, 'Failed to create organization from domain');
        }
      }
    );

    ipcMain.handle(
      'create-organizations-for-all-contacts',
      async (event, updateExisting?: boolean): Promise<ServiceResult<any>> => {
        try {
          if (!this.initialized) {
            const initResult = await this.initialize();
            if (!initResult.success) {
              return initResult;
            }
          }

          const agentResult = this.getAgent('organization');
          if (!agentResult.success || !agentResult.data) {
            return ServiceResultBuilder.error('Organization Agent not available');
          }

          const result = await agentResult.data.createOrganizationsForAllContacts(
            updateExisting
          );
          return ServiceResultBuilder.success(result);
        } catch (error) {
          return ServiceResultBuilder.fromError(error, 'Failed to create organizations for all contacts');
        }
      }
    );
  }
}

export default AgentManager;