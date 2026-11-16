// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationships Plugin — linking contacts and exploring the network.
 *
 * It has no prompts. Its tools (get-network, link-contacts, remove-relation)
 * are defined in the agent catalog (`src/mcp/catalog/`) and registered by
 * `registerCatalog`; their handlers live in `./tools/`. Story 32.3 + 69.3
 */

import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

export class RelationshipsPlugin extends BasePlugin {
  readonly name = 'relationships';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [];

  register(): void {
    // No prompts.
  }
}
