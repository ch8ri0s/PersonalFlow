// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Server Types
 *
 * Shared types for the PersonalFLOW MCP server plugin architecture.
 * Story 32.1
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AuditLogSink } from './auditSink';
import type { AgentSurfaceServices } from './catalog/types';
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
import type { InsightsService } from '../services/kg/intelligence/InsightsService';
import type { CrmSummaryService } from '../services/kg/intelligence/CrmSummaryService';
import type { TagNormalizationService } from '../services/kg/workflows/TagNormalizationService';
import type { ConsentService } from '../services/kg/privacy/ConsentService';
import type { AgentReadService } from '../services/kg/agentSurface/AgentReadService';
import type { ProposalDuplicateMatcher } from '../services/kg/agentSurface/ProposalDuplicateMatcher';
import type { SuggestionBlocklistService } from '../services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import type { RelationProposalService } from '../services/kg/agentSurface/RelationProposalService';

/**
 * The two interim repository reaches agent tools still have (Story 70.2):
 * `record-interaction` → `repositoryManager` (exit 78.1) and
 * `propose-contact` → `aiSuggestionRepository` (exit 77.6). Named here, where
 * the repository types are already imported (exit 70.8), so the tool-facing
 * types never name `ServiceContainer` or `db`.
 */
export interface InterimRepositoryReach {
  repositoryManager: RepositoryManager;
  aiSuggestionRepository: AISuggestionRepository;
}

/**
 * Container holding all initialized services available to plugins.
 * Plugins declare which services they need via `requiredServices`.
 */
export interface ServiceContainer {
  /** Every agent tool read, scoped per call (Story 72.5). */
  agentReadService: AgentReadService;
  /** `propose-contact`'s scoped near-duplicate scorer (Story 77.2). */
  proposalDuplicateMatcher: ProposalDuplicateMatcher;
  /** The proposal tools' dismissed-email blocklist read (Story 77.3). */
  suggestionBlocklist: SuggestionBlocklistService;
  /** `link-contacts`' relation proposals (Story 95.7). */
  relationProposalService: RelationProposalService;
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
  /** `crm-summary` metrics (Story 70.2). */
  crmSummaryService: CrmSummaryService;
  /** `update-contact` tag sync (Story 70.2). */
  tagNormalizationService: TagNormalizationService;
  /** Review queue the propose-contact tool writes into (AD-10). */
  aiSuggestionRepository: AISuggestionRepository;
  /**
   * Deterministic gap engine (Epic 49) behind the `gap-analysis` tool (Story
   * 32.8). Optional: when it fails to build, the server still boots and the
   * tool answers with an error. Never in a plugin's `requiredServices`, which
   * would hide that plugin's other tools too.
   */
  insightsService?: InsightsService;
  /**
   * Story 71.3: reads the `legacy-unnamed` host's Consent for the per-call
   * host gate. Built without an audit service, so it cannot write. Absent →
   * every tool call is refused "could not confirm" (fail closed).
   */
  consentService?: ConsentService;
}

/**
 * Compile-time check: the headless container structurally satisfies the agent
 * surface (Story 69.3). A `ServiceContainer` member that drifts from
 * `AgentSurfaceServices` fails `build:mcp` here.
 */
type AssertExtends<T extends U, U> = T;
export type ServiceContainerSatisfiesAgentSurface = AssertExtends<
  ServiceContainer,
  AgentSurfaceServices
>;

/** Keys of ServiceContainer — used by plugins to declare dependencies. */
export type ServiceKey = keyof ServiceContainer;

/**
 * MCP Plugin interface.
 *
 * Since Story 69.3 a plugin owns its prompts and lifecycle only. Tools are
 * defined in the agent catalog (`src/mcp/catalog/`) and registered by
 * `registerCatalog`; their handlers still live under each plugin's `tools/`.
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

  /** Register this plugin's prompts (ungated — they only produce text). */
  register(server: McpServer): void;

  /** Health check — returns ok:true if the plugin is functional. */
  healthCheck(): Promise<{ ok: boolean; message?: string }>;

  /** Clean shutdown. */
  shutdown(): Promise<void>;
}

export type { McpServices } from '../core/composition/types';
export type { GatedTool, ToolGate } from './consent';
