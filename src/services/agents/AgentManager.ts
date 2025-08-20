/**
 * AgentManager.ts
 * Service to initialize and manage AI agent instances
 */

import { logger } from '../../utils/logger';
import { IpcMain } from 'electron';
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

interface ServiceResult {
  success: boolean;
  data?: any;
  message?: string;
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
  async initialize(): Promise<boolean> {
    if (this.initialized) return true;

    try {
      logger.info('Initializing AI Agents...');

      // Initialize ContactImportAgent with the correct DatabaseService instance
      if (!this.services.db) {
        throw new Error(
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
      return true;
    } catch (error) {
      logger.error('Error initializing AI Agents', { error: (error as Error).message });
      this.initialized = false;
      return false;
    }
  }

  /**
   * Get an agent instance by type
   * @param agentType - Type of agent to get
   * @returns Agent instance or null if not found
   */
  getAgent(agentType: string): any | null {
    if (!this.initialized) {
      throw new Error('AgentManager not initialized');
    }

    return this.agents[agentType] || null;
  }

  /**
   * Check if agents are available for use
   * @returns Status of agent availability
   */
  async getAgentAvailability(): Promise<AgentAvailability> {
    const transformersAvailable = !!(
      this.services.transformersService &&
      this.services.transformersService.initialized
    );

    return {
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
    ipcMain.handle('get-agent-availability', async (): Promise<ServiceResult> => {
      try {
        const availability = await this.getAgentAvailability();
        return { success: true, data: availability };
      } catch (error) {
        return { success: false, message: (error as Error).message };
      }
    });

    // Contact Import Agent
    ipcMain.handle('import-contacts-from-file', async (event, filePath: string): Promise<ServiceResult> => {
      try {
        if (!this.initialized) {
          await this.initialize();
        }

        const agent = this.getAgent('contactImport');
        if (!agent) {
          return {
            success: false,
            message: 'Contact Import Agent not available',
          };
        }

        const result = await agent.importFile(filePath);
        return { success: true, data: result };
      } catch (error) {
        return { success: false, message: (error as Error).message };
      }
    });

    // LinkedIn Enrichment Agent
    ipcMain.handle('enrich-contact', async (event, contactId: string, forceRefresh?: boolean): Promise<ServiceResult> => {
      try {
        if (!this.initialized) {
          await this.initialize();
        }

        const agent = this.getAgent('linkedInEnrichment');
        if (!agent) {
          return {
            success: false,
            message: 'LinkedIn Enrichment Agent not available',
          };
        }

        const result = await agent.enrichContact(contactId, forceRefresh);
        return { success: true, data: result };
      } catch (error) {
        return { success: false, message: (error as Error).message };
      }
    });

    ipcMain.handle(
      'batch-enrich-contacts',
      async (event, contactIds: string[], forceRefresh?: boolean): Promise<ServiceResult> => {
        try {
          if (!this.initialized) {
            await this.initialize();
          }

          const agent = this.getAgent('linkedInEnrichment');
          if (!agent) {
            return {
              success: false,
              message: 'LinkedIn Enrichment Agent not available',
            };
          }

          const result = await agent.batchEnrichContacts(
            contactIds,
            forceRefresh
          );
          return { success: true, data: result };
        } catch (error) {
          return { success: false, message: (error as Error).message };
        }
      }
    );

    // Organization Agent
    ipcMain.handle(
      'create-organization-from-domain',
      async (event, domain: string, contactIds?: string[]): Promise<ServiceResult> => {
        try {
          if (!this.initialized) {
            await this.initialize();
          }

          const agent = this.getAgent('organization');
          if (!agent) {
            return {
              success: false,
              message: 'Organization Agent not available',
            };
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

          const result = await agent.createOrganizationFromDomain(
            domain,
            relatedContacts
          );
          return { success: true, data: result };
        } catch (error) {
          return { success: false, message: (error as Error).message };
        }
      }
    );

    ipcMain.handle(
      'create-organizations-for-all-contacts',
      async (event, updateExisting?: boolean): Promise<ServiceResult> => {
        try {
          if (!this.initialized) {
            await this.initialize();
          }

          const agent = this.getAgent('organization');
          if (!agent) {
            return {
              success: false,
              message: 'Organization Agent not available',
            };
          }

          const result = await agent.createOrganizationsForAllContacts(
            updateExisting
          );
          return { success: true, data: result };
        } catch (error) {
          return { success: false, message: (error as Error).message };
        }
      }
    );
  }
}

export default AgentManager;