// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph Plugin — Curated knowledge-graph query and traversal tools.
 * Tools: search-graph, query-entities, get-relations, find-path,
 *        common-connections (all read category)
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey, ToolGate } from '../../types';

import { registerSearchGraph } from './tools/searchGraph';
import { registerQueryEntities } from './tools/queryEntities';
import { registerGetRelations } from './tools/getRelations';
import { registerFindPath } from './tools/findPath';
import { registerCommonConnections } from './tools/commonConnections';

export class GraphPlugin extends BasePlugin {
  readonly name = 'graph';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'relationshipService',
    'searchService',
  ];

  register(server: McpServer, gate: ToolGate): void {
    if (!gate.allows('read')) return;

    registerSearchGraph(server, this.services);
    registerQueryEntities(server, this.services);
    registerGetRelations(server, this.services);
    registerFindPath(server, this.services);
    registerCommonConnections(server, this.services);
  }
}
