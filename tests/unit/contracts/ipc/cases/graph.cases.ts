// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph families: relation (window.kg.relation + kg:relation:* invoke),
 * bookmark (window.kg.bookmark) and navigation (window.kg.navigation). All
 * clients use defaultConfig (camelCase → snake_case on the way out).
 */
import {
  bookmarkDirectClient,
  kgRelationClient,
  navigationDirectClient,
  relationDirectClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, type ContractCase } from '../contract';
import { id, isoDate, text } from '../sentinels';

const D = 'src/renderer/src/hooks/domain';
const NAV = `${D}/useNavigationHistory.ts`;
const BM = `${D}/useSavedPaths.ts`;
const REL =
  'src/renderer/src/components/ContactDetail/relationships/useContactRelationships.ts';
const KNOWN =
  'src/renderer/src/components/ContactDetail/knowPersonally/useKnownPersonally.ts';

export function graphCases(): ContractCase[] {
  const rel = (channel: string, method: string, source: string) => ({
    channel: `kg:relation:${channel}`,
    site: `relationDirectClient.${method}`,
    source,
  });
  const kgRel = (method: string, source: string) => ({
    channel: `kg:relation:${method}`,
    site: `kgRelationClient.${method}`,
    source,
  });
  const nav = (method: string, line: number) => ({
    channel: `navigation:${method}`,
    site: `navigationDirectClient.${method}`,
    source: `${NAV}:${line}`,
  });
  const bm = (method: string, source: string) => ({
    channel: `bookmark:${method}`,
    site: `bookmarkDirectClient.${method}`,
    source,
  });
  return [
    viaClient(
      rel(
        'create',
        'create',
        'src/renderer/src/components/ContactIntelligence/hooks/useBulkAdd.ts:298'
      ),
      relationDirectClient.create,
      {
        from: id(),
        to: id(),
        type: 'has_email',
        properties: { is_primary: false },
      }
    ),
    viaClient(
      rel(
        'employerAsOf',
        'employerAsOf',
        'src/renderer/src/components/Employment/useEmployerAsOf.ts:44'
      ),
      relationDirectClient.employerAsOf,
      { contactId: id(), date: isoDate().slice(0, 10) }
    ),
    viaClient(
      rel(
        'getOnboardingGraph',
        'getOnboardingGraph',
        'src/renderer/src/components/onboarding/graph/useOnboardingGraph.ts:80'
      ),
      relationDirectClient.getOnboardingGraph,
      {}
    ),
    viaClient(
      rel('network', 'network', `${D}/useFocusedNetworkSeed.ts:105`),
      relationDirectClient.network,
      id(),
      2
    ),
    viaClient(
      rel(
        'getGraphEdges',
        'getGraphEdges',
        `${D}/useGraphModel.seedEdges.ts:101`
      ),
      relationDirectClient.getGraphEdges,
      { entity_ids: [id(), id()], limit: 500 }
    ),
    viaClient(
      rel(
        'traverse',
        'traverse',
        'src/renderer/src/services/domain/CompanyService.ts:252'
      ),
      relationDirectClient.traverse,
      id(),
      { depth: 1, relation_type: 'has_note', direction: 'outgoing' }
    ),
    viaClient(
      kgRel(
        'inferConnections',
        'src/renderer/src/components/RelationshipGraph/hooks/useInferredConnections.ts:161'
      ),
      kgRelationClient.inferConnections,
      { contactId: id() }
    ),
    viaClient(
      kgRel(
        'query',
        'src/renderer/src/graph-mode/overlays/nodeDetailFetchers.ts:50'
      ),
      kgRelationClient.query,
      { to_entity_id: id(), relation_type: 'works_at', limit: 50 }
    ),
    viaClient(
      kgRel(
        'getBatch',
        'src/renderer/src/services/unifiedData/ContactRelationshipsTransformer.ts:85'
      ),
      kgRelationClient.getBatch,
      {
        entity_ids: [id(), id()],
        relation_types: ['has_email', 'has_phone', 'works_at'],
      }
    ),
    // Story 95.2 — the contact profile's Relationships card.
    viaClient(
      kgRel('listForContact', `${REL}:94`),
      kgRelationClient.listForContact,
      { contactId: id() }
    ),
    viaClient(kgRel('create', `${REL}:139`), kgRelationClient.create, {
      fromEntityId: id(),
      toEntityId: id(),
      relationType: 'reports_to',
    }),
    viaClient(kgRel('end', `${REL}:156`), kgRelationClient.end, { id: id() }),
    viaClient(kgRel('delete', `${REL}:163`), kgRelationClient.delete, {
      id: id(),
    }),
    // Story 95.3 — the contact header's "I know them" switch.
    viaClient(
      kgRel('getKnownPersonally', `${KNOWN}:51`),
      kgRelationClient.getKnownPersonally,
      { contactId: id() }
    ),
    viaClient(
      kgRel('setKnownPersonally', `${KNOWN}:86`),
      kgRelationClient.setKnownPersonally,
      { contactId: id(), known: true }
    ),
    viaClient(nav('getRecent', 65), navigationDirectClient.getRecent, {
      limit: 10,
      entityType: 'Contact',
    }),
    viaClient(nav('getFrequent', 93), navigationDirectClient.getFrequent, {
      limit: 10,
      entityType: 'Company',
    }),
    viaClient(nav('trackVisit', 157), navigationDirectClient.trackVisit, {
      entityId: id(),
      entityType: 'Contact',
      entityName: text('name'),
    }),
    viaClient(nav('clearHistory', 184), navigationDirectClient.clearHistory),
    viaClient(nav('removeEntry', 203), navigationDirectClient.removeEntry, {
      entityId: id(),
    }),
    viaClient(bm('getPaths', `${BM}:98`), bookmarkDirectClient.getPaths),
    viaClient(bm('savePath', `${BM}:126`), bookmarkDirectClient.savePath, {
      path: [id(), id(), id()],
      name: text('name'),
      notes: text('notes'),
    }),
    viaClient(bm('deletePath', `${BM}:172`), bookmarkDirectClient.deletePath, {
      pathId: id(),
    }),
    viaClient(
      bm('validatePath', `${BM}:195`),
      bookmarkDirectClient.validatePath,
      {
        pathId: id(),
      }
    ),
    viaClient(bm('updatePath', `${BM}:211`), bookmarkDirectClient.updatePath, {
      pathId: id(),
      name: text('name'),
      notes: text('notes'),
    }),
    viaClient(
      bm('getPath', 'src/renderer/src/pages/BookmarkDetail.tsx:98'),
      bookmarkDirectClient.getPath,
      { pathId: id() }
    ),
    viaClient(
      rel(
        'contactsAtCompany',
        'contactsAtCompany',
        'src/renderer/src/components/Employment/useCoworkersAtCompany.ts:42'
      ),
      relationDirectClient.contactsAtCompany,
      { companyId: id(), date: isoDate().slice(0, 10) }
    ),
    viaClient(
      rel('query', 'query', 'src/renderer/src/pages/BookmarkDetail.tsx:148'),
      relationDirectClient.query,
      { from_entity_id: [id(), id()], to_entity_id: [id(), id()], limit: 10 }
    ),
    viaClient(
      kgRel(
        'promoteInferred',
        'src/renderer/src/components/RelationshipGraph/hooks/useSigmaInferredEdges.ts:101'
      ),
      kgRelationClient.promoteInferred,
      {
        fromEntityId: id(),
        toEntityId: id(),
        signalType: 'co_attendance',
        confidence: 0.72,
        evidence: text('evidence'),
      }
    ),
    viaClient(
      kgRel(
        'dismissInferred',
        'src/renderer/src/components/RelationshipGraph/hooks/useSigmaInferredEdges.ts:121'
      ),
      kgRelationClient.dismissInferred,
      { fromEntityId: id(), toEntityId: id(), signalType: 'co_attendance' }
    ),
  ];
}
