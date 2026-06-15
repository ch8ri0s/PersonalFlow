// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Server Types
 *
 * Shared types for the PersonalFLOW MCP server plugin architecture.
 * Story 32.1
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { EntityService } from '../services/kg/EntityService.types';
import type { RelationshipService } from '../services/kg/RelationshipService.types';
import type { SearchService } from '../services/kg/SearchService.types';
import type { SettingsService } from '../services/kg/SettingsService';
import type { NoteFileService } from '../services/kg/NoteFileService';
import type { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import type { EntityMergeService } from '../services/kg/workflows/EntityMergeService';
import type { ContactWorkflowService } from '../services/kg/workflows/ContactWorkflowService';
import type { TransactionManager } from '../services/kg/TransactionManager';
import type { MainDatabaseService } from '../main/db/MainDatabaseService';
import type { RepositoryManager } from '../repositories/RepositoryManager';
import type { HeadlessSynthesisProvider } from './ai/headlessSynthesis';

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
   * Optional headless LLM synthesis provider (Ollama) — Story 32.7.
   * Present only when headlessInit could construct one; absent → the
   * intelligence plugin (`think`) is skipped by the plugin loader (FR60c).
   */
  synthesisProvider?: HeadlessSynthesisProvider;
}

/** Keys of ServiceContainer — used by plugins to declare dependencies. */
export type ServiceKey = keyof ServiceContainer;

/**
 * MCP Plugin interface.
 * Each plugin groups related tools and prompts with declared service dependencies.
 */
export interface MCPPlugin {
  /** Unique plugin name (e.g., "contacts", "relationships", "maintenance"). */
  readonly name: string;

  /** Semver version string. */
  readonly version: string;

  /** Service keys this plugin requires. If any are missing, the plugin is skipped. */
  readonly requiredServices: readonly ServiceKey[];

  /** Initialize the plugin with available services. */
  initialize(services: ServiceContainer): Promise<void>;

  /** Register tools and prompts on the MCP server. */
  register(server: McpServer): void;

  /** Health check — returns ok:true if the plugin is functional. */
  healthCheck(): Promise<{ ok: boolean; message?: string }>;

  /** Clean shutdown. */
  shutdown(): Promise<void>;
}

export type { McpServices } from '../core/composition/types';
