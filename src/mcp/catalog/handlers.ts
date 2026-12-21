// SPDX-License-Identifier: EUPL-1.2
/**
 * Binds each catalog entry to the handler that lives beside its tool
 * (Story 69.3).
 *
 * The map is keyed by {@link AgentToolName}, so a catalog entry without a
 * handler, or a handler for a name that is not catalogued, fails to compile;
 * the drift test in `tests/unit/mcp/catalog/registerCatalog.test.ts` checks
 * the same at runtime.
 */

import type { AgentCatalogEntryFor, AgentToolName } from './entries';
import type { AgentToolHandlerFactory } from './handlerTypes';

import { createFindContactsHandler } from '../plugins/contacts/tools/findContacts';
import { createGetContactHandler } from '../plugins/contacts/tools/getContact';
import { createAddContactHandler } from '../plugins/contacts/tools/addContact';
import { createUpdateContactHandler } from '../plugins/contacts/tools/updateContact';
import { createAddNoteHandler } from '../plugins/contacts/tools/addNote';
import { createRecordInteractionHandler } from '../plugins/contacts/tools/recordInteraction';
import { createProposeContactHandler } from '../plugins/contacts/tools/proposeContact';
import { createProposeBatchHandler } from '../plugins/contacts/tools/proposeBatch';
import { createSearchGraphHandler } from '../plugins/graph/tools/searchGraph';
import { createQueryEntitiesHandler } from '../plugins/graph/tools/queryEntities';
import { createGetRelationsHandler } from '../plugins/graph/tools/getRelations';
import { createFindPathHandler } from '../plugins/graph/tools/findPath';
import { createCommonConnectionsHandler } from '../plugins/graph/tools/commonConnections';
import { createFindDuplicatesHandler } from '../plugins/maintenance/tools/findDuplicates';
import { createCrmSummaryHandler } from '../plugins/maintenance/tools/crmSummary';
import { createGapAnalysisHandler } from '../plugins/maintenance/tools/gapAnalysis';
import { createGetNetworkHandler } from '../plugins/relationships/tools/getNetwork';
import { createLinkContactsHandler } from '../plugins/relationships/tools/linkContacts';
import { createRemoveRelationHandler } from '../plugins/relationships/tools/removeRelation';

export type AgentToolHandlerMap = {
  readonly [TName in AgentToolName]: AgentToolHandlerFactory<
    AgentCatalogEntryFor<TName>
  >;
};

export const AGENT_TOOL_HANDLERS: AgentToolHandlerMap = {
  'find-contacts': createFindContactsHandler,
  'get-contact': createGetContactHandler,
  'add-contact': createAddContactHandler,
  'update-contact': createUpdateContactHandler,
  'add-note': createAddNoteHandler,
  'record-interaction': createRecordInteractionHandler,
  // Default pipeline loader; tests inject a stub through the factory itself.
  'propose-contact': (services) => createProposeContactHandler(services),
  // Story 77.3: runs each item through propose-contact's per-item path.
  'propose-batch': (services) => createProposeBatchHandler(services),
  'search-graph': createSearchGraphHandler,
  'query-entities': createQueryEntitiesHandler,
  'get-relations': createGetRelationsHandler,
  'find-path': createFindPathHandler,
  'common-connections': createCommonConnectionsHandler,
  'find-duplicates': createFindDuplicatesHandler,
  'crm-summary': createCrmSummaryHandler,
  'gap-analysis': createGapAnalysisHandler,
  'get-network': createGetNetworkHandler,
  'link-contacts': createLinkContactsHandler,
  'remove-relation': createRemoveRelationHandler,
};
