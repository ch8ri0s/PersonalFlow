/**
 * AgentManager.js
 * Service to initialize and manage AI agent instances
 */

import path from 'path';
import { logger } from '../../utils/logger';
import ContactImportAgent from './ContactImportAgent.js';
import LinkedInEnrichmentAgent from './LinkedInEnrichmentAgent.js';
import OrganizationAgent from './OrganizationAgent.js';

class AgentManager {
  /**
   * Create a new AgentManager instance
   * @param {Object} services - Object containing required services
   */
  constructor(services) {
    this.services = services;
    this.agents = {};
    this.initialized = false;
  }

  /**
   * Initialize all agent instances
   * @returns {Promise<boolean>} - Success status
   */
  async initialize() {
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

      // Initialize OrganizationAgent
      this.agents.organization = new OrganizationAgent(
        this.services.transformersService,
        this.services.contactService,
        this.services.organizationService
      );

      this.initialized = true;
      logger.info('AI Agents initialized successfully');
      return true;
    } catch (error) {
      logger.error('Error initializing AI Agents', { error: error.message });
      this.initialized = false;
      return false;
    }
  }

  /**
   * Get an agent instance by type
   * @param {string} agentType - Type of agent to get
   * @returns {Object|null} - Agent instance or null if not found
   */
  getAgent(agentType) {
    if (!this.initialized) {
      throw new Error('AgentManager not initialized');
    }

    return this.agents[agentType] || null;
  }

  /**
   * Check if agents are available for use
   * @returns {Promise<Object>} - Status of agent availability
   */
  async getAgentAvailability() {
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
   * @param {Object} ipcMain - Electron IPC main instance
   */
  registerIpcHandlers(ipcMain) {
    if (!ipcMain) {
      throw new Error('ipcMain is required to register handlers');
    }

    // Agent availability
    ipcMain.handle('get-agent-availability', async () => {
      try {
        const availability = await this.getAgentAvailability();
        return { success: true, data: availability };
      } catch (error) {
        return { success: false, message: error.message };
      }
    });

    // Contact Import Agent
    ipcMain.handle('import-contacts-from-file', async (event, filePath) => {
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
        return { success: false, message: error.message };
      }
    });

    // LinkedIn Enrichment Agent
    ipcMain.handle('enrich-contact', async (event, contactId, forceRefresh) => {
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
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle(
      'batch-enrich-contacts',
      async (event, contactIds, forceRefresh) => {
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
          return { success: false, message: error.message };
        }
      }
    );

    // Organization Agent
    ipcMain.handle(
      'create-organization-from-domain',
      async (event, domain, contactIds) => {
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
          let relatedContacts = [];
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
          return { success: false, message: error.message };
        }
      }
    );

    ipcMain.handle(
      'create-organizations-for-all-contacts',
      async (event, updateExisting) => {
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
          return { success: false, message: error.message };
        }
      }
    );
  }
}

export default AgentManager;
