// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Server Types
 *
 * Shared types for the PersonalFLOW MCP server plugin architecture.
 * Story 32.1
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AuditLogSink } from './audit';
import type { EntityService } from '../services/kg/EntityService.types';
import type { RelationshipService } from '../services/kg/RelationshipService.types';
import type { SearchService } from '../services/kg/SearchService.types';
import type { SettingsService } from '../services/kg/SettingsService';
import type { NoteFileService } from '../services/kg/NoteFileService';
import type { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import type { EntityMergeService } from '../services/kg/workflows/EntityMergeService';
import type { ContactWorkflowService } from '../services/kg/workflows/ContactWorkflowService';
import type { ContactRelationService } from '../services/kg/workflows/ContactRelationService';
import type { TransactionManager } from '../services/kg/TransactionManager';
import type { MainDatabaseService } from '../main/db/MainDatabaseService';
import type { RepositoryManager } from '../repositories/RepositoryManager';
import type { AISuggestionRepository } from '../repositories/AISuggestionRepository';
import type { ContactInteractionRepository } from '../repositories/ContactInteractionRepository';
import type { InsightsService } from '../services/kg/intelligence/InsightsService';

/**
 * Container holding all initialized services available to plugins.
 * Plugins declare which services they need via `requiredServices`.
 */
export interface ServiceContainer {
  db: MainDatabaseService;
  repositoryManager: RepositoryManager;
  transactionManager: TransactionManager;
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  settingsService: SettingsService;
  noteFileService: NoteFileService;
  duplicateDetectionService: DuplicateDetectionService;
  entityMergeService: EntityMergeService;
  contactWorkflowService: ContactWorkflowService;
  /**
   * Company / works_at writers used by `update-contact`. The live CRM stores
   * employer on the relation, not `entity.properties.company`.
   */
  contactRelationService: ContactRelationService;
  /**
   * Records every MCP tool invocation (#744). A non-writing sink when the
   * process is read-only under another writer (AD-2).
   */
  auditLogService: AuditLogSink;
  /** Review queue the propose-contact tool writes into (AD-10). */
  aiSuggestionRepository: AISuggestionRepository;
  /**
   * Deterministic gap engine (Epic 49) behind the `gap-analysis` tool (Story
   * 32.8). Optional: when it fails to build, the server still boots and the
   * tool answers with an error. Never in a plugin's `requiredServices`, which
   * would hide that plugin's other tools too.
   */
  insightsService?: InsightsService;
}

/** Keys of ServiceContainer — used by plugins to declare dependencies. */
export type ServiceKey = keyof ServiceContainer;

/**
 * Direct data access a handful of tools still need (D1, Story 69.3).
 * Transitional: removed in 70.2, when those tools move onto services.
 * `tests/unit/mcp/catalog/catalogBoundary.test.ts` limits its consumers
 * to `crmSummary.ts`, `updateContact.ts`, `recordInteraction.ts` and
 * `proposeContact.ts`.
 */
export interface LegacyDataAccess {
  db: MainDatabaseService;
  contactInteractionRepository: ContactInteractionRepository;
  aiSuggestionRepository: AISuggestionRepository;
}

/**
 * What an agent tool handler may use — services only. No `db`, no
 * repositories, no `transactionManager`, and no merge or settings service:
 * consent is the call-time wrapper's job, and nothing on the agent surface
 * merges or deletes (AD-23). The one exception is {@link LegacyDataAccess}.
 */
export interface AgentSurfaceServices {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  noteFileService: NoteFileService;
  duplicateDetectionService: DuplicateDetectionService;
  contactWorkflowService: ContactWorkflowService;
  contactRelationService: ContactRelationService;
  /** Optional, as on {@link ServiceContainer}: `gap-analysis` reports it. */
  insightsService?: InsightsService;
  /** Transitional (D1); removed in 70.2. */
  legacyDataAccess: LegacyDataAccess;
}

/**
 * Project the headless container onto the agent surface. This is the
 * stdio server's transitional adapter, not the 70.x builder over Electron
 * main's services; it retires with the headless path (70.8).
 */
export function agentSurfaceFromHeadless(
  container: ServiceContainer
): AgentSurfaceServices {
  const { repositoryManager } = container;
  return {
    entityService: container.entityService,
    relationshipService: container.relationshipService,
    searchService: container.searchService,
    noteFileService: container.noteFileService,
    duplicateDetectionService: container.duplicateDetectionService,
    contactWorkflowService: container.contactWorkflowService,
    contactRelationService: container.contactRelationService,
    insightsService: container.insightsService,
    legacyDataAccess: {
      db: container.db,
      // Lazy, like the repository manager itself: built on first use.
      get contactInteractionRepository() {
        return repositoryManager.getContactInteractionRepository();
      },
      aiSuggestionRepository: container.aiSuggestionRepository,
    },
  };
}

/**
 * MCP Plugin interface. Since Story 69.3 a plugin registers prompts only;
 * tools come from the agent catalog (`src/mcp/registerCatalog.ts`).
 */
export interface MCPPlugin {
  /** Unique plugin name (e.g., "contacts", "maintenance"). */
  readonly name: string;

  /** Semver version string. */
  readonly version: string;

  /** Register the plugin's prompts. Prompts are ungated: they only produce text. */
  register(server: McpServer): void;
}

export type { McpServices } from '../core/composition/types';
export type { ToolCategory, ToolGate } from './consent';
