// SPDX-License-Identifier: EUPL-1.2
/**
 * Search / suggestion / relationship / strength / timeline families — all
 * defaultConfig invoke clients except `searchDirectClient` (window.kg.search).
 */
import {
  relationshipClient,
  searchClient,
  searchDirectClient,
  strengthClient,
  suggestionClient,
  timelineClient,
} from '../../../../../src/renderer/src/ipc/clients';
import type { SuggestionQueryOptions } from '../../../../../src/renderer/src/hooks/ai/useSuggestions';
import { viaClient, type ContractCase } from '../contract';
import { id, text } from '../sentinels';

const H = 'src/renderer/src/hooks/domain';
const SUG = 'src/renderer/src/hooks/ai/useSuggestions.ts';

export function searchCases(): ContractCase[] {
  const s = (method: string, source: string) => ({
    channel: `kg:search:${method}`,
    site: `searchClient.${method}`,
    source,
  });
  const sug = (method: string, line: number) => ({
    channel: `suggestion:${method}`,
    site: `suggestionClient.${method}`,
    source: `${SUG}:${line}`,
  });
  return [
    viaClient(
      {
        channel: 'relationship:getEngagementSuggestions',
        site: 'relationshipClient.getEngagementSuggestions',
        source: `${H}/useReconnectSuggestions.ts:32`,
      },
      relationshipClient.getEngagementSuggestions,
      { limit: 10 }
    ),
    viaClient(
      s('contacts', `${H}/useContactTextSearch.ts:187`),
      searchClient.contacts,
      { query: text('q'), entityTypes: ['Contact', 'Company'], limit: 20 }
    ),
    viaClient(
      s('findAllPaths', `${H}/useAllPaths.ts:201`),
      searchClient.findAllPaths,
      { from_entity_id: id(), to_entity_id: id(), max_depth: 4, max_paths: 5 }
    ),
    viaClient(
      s('findPath', `${H}/useConnectionPath.ts:138`),
      searchClient.findPath,
      { from_entity_id: id(), to_entity_id: id(), max_depth: 4 }
    ),
    viaClient(
      s(
        'fullText',
        'src/renderer/src/components/Notes/wikiLinkSuggestion.ts:32'
      ),
      searchClient.fullText,
      { query: text('q'), entityTypes: ['Contact', 'Company', 'Note'] }
    ),
    viaClient(
      s('getConnectionDegrees', `${H}/useConnectionDegrees.ts:178`),
      searchClient.getConnectionDegrees,
      { entity_id: id() }
    ),
    viaClient(
      s('getConnectionsByDegree', `${H}/useConnectionDegrees.ts:238`),
      searchClient.getConnectionsByDegree,
      { entity_id: id(), degree: 2, limit: 20, offset: 0 }
    ),
    viaClient(
      s(
        'semantic',
        'src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts:223'
      ),
      searchClient.semantic,
      { query: text('q'), entity_types: ['Contact', 'Company'], limit: 5 }
    ),
    viaClient(
      {
        channel: 'kg:search:companyDashboard',
        site: 'searchDirectClient.companyDashboard',
        source: 'src/renderer/src/services/domain/CompanyService.ts:135',
        reproduces: "argument value 'name' never reaches the IPC payload",
        knownMismatch:
          'searchDirectClient snake-cases orderBy/orderDirection to order_by/order_direction, but preload/search.ts reads params.orderBy/orderDirection, so sort is silently dropped — unreachable (CompanyService.getDashboard has no caller): dead, propose delete',
      },
      searchDirectClient.companyDashboard,
      {
        search: text('search'),
        industry: text('industry'),
        limit: 25,
        offset: 0,
        orderBy: 'name',
        orderDirection: 'desc',
      }
    ),
    viaClient(
      {
        channel: 'kg:strength:recompute',
        site: 'strengthClient.recompute',
        source: `${H}/useRelationshipStrength.ts:59`,
      },
      strengthClient.recompute,
      { contactId: id() }
    ),
    viaClient(
      {
        channel: 'kg:timeline:get',
        site: 'timelineClient.get',
        source: `${H}/useRecordTimeline.ts:67`,
      },
      timelineClient.get,
      {
        entityId: id(),
        kinds: ['interaction', 'note'],
        limit: 30,
        beforeCursor: text('cursor'),
      }
    ),
    viaClient(sug('approve', 249), suggestionClient.approve, { id: id() }),
    viaClient(sug('bulkApprove', 386), suggestionClient.bulkApprove, {
      ids: [id(), id()],
    }),
    viaClient(sug('bulkDismiss', 445), suggestionClient.bulkDismiss, {
      ids: [id(), id()],
    }),
    viaClient(sug('counts', 230), suggestionClient.counts, {}),
    viaClient(sug('defer', 340), suggestionClient.defer, { id: id() }),
    viaClient(sug('dismiss', 302), suggestionClient.dismiss, { id: id() }),
    // The site passes SuggestionQueryOptions through `as any` — mirror it.
    viaClient(sug('list', 177), suggestionClient.list, {
      status: 'pending',
      type: 'contact',
      minConfidence: 0.5,
      sourceContextPrefix: 'agent:',
      limit: 50,
      offset: 0,
      orderBy: 'confidence',
      orderDirection: 'DESC',
    } satisfies SuggestionQueryOptions as any),
    viaClient(
      {
        channel: 'suggestion:mergeIntoExisting',
        site: 'suggestionClient.mergeIntoExisting',
        source:
          'src/renderer/src/components/suggestions/duplicate/ProposalMergeDialog.tsx:250',
      },
      suggestionClient.mergeIntoExisting,
      {
        suggestionId: id(),
        targetEntityId: id(),
        fields: { name: true, email: true, company: false },
      }
    ),
    viaClient(
      s('hybrid', `${H}/useNetworkSearch.ts:178`),
      searchClient.hybrid,
      { query: text('q'), entity_types: ['Contact', 'Company'], top_k: 20 }
    ),
    viaClient(
      {
        channel: 'kg:strength:get',
        site: 'strengthClient.get',
        source: `${H}/useRelationshipStrength.ts:40`,
      },
      strengthClient.get,
      { contactId: id() }
    ),
    viaClient(
      {
        channel: 'kg:strength:list',
        site: 'strengthClient.list',
        source: `${H}/useRelationshipStrength.ts:92`,
      },
      strengthClient.list,
      { contactIds: [id(), id()] }
    ),
  ];
}
