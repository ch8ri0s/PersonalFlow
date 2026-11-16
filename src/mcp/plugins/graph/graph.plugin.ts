// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph Plugin — knowledge-graph query and traversal.
 *
 * It has no prompts. Its tools (search-graph, query-entities, get-relations,
 * find-path, common-connections) are defined in the agent catalog
 * (`src/mcp/catalog/`) and registered by `registerCatalog`; their handlers
 * live in `./tools/`. Story 69.3
 */

import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

export class GraphPlugin extends BasePlugin {
  readonly name = 'graph';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [];

  register(): void {
    // No prompts.
  }
}
