// SPDX-License-Identifier: EUPL-1.2
/**
 * buildAgentSurfaceServices (Story 70.2): ElectronServices → the agent pack.
 * Service members only, plus the two interim repository reaches. Story
 * 72.5: the read services are wrapped in one `AgentReadService`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const insightsInit = vi.hoisted(() => vi.fn());
const insightsCtor = vi.hoisted(() => vi.fn());

vi.mock('../../../../src/services/kg/intelligence/InsightsService', () => ({
  InsightsService: class {
    constructor(...args: unknown[]) {
      insightsCtor(...args);
    }
    initialize = insightsInit;
  },
}));
const readServiceCtor = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/services/kg/agentSurface/AgentReadService', () => ({
  AgentReadService: class {
    readonly deps: unknown;
    constructor(deps: unknown) {
      this.deps = deps;
      readServiceCtor(deps);
    }
  },
}));
vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { buildAgentSurfaceServices } from '../../../../src/core/composition/agentSurface/buildAgentSurfaceServices';
import type { ElectronServices } from '../../../../src/core/composition/types';

function fakeElectronServices() {
  const crmRepo = {
    getRelationshipCount: vi.fn(() => 3),
    getOrphanCount: vi.fn(() => 1),
    getMissingInfoCount: vi.fn(() => 2),
    getTopTags: vi.fn(() => []),
  };
  const tree = {
    infrastructure: {
      db: { name: 'db' },
      graphChangePort: { name: 'port' },
      repositoryManager: {
        name: 'repositoryManager',
        getCrmSummaryRepository: vi.fn(() => crmRepo),
        getAgentScopeRepository: vi.fn(() => ({})),
      },
    },
    kgCore: {
      entityService: { name: 'entity' },
      relationshipService: { name: 'relationship' },
      searchService: { name: 'search' },
    },
    workflows: {
      contactWorkflowService: { name: 'contactWorkflow' },
      contactRelationService: { name: 'contactRelation' },
      entityMergeService: { name: 'merge' },
    },
    csvImport: { duplicateDetectionService: { name: 'dupes' } },
    intelligence: { intelligenceService: { name: 'intelligence' } },
    integrations: { pluginRegistry: { name: 'plugins' } },
    privacy: { auditLogService: { name: 'audit' } },
    noteFileService: { name: 'notes' },
    suggestionRepository: { name: 'suggestions' },
    userSettings: { settingsService: { name: 'settings' } },
  };
  return { tree: tree as unknown as ElectronServices, raw: tree, crmRepo };
}

describe('buildAgentSurfaceServices', () => {
  beforeEach(() => {
    insightsInit.mockReset().mockResolvedValue(undefined);
    insightsCtor.mockReset();
    readServiceCtor.mockReset();
  });

  it('holds exactly the pack members, picked from the right groups', async () => {
    const { tree, raw } = fakeElectronServices();
    const pack = await buildAgentSurfaceServices(tree);

    expect(Object.keys(pack).sort((a, b) => a.localeCompare(b))).toEqual(
      [
        'agentReadService',
        'aiSuggestionRepository',
        'auditLogService',
        'contactRelationService',
        'contactWorkflowService',
        'proposalDuplicateMatcher',
        'relationProposalService',
        'relationshipService',
        'repositoryManager',
        'suggestionBlocklist',
        'tagNormalizationService',
      ].sort((a, b) => a.localeCompare(b))
    );
    expect(pack.auditLogService).toBe(raw.privacy.auditLogService);
    expect(pack.aiSuggestionRepository).toBe(raw.suggestionRepository);
    expect(pack.repositoryManager).toBe(raw.infrastructure.repositoryManager);
    expect(Object.values(pack)).not.toContain(raw.infrastructure.db);
    expect(Object.values(pack)).not.toContain(raw.kgCore.entityService);
    expect(Object.values(pack)).not.toContain(raw.kgCore.searchService);
    expect(Object.values(pack)).not.toContain(
      raw.intelligence.intelligenceService
    );
  });

  it('Story 77.2: builds the scoped near-duplicate matcher for propose-contact', async () => {
    const { tree } = fakeElectronServices();
    const pack = await buildAgentSurfaceServices(tree);
    expect(typeof pack.proposalDuplicateMatcher.findPossibleDuplicate).toBe(
      'function'
    );
  });

  it('Story 77.3: builds the dismissed-email blocklist read for the proposal tools', async () => {
    const { tree } = fakeElectronServices();
    const pack = await buildAgentSurfaceServices(tree);
    expect(typeof pack.suggestionBlocklist.findBlockedEmails).toBe('function');
  });

  it("Story 95.7: builds link-contacts' relation proposals over the suggestion repository", async () => {
    const { tree, raw } = fakeElectronServices();
    const suggestions = raw.suggestionRepository as Record<string, unknown>;
    suggestions.findNewRelationsBetween = vi.fn().mockResolvedValue([
      {
        id: 'sug-1',
        status: 'pending',
        payload: { from_id: 'a', to_id: 'b', relation_type: 'knows' },
      },
    ]);
    const pack = await buildAgentSurfaceServices(tree);
    expect(
      await pack.relationProposalService.findQueuedProposal({
        from_id: 'b',
        to_id: 'a',
        relation_type: 'knows',
      })
    ).toEqual({ status: 'already_pending', suggestion_id: 'sug-1' });
    expect(suggestions.findNewRelationsBetween).toHaveBeenCalledWith(
      ['b', 'a'],
      ['pending', 'deferred', 'dismissed']
    );
  });

  it('wraps the read services in one AgentReadService', async () => {
    const { tree, raw } = fakeElectronServices();
    await buildAgentSurfaceServices(tree);
    expect(readServiceCtor).toHaveBeenCalledTimes(1);
    const deps = readServiceCtor.mock.calls[0][0];
    expect(deps).toMatchObject({
      db: raw.infrastructure.db,
      entityService: raw.kgCore.entityService,
      relationshipService: raw.kgCore.relationshipService,
      searchService: raw.kgCore.searchService,
      duplicateDetectionService: raw.csvImport.duplicateDetectionService,
      noteFileService: raw.noteFileService,
    });
  });

  it('serves crm-summary counts through the CRM summary repository', async () => {
    const { tree } = fakeElectronServices();
    await buildAgentSurfaceServices(tree);
    const deps = readServiceCtor.mock.calls.at(-1)![0];
    expect(await deps.crmSummaryService.getCrmSummaryCounts()).toEqual({
      success: true,
      data: {
        total_relationships: 3,
        orphan_contacts: 1,
        contacts_missing_info: 2,
        top_tags: [],
      },
    });
  });

  it('builds its own InsightsService from db, KG core and the graph-change port', async () => {
    const { tree, raw } = fakeElectronServices();
    await buildAgentSurfaceServices(tree);
    expect(insightsCtor).toHaveBeenCalledWith(
      raw.infrastructure.db,
      raw.kgCore.entityService,
      raw.kgCore.searchService,
      raw.kgCore.relationshipService,
      raw.infrastructure.graphChangePort
    );
    expect(insightsInit).toHaveBeenCalled();
    expect(readServiceCtor.mock.calls.at(-1)![0].insightsService).toBeDefined();
  });

  it('leaves insightsService undefined when it fails to initialize', async () => {
    insightsInit.mockRejectedValue(new Error('no gap tables'));
    const { tree } = fakeElectronServices();
    await buildAgentSurfaceServices(tree);
    expect(
      readServiceCtor.mock.calls.at(-1)![0].insightsService
    ).toBeUndefined();
  });
});
