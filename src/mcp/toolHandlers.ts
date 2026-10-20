// SPDX-License-Identifier: EUPL-1.2
/**
 * Handler binding — maps every agent-catalog name to the handler that runs it.
 *
 * Kept apart from `src/mcp/catalog/` on purpose: handlers reach services, the
 * catalog must not (the 70.5 proxy bundles the catalog alone). `satisfies`
 * makes a catalog name without a handler, or a handler without a catalog name,
 * a type error; `tests/unit/mcp/catalog/catalog.test.ts` repeats the check at
 * runtime and names the orphan.
 */

import type { CatalogEntryFor, CatalogName, EntryArgs } from './catalog';
import type { ToolResult } from './toolTypes';
import type { AgentSurfaceServices } from './types';

import { findContactsHandler } from './plugins/contacts/tools/findContacts';
import { getContactHandler } from './plugins/contacts/tools/getContact';
import { addContactHandler } from './plugins/contacts/tools/addContact';
import { updateContactHandler } from './plugins/contacts/tools/updateContact';
import { addNoteHandler } from './plugins/contacts/tools/addNote';
import { recordInteractionHandler } from './plugins/contacts/tools/recordInteraction';
import { proposeContactHandler } from './plugins/contacts/tools/proposeContact';
import { getNetworkHandler } from './plugins/relationships/tools/getNetwork';
import { linkContactsHandler } from './plugins/relationships/tools/linkContacts';
import { removeRelationHandler } from './plugins/relationships/tools/removeRelation';
import { findDuplicatesHandler } from './plugins/maintenance/tools/findDuplicates';
import { crmSummaryHandler } from './plugins/maintenance/tools/crmSummary';
import { gapAnalysisHandler } from './plugins/maintenance/tools/gapAnalysis';
import { searchGraphHandler } from './plugins/graph/tools/searchGraph';
import { queryEntitiesHandler } from './plugins/graph/tools/queryEntities';
import { getRelationsHandler } from './plugins/graph/tools/getRelations';
import { findPathHandler } from './plugins/graph/tools/findPath';
import { commonConnectionsHandler } from './plugins/graph/tools/commonConnections';

/** The handler for catalog entry `N`, typed by that entry's input schema. */
export type CatalogHandler<N extends CatalogName> = (
  services: AgentSurfaceServices,
  args: EntryArgs<CatalogEntryFor<N>>
) => Promise<ToolResult>;

export const TOOL_HANDLERS = {
  'find-contacts': findContactsHandler,
  'get-contact': getContactHandler,
  'add-contact': addContactHandler,
  'update-contact': updateContactHandler,
  'add-note': addNoteHandler,
  'record-interaction': recordInteractionHandler,
  'propose-contact': proposeContactHandler,
  'get-network': getNetworkHandler,
  'link-contacts': linkContactsHandler,
  'remove-relation': removeRelationHandler,
  'find-duplicates': findDuplicatesHandler,
  'crm-summary': crmSummaryHandler,
  'gap-analysis': gapAnalysisHandler,
  'search-graph': searchGraphHandler,
  'query-entities': queryEntitiesHandler,
  'get-relations': getRelationsHandler,
  'find-path': findPathHandler,
  'common-connections': commonConnectionsHandler,
} satisfies { [N in CatalogName]: CatalogHandler<N> };

/** Untyped view for dispatch by a runtime name. */
export type AnyToolHandler = (
  services: AgentSurfaceServices,
  args: unknown
) => Promise<ToolResult>;

export function toolHandler(name: CatalogName): AnyToolHandler {
  // eslint-disable-next-line security/detect-object-injection -- CatalogName is a closed union
  return TOOL_HANDLERS[name] as AnyToolHandler;
}
