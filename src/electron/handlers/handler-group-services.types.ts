// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service slice for registerHandlerGroups registrars.
 *
 * Replaces the deprecated `Services` aggregate with the fields these
 * group helpers actually read (plus the privacy / export / merge-field
 * slices they forward). The wide bag remains structurally assignable.
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { GraphChangePort } from '../../services/kg/graphChange';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { PluginRegistry } from '../../plugins/core/PluginRegistry';
import type { PostHogService } from '../../services/kg/integrations/PostHogService';
import type { DuplicatesFacade } from '../../services/kg/workflows/duplicates';
import type { ConsentService } from '../../services/kg/privacy/ConsentService';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import type { SecureConfigService } from '../../services/kg/SecureConfigService';
import type { AgentHostGrantService } from '../../services/kg/privacy/AgentHostGrantService';

export interface HandlerGroupServices {
  db: IDatabaseAccess | null;
  repositoryManager?: RepositoryManager | null;
  kgEntityService: any;
  kgSearchService: any;
  kgRelationshipService: any;
  suggestionRepository: AISuggestionRepository | null;
  pluginRegistry: PluginRegistry | null;
  postHogAnalyticsService: PostHogService | null;
  duplicatesFacade: DuplicatesFacade | null;
  /** Host privacy services — required by registerPrivacyHandlers. */
  consentService: ConsentService | null;
  auditLogService: AuditLogService | null;
  secureConfigService: SecureConfigService | null;
  /** Story 71.3: the per-host grant writer, forwarded to the privacy handlers. */
  agentHostGrantService?: AgentHostGrantService | null;
  /** AD-28: the composition root's graph-change port (absent in test bags). */
  graphChangePort?: GraphChangePort | null;
}
