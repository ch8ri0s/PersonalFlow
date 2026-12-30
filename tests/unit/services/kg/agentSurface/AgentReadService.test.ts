// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — AgentReadService over real SQLite and the real KG facades:
 * every method keeps hidden entities (non-current, system type, Sensitive,
 * attached to a Sensitive entity) and the relations touching them out, and
 * applies the D2 company rule.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mapEntityToContact } from '../../../../../src/mcp/utils';

vi.unmock('better-sqlite3');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import type Database from 'better-sqlite3';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../../../../helpers/facade-factory';
import {
  AgentReadService,
  type AgentReadServiceDeps,
} from '../../../../../src/services/kg/agentSurface/AgentReadService';
import { CrmSummaryService } from '../../../../../src/services/kg/intelligence/CrmSummaryService';
import { CrmSummaryRepository } from '../../../../../src/repositories/CrmSummaryRepository';
import { AgentScopeRepository } from '../../../../../src/repositories/AgentScopeRepository';
import { InsightsService } from '../../../../../src/services/kg/intelligence/InsightsService';
import type { AgentReadScope } from '../../../../../src/types/kg/agentReadScope';
import type { DuplicateSuggestion } from '../../../../../src/types/duplicate';
import { createAgentScopeDb, HIDDEN_IDS } from './agentScopeFixture';

/** An assistant that receives emails and phones (Story 90.6). */
const SEES_ALL = { match_phones: true, match_emails: true };

function pair(a: string, b: string, fields: string[]): DuplicateSuggestion {
  return {
    id: `${a}-${b}`,
    contact1_id: a,
    contact2_id: b,
    confidence: 0.8,
    match_reasons: fields.map((field) => ({
      type: field === 'company' ? 'company_match' : 'name_fuzzy',
      field,
    })),
  } as unknown as DuplicateSuggestion;
}

describe('AgentReadService (Story 72.5)', () => {
  let raw: Database.Database;
  let service: AgentReadService;
  let scope: AgentReadScope;
  const runFullScan = vi.fn();
  const readNote = vi.fn();

  async function build(
    withInsights = true,
    searchOverride?: AgentReadServiceDeps['searchService']
  ) {
    const wrapper = createDatabaseWrapper(raw);
    const entityService = createEntityServiceFacade(raw, wrapper);
    const relationshipService = createRelationshipServiceFacade(raw, {
      dbWrapper: wrapper,
    });
    const searchService = createSearchServiceFacade(raw);
    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
    raw.exec(`INSERT INTO entities_fts(entities_fts) VALUES('rebuild')`);
    let insightsService: InsightsService | undefined;
    if (withInsights) {
      insightsService = new InsightsService(
        wrapper,
        entityService,
        searchService,
        relationshipService
      );
      await insightsService.initialize();
    }
    return new AgentReadService({
      db: wrapper,
      scopeRepository: new AgentScopeRepository(wrapper),
      entityService,
      relationshipService,
      searchService: searchOverride ?? searchService,
      duplicateDetectionService: { runFullScan },
      crmSummaryService: new CrmSummaryService(
        new CrmSummaryRepository(wrapper)
      ),
      noteFileService: { readNote },
      insightsService,
    });
  }

  beforeEach(async () => {
    runFullScan.mockReset();
    readNote.mockReset();
    raw = createAgentScopeDb();
    service = await build();
    scope = service.buildScope();
  });

  afterEach(() => raw.close());

  describe('isKnownPersonally (Story 95.3)', () => {
    function insertMarker(id: string, to: string, is_current: number): void {
      raw.exec(
        `INSERT OR IGNORE INTO entities (id, type, name, properties, is_current)
         VALUES ('me', 'User', 'Me', '{}', 1)`
      );
      raw
        .prepare(
          `INSERT INTO relations (id, from_entity_id, to_entity_id,
             relation_type, properties, is_current)
           VALUES (?, 'me', ?, 'knows', '{}', ?)`
        )
        .run(id, to, is_current);
    }

    it('is true for a marked visible contact', async () => {
      insertMarker('k-ada', 'ada', 1);
      expect(await service.isKnownPersonally(scope, 'ada')).toBe(true);
    });

    it('is false for an unmarked contact or an ended marker', async () => {
      insertMarker('k-bob', 'bob', 0);
      expect(await service.isKnownPersonally(scope, 'bob')).toBe(false);
      expect(await service.isKnownPersonally(scope, 'dora')).toBe(false);
    });

    it('is false for a marked contact outside the scope', async () => {
      insertMarker('k-carl', 'carl', 1);
      expect(await service.isKnownPersonally(scope, 'carl')).toBe(false);
    });

    it('never lists the User among the relations it reads', async () => {
      insertMarker('k-ada', 'ada', 1);
      const result = await service.getEntityRelations(scope, 'ada', 'both');
      const ends = (result.data ?? []).flatMap((r) => [
        r.from_entity_id,
        r.to_entity_id,
      ]);
      expect(ends).not.toContain('me');
    });
  });

  describe('findRecordedPersonFact (Story 95.7)', () => {
    it('finds an ended relation recorded the other way round', async () => {
      const found = await service.findRecordedPersonFact(scope, {
        from_id: 'bob',
        to_id: 'ada',
        type: 'knows',
      });
      expect(found?.existing).toEqual(
        expect.objectContaining({
          from_entity_id: 'ada',
          to_entity_id: 'bob',
          relation_type: 'knows',
          is_ended: true,
        })
      );
    });

    it('is null for a fact not yet recorded', async () => {
      expect(
        await service.findRecordedPersonFact(scope, {
          from_id: 'ada',
          to_id: 'bob',
          type: 'mentored_by',
        })
      ).toBeNull();
    });

    it('answers the endpoint missing (never "not recorded") when it is outside the scope or gone', async () => {
      expect(
        await service.findRecordedPersonFact(scope, {
          from_id: 'ada',
          to_id: 'carl',
          type: 'knows',
        })
      ).toEqual({ missing: 'carl' });
      expect(
        await service.findRecordedPersonFact(scope, {
          from_id: 'gone',
          to_id: 'ada',
          type: 'knows',
        })
      ).toEqual({ missing: 'gone' });
    });
  });

  describe('scope', () => {
    it('carries the hidden Company keys and the D7 legacy-text contacts', () => {
      expect([...scope.hidden_company_keys].sort()).toEqual([
        'acme',
        'societe generale',
      ]);
      // `vera` also carries "Acme" as text; `lea` has only legacy text.
      expect([...scope.legacy_hidden_company_contact_ids].sort()).toEqual([
        'lea',
        'vera',
      ]);
    });

    it('is empty when no Company is Sensitive, and reads no contact text', () => {
      raw.exec(`DELETE FROM entity_sensitivity WHERE entity_id <> 'carl'`);
      const empty = service.buildScope();
      expect(empty.hidden_company_keys).toEqual([]);
      expect(empty.legacy_hidden_company_contact_ids).toEqual([]);
    });

    it('throws when privacy settings cannot be read (fail closed)', () => {
      raw.exec('DROP TABLE entity_sensitivity');
      expect(() => service.buildScope()).toThrow(/entity_sensitivity/);
    });
  });

  it('filters ids to the agent scope', async () => {
    const all = raw
      .prepare('SELECT id FROM entities')
      .all()
      .map((r: any) => r.id as string);
    const visible = await service.filterInScope(scope, all);
    for (const id of HIDDEN_IDS) expect(visible.has(id)).toBe(false);
    expect([...visible].sort()).toEqual(
      all.filter((id) => !(HIDDEN_IDS as readonly string[]).includes(id)).sort()
    );
    expect(await service.isInScope(scope, 'ada')).toBe(true);
    expect(await service.filterInScope(scope, [])).toEqual(new Set());
  });

  it('accepts a relation only when current with both endpoints in scope', async () => {
    expect(await service.relationInScope(scope, 'r-ada-dora')).toBe(true);
    expect(await service.relationInScope(scope, 'r-ada-carl')).toBe(false);
    expect(await service.relationInScope(scope, 'r-vera-acme')).toBe(false);
    expect(await service.relationInScope(scope, 'r-ended')).toBe(false);
    expect(await service.relationInScope(scope, 'nope')).toBe(false);
  });

  it('loads entities in order and strips a hidden employer (D2, D7)', async () => {
    const loaded = await service.getEntities(scope, [
      'vera',
      'carl',
      'lea',
      'ada',
      'vera',
    ]);
    expect(loaded.map((e) => e.id)).toEqual(['vera', 'lea', 'ada']);
    expect(loaded[0].properties).toEqual({
      first_name: 'Vera',
      last_name: 'Employed',
      job_title: 'Engineer',
    });
    expect(loaded[1].properties).toEqual({
      first_name: 'Lea',
      last_name: 'Legacy',
    });
    expect(loaded[2].properties?.company).toBe('Open Co');
    expect(await service.getEntity(scope, 'audit')).toBeNull();
    expect(await service.getEntities(scope, [])).toEqual([]);
  });

  // get-contact's company falls back to company_name (user decision
  // 2026-12-12): lea's only company key names a hidden company, and it is
  // stripped before the mapping, so the fallback shows nothing.
  it('a hidden employer named only in company_name never reaches the mapped contact', async () => {
    const [vera, lea] = await service.getEntities(scope, ['vera', 'lea']);
    expect(mapEntityToContact(lea)).toMatchObject({
      company: null,
      job_title: null,
    });
    expect(mapEntityToContact(vera)).toMatchObject({
      company: null,
      job_title: 'Engineer',
    });
  });

  // A free-form title can name the hidden employer ("CTO at Acme"): it is
  // stripped with the company keys, so the job_title fallback shows nothing.
  it('a hidden employer named in title or current_position never reaches job_title', async () => {
    const [vera] = await service.getEntities(scope, ['vera']);
    const titled = {
      ...vera,
      properties: {
        ...vera.properties,
        job_title: '',
        title: 'CTO at Acme',
        current_position: 'CTO at Acme',
      },
    };
    const stripped = service['applyCompanyRule'](scope, [titled])[0];
    expect(stripped.properties).not.toHaveProperty('title');
    expect(stripped.properties).not.toHaveProperty('current_position');
    expect(mapEntityToContact(stripped).job_title).toBeNull();
  });

  it('searchContacts never returns a private contact nor matches a hidden company', async () => {
    const carl = await service.searchContacts(scope, {
      ...SEES_ALL,
      query: 'Carl',
      limit: 10,
    });
    expect(carl.map((e) => e.id)).toEqual(['walt']);
    expect(
      await service.searchContacts(scope, {
        ...SEES_ALL,
        query: 'Acme',
        limit: 10,
      })
    ).toEqual([]);
    expect(
      await service.searchContacts(scope, {
        ...SEES_ALL,
        query: 'generale',
        limit: 10,
      })
    ).toEqual([]);
    const vera = await service.searchContacts(scope, {
      ...SEES_ALL,
      query: 'Vera',
      limit: 10,
    });
    expect(vera.map((e) => e.id)).toEqual(['vera']);
    expect(vera[0].properties?.company).toBeUndefined();
  });

  it('searchContacts finds an address on an Email entity, never a private one (Story 90.6)', async () => {
    const ada = await service.searchContacts(scope, {
      ...SEES_ALL,
      query: 'ada@visible',
      limit: 10,
    });
    expect(ada.map((e) => e.id)).toEqual(['ada']);
    expect(
      await service.searchContacts(scope, {
        ...SEES_ALL,
        query: 'carl.private@secret',
        limit: 10,
      })
    ).toEqual([]);
  });

  it('searchContacts keeps the scored listing for a blank query (Story 90.6)', async () => {
    // Today's listing: in-scope contacts, minus those whose company keys
    // carry a hidden employer (the D2 blind match drops vera and lea).
    const listed = (
      await service.searchContacts(scope, {
        ...SEES_ALL,
        query: '',
        limit: 50,
      })
    ).map((e) => e.id);
    expect(listed.sort()).toEqual(['ada', 'bob', 'dora', 'eve', 'walt']);
    const whitespace = (
      await service.searchContacts(scope, {
        ...SEES_ALL,
        query: '   ',
        limit: 50,
      })
    ).map((e) => e.id);
    expect(whitespace.sort()).toEqual(listed);

    const searchContacts = vi.fn();
    const spied = await build(false, {
      hybridSearch: vi.fn(),
      findByEmail: vi.fn(),
      searchContacts,
    });
    for (const query of ['', '   ']) {
      await spied.searchContacts(scope, {
        ...SEES_ALL,
        query,
        limit: 50,
      });
    }
    expect(searchContacts).not.toHaveBeenCalled();
  });

  it('searchContacts throws when the matcher fails (Story 90.6)', async () => {
    const failing = await build(false, {
      hybridSearch: vi.fn(),
      findByEmail: vi.fn(),
      searchContacts: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'fts down' }),
    });
    await expect(
      failing.searchContacts(scope, {
        ...SEES_ALL,
        query: 'Ada',
        limit: 10,
      })
    ).rejects.toThrow('fts down');
  });

  it('searchContacts never matches a kind the assistant does not receive (Story 90.6)', async () => {
    expect(
      await service.searchContacts(scope, {
        query: 'ada@visible',
        limit: 10,
        match_phones: true,
        match_emails: false,
      })
    ).toEqual([]);
  });

  it('hybridSearch scopes the full-text retriever (no semantic service here)', async () => {
    const zanzibar = await service.hybridSearch(scope, {
      query: 'Zanzibar',
      top_k: 10,
    });
    expect(zanzibar.success).toBe(false);
    const secret = await service.hybridSearch(scope, {
      query: 'Secret',
      top_k: 10,
    });
    expect(secret.data?.map((h) => h.entity.id)).toEqual(['walt']);
    const vera = await service.hybridSearch(scope, {
      query: 'Vera',
      top_k: 10,
    });
    expect(vera.data?.map((h) => h.entity.id)).toEqual(['vera']);
    expect(vera.data?.[0].entity.properties?.company).toBeUndefined();
  });

  it('queryEntities counts in scope and returns no system type', async () => {
    const audit = await service.queryEntities(scope, { type: 'AuditLog' });
    expect(audit.data).toMatchObject({ entities: [], total: 0 });
    const contacts = await service.queryEntities(
      scope,
      { type: 'Contact' },
      { limit: 50 }
    );
    expect(contacts.data?.total).toBe(7);
    expect(contacts.data?.entities.map((e) => e.id).sort()).toEqual(
      ['ada', 'bob', 'dora', 'eve', 'lea', 'vera', 'walt'].sort()
    );
    const vera = contacts.data?.entities.find((e) => e.id === 'vera');
    expect(vera?.properties?.company).toBeUndefined();
  });

  it('getEntityRelations returns only relations with both ends in scope', async () => {
    const ada = await service.getEntityRelations(scope, 'ada');
    expect(ada.data?.map((r) => r.id).sort()).toEqual(
      ['r-ada-dora', 'r-ada-email', 'r-ada-note', 'r-ada-openco'].sort()
    );
    const out = await service.getEntityRelations(scope, 'dora', 'outgoing');
    expect(out.data?.map((r) => r.id).sort()).toEqual(
      ['r-dora-bob', 'r-dora-openco'].sort()
    );
    const incoming = await service.getEntityRelations(scope, 'bob', 'incoming');
    expect(incoming.data?.map((r) => r.id)).toEqual(['r-dora-bob']);
  });

  it('findPath routes around a private node (Story 95.6)', async () => {
    const toEve = await service.findPath(scope, {
      from_entity_id: 'ada',
      to_entity_id: 'eve',
    });
    expect(toEve.data?.found).toBe(false);
    expect(toEve.data?.paths).toEqual([]);
    const toBob = await service.findPath(scope, {
      from_entity_id: 'ada',
      to_entity_id: 'bob',
    });
    expect(toBob.data?.paths.map((p) => p.path)).toEqual([
      ['ada', 'dora', 'bob'],
    ]);
    expect(toBob.data?.ask_first_id).toBe('ada');
  });

  it('findCommonConnections keeps only shared entities in scope', async () => {
    const common = await service.findCommonConnections(scope, 'ada', 'dora');
    expect((common.data as Array<{ id: string }>).map((row) => row.id)).toEqual(
      ['openco']
    );
  });

  it('runDuplicateScan drops a company-matched pair whose company is hidden (D2)', async () => {
    runFullScan.mockResolvedValue({
      success: true,
      data: {
        suggestions: [
          pair('vera', 'bob', ['company', 'name']),
          pair('lea', 'dora', ['company']),
          pair('vera', 'dora', ['name']),
          pair('ada', 'bob', ['company']),
        ],
      },
    });
    const result = await service.runDuplicateScan(scope, {
      similarity_threshold: 0.4,
    });
    expect(runFullScan).toHaveBeenCalledWith(
      { similarity_threshold: 0.4, persist: false },
      scope
    );
    expect(result.data?.map((p) => p.id)).toEqual(['vera-dora', 'ada-bob']);
  });

  it('runDuplicateScan reports a failed scan', async () => {
    runFullScan.mockResolvedValue({ success: false, error: 'boom' });
    expect(await service.runDuplicateScan(scope, {})).toEqual({
      success: false,
      error: 'boom',
    });
  });

  it('crm-summary counts leave out hidden records', async () => {
    const counts = await service.getCrmSummaryCounts(scope);
    expect(counts.data).toEqual({
      // ada-dora, dora-bob, ada-openco, dora-openco, ada-note, ada-email
      total_relationships: 6,
      // vera's only relation is to a hidden company; lea, walt, eve have none
      orphan_contacts: 4,
      contacts_missing_info: 7,
      top_tags: [{ tag: 'vip', count: 1 }],
    });
  });

  it('gap reads cover in-scope contacts only, and say when the engine is missing', async () => {
    expect(service.hasGapEngine(scope)).toBe(true);
    const rollup = await service.gapRollup(scope);
    expect(rollup.error).toBeUndefined();
    expect(rollup.data?.counts.orphan?.total).toBe(4);
    const review = await service.gapReview(scope, { page: 1, page_size: 50 });
    const listed = review.data?.items.map((i) => i.entity_id) ?? [];
    expect(listed).not.toContain('carl');
    const vera = await service.gapAnalysis(scope, 'vera');
    expect(vera.data?.map((g) => g.gap_type)).toContain('orphan');

    const bare = await build(false);
    expect(bare.hasGapEngine(scope)).toBe(false);
    for (const result of [
      await bare.gapRollup(scope),
      await bare.gapReview(scope, { page: 1, page_size: 10 }),
      await bare.gapAnalysis(scope, 'ada'),
    ]) {
      expect(result).toEqual({
        success: false,
        error: 'Gap analysis is unavailable on this server',
      });
    }
  });

  it('gapReview with gap_type lists only the contacts with that gap, counted alone', async () => {
    const all = await service.gapReview(scope, { page: 1, page_size: 50 });
    const withOrphan = (all.data?.items ?? [])
      .filter((i) => i.gaps.some((g) => g.gap_type === 'orphan'))
      .map((i) => i.entity_id);
    expect(withOrphan.length).toBeGreaterThan(0);

    const only = await service.gapReview(scope, {
      page: 1,
      page_size: 50,
      gap_type: 'orphan',
    });
    const items = only.data?.items ?? [];
    expect(items.map((i) => i.entity_id).sort()).toEqual(
      [...withOrphan].sort()
    );
    expect(only.data?.total_contacts).toBe(withOrphan.length);
    for (const item of items) {
      expect(item.gaps.map((g) => g.gap_type)).toEqual(['orphan']);
    }

    // A hidden gap type lists nothing rather than leaking it.
    const hidden = await service.gapReview(scope, {
      page: 1,
      page_size: 50,
      gap_type: 'missing_linkedin',
    });
    expect(hidden.data?.items).toEqual([]);
    expect(hidden.data?.total_contacts).toBe(0);
  });

  it('never reports a gap tied to a hidden source (Story 89.4)', async () => {
    const insights = service['deps'].insightsService!;
    // Since Story 89.6 the app does not report vera's missing LinkedIn
    // profile either (DW-1081) ...
    const appView = await insights.gapAnalysis('vera');
    expect(appView.data?.map((g) => g.gap_type)).not.toContain(
      'missing_linkedin'
    );
    const appRollup = await insights.gapRollup(scope);
    expect(appRollup.data?.counts.missing_linkedin).toEqual({
      total: 0,
      open: 0,
    });

    // ... and an assistant does not: per contact, in the counts or in the list.
    const vera = await service.gapAnalysis(scope, 'vera');
    const veraTypes = vera.data?.map((g) => g.gap_type) ?? [];
    expect(veraTypes).toContain('orphan');
    expect(veraTypes).not.toContain('missing_linkedin');

    const rollup = await service.gapRollup(scope);
    expect(rollup.data?.counts).not.toHaveProperty('missing_linkedin');
    expect(rollup.data?.counts.orphan?.total).toBe(4);

    const review = await service.gapReview(scope, { page: 1, page_size: 50 });
    const listedTypes = (review.data?.items ?? []).flatMap((i) =>
      i.gaps.map((g) => g.gap_type)
    );
    expect(listedTypes.length).toBeGreaterThan(0);
    expect(listedTypes).not.toContain('missing_linkedin');

    // A failed read passes through untouched.
    const missing = await service.gapAnalysis(scope, 'no-such-contact');
    expect(missing.success).toBe(false);
  });

  it('passes a failed rollup through untouched (Story 89.4)', async () => {
    const failing = new AgentReadService({
      ...service['deps'],
      insightsService: {
        gapAnalysis: vi.fn(),
        gapReview: vi.fn(),
        gapRollup: vi.fn().mockResolvedValue({ success: false, error: 'x' }),
      },
    });
    expect(await failing.gapRollup(scope)).toEqual({
      success: false,
      error: 'x',
    });
  });

  it('gap rules never see a hidden employer’s company text (review #5)', async () => {
    // `lea` has no role and only legacy text naming a hidden Company (D7):
    // to an agent she has no company, so her gap is `incomplete_role`.
    const lea = await service.gapAnalysis(scope, 'lea');
    const leaTypes = lea.data?.map((g) => g.gap_type) ?? [];
    expect(leaTypes).toContain('incomplete_role');
    expect(leaTypes).not.toContain('missing_company_relation');

    const review = await service.gapReview(scope, { page: 1, page_size: 50 });
    const item = review.data?.items.find((i) => i.entity_id === 'lea');
    const itemTypes = (item?.gaps ?? []).map((g) => g.gap_type);
    expect(itemTypes).toContain('incomplete_role');
    expect(itemTypes).not.toContain('missing_company_relation');

    // The app's own (unscoped) reading is unchanged.
    const appView = await service['deps'].insightsService!.gapAnalysis('lea');
    expect(appView.data?.map((g) => g.gap_type)).toContain(
      'missing_company_relation'
    );
  });

  it('a hidden employer’s title or current_position does not count as a role', async () => {
    // A free-form title can name the hidden employer ("CTO at Acme"): it is
    // stripped like a company key, so to an agent `lea` still has no role.
    raw.exec(
      `UPDATE entities SET properties = json_set(properties,
         '$.title', 'CTO at Acme', '$.current_position', 'CTO at Acme')
       WHERE id = 'lea'`
    );
    const lea = await service.gapAnalysis(scope, 'lea');
    const leaTypes = lea.data?.map((g) => g.gap_type) ?? [];
    expect(leaTypes).toContain('incomplete_role');
    expect(leaTypes).not.toContain('missing_company_relation');

    // The app reads the title as a role and asks for the company link.
    const appView = await service['deps'].insightsService!.gapAnalysis('lea');
    expect(appView.data?.map((g) => g.gap_type)).toContain(
      'missing_company_relation'
    );
  });

  it('reads note text only for an in-scope note', async () => {
    const [adaNote] = await service.getEntities(scope, ['note-a']);
    expect(await service.readNoteContent(scope, adaNote)).toBe('Ada memo');
    const carlNote = raw
      .prepare(`SELECT id, properties FROM entities WHERE id = 'note-c'`)
      .get() as any;
    expect(
      await service.readNoteContent(scope, {
        ...carlNote,
        properties: JSON.parse(carlNote.properties),
      })
    ).toBeNull();

    readNote.mockResolvedValueOnce({ content: 'from disk' });
    expect(
      await service.readNoteContent(scope, {
        ...adaNote,
        properties: { file_path: 'a.md' },
      })
    ).toBe('from disk');
    readNote.mockRejectedValueOnce(new Error('gone'));
    expect(
      await service.readNoteContent(scope, {
        ...adaNote,
        properties: { file_path: 'b.md' },
      })
    ).toBeNull();
  });

  it('resolves an email owner as visible, hidden or none (D3)', async () => {
    expect(
      await service.resolveContactIdByEmail(scope, 'ada@visible.example')
    ).toEqual({ status: 'visible', id: 'ada' });
    expect(
      await service.resolveContactIdByEmail(
        scope,
        'carl.private@secret.example'
      )
    ).toEqual({ status: 'hidden' });
    expect(
      await service.resolveContactIdByEmail(scope, 'nobody@example.com')
    ).toEqual({ status: 'none' });
  });

  it('finds a company collision by the agent company key (D3)', () => {
    expect(service.findCompanyCollision(scope, '  ACME ')).toBe(true);
    expect(service.findCompanyCollision(scope, 'Societe   Generale')).toBe(
      true
    );
    expect(service.findCompanyCollision(scope, 'Acme SA')).toBe(false);
    expect(service.findCompanyCollision(scope, '   ')).toBe(false);
  });
});
