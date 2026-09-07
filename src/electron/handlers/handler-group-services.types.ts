// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service slice for registerHandlerGroups registrars.
 *
 * Replaces the deprecated `Services` aggregate with the fields these
 * group helpers actually read (plus the privacy / export / merge-field
 * slices they forward). The wide bag remains structurally assignable.
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { PluginRegistry } from '../../plugins/core/PluginRegistry';
import type { PostHogService } from '../../services/kg/integrations/PostHogService';
import type { DuplicatesFacade } from '../../services/kg/workflows/duplicates';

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
}
