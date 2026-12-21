/**
 * UnifiedDedupMatcher Unit Tests (Story 52.4, Phase 1)
 *
 * Verifies the adapter over FellegiSunterMatcher: fieldScores are mapped
 * into the [0,1] contract `duplicate_group_members.field_scores` expects,
 * sameSource/keepSeparate resolution from injected repos/services, and the
 * `scoreNormalized` adapter for `NormalizedEntity` pairs.
 */
import { describe, it, expect, vi } from 'vitest';
import { UnifiedDedupMatcher } from '../../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import {
  FellegiSunterMatcher,
  type FsComparisonRecord,
} from '../../../../../../../src/services/kg/workflows/deduplication/scoring/FellegiSunterMatcher';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../../src/services/kg/workflows/deduplication/config';
import type { ContactSourceRecordRepository } from '../../../../../../../src/repositories/ContactSourceRecordRepository';
import type { SourceConnector } from '../../../../../../../src/types/merge-source';
import type { AggregationRuleService } from '../../../../../../../src/services/kg/workflows/deduplication/AggregationRuleService';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import { logger } from '../../../../../../../src/utils/logger';

function record(
  overrides: Partial<FsComparisonRecord> = {}
): FsComparisonRecord {
  return {
    entityId: overrides.entityId ?? 'entity-a',
    email: null,
    phone: null,
    firstName: null,
    lastName: null,
    name: null,
    company: null,
    linkedinUrl: null,
    ...overrides,
  };
}

/** Minimal fake satisfying only the members UnifiedDedupMatcher calls. */
function fakeSourceRecordRepo(
  byEntity: Record<string, SourceConnector[]>
): Pick<ContactSourceRecordRepository, 'getLiveByEntity'> {
  return {
    getLiveByEntity: (id: string) =>
      (byEntity[id] ?? []).map((connector) => ({
        id: `src-${id}-${connector}`,
        entityId: id,
        connector,
        source: connector,
        remoteId: null,
        payload: null,
        provenance: null,
        observedAt: 0,
        createdAt: 0,
        updatedAt: 0,
      })),
  };
}

function fakeAggregationRuleService(
  keepSeparatePairs: Array<[string, string]>
): AggregationRuleService {
  return {
    isKeepSeparate: (a: string, b: string) =>
      keepSeparatePairs.some(
        ([x, y]) => (x === a && y === b) || (x === b && y === a)
      ),
  } as unknown as AggregationRuleService;
}

describe('UnifiedDedupMatcher', () => {
  describe('scorePair', () => {
    it('maps fieldScores to [0,1]: agree -> 1, disagree -> 0, missing omitted', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = record({ email: 'match@example.com', phone: '+41791234567' });
      const b = record({ email: 'match@example.com', phone: '+41799999999' });

      const result = matcher.scorePair(a, b);

      expect(result.fieldScores.email).toBe(1);
      expect(result.fieldScores.phone).toBe(0);
      // Fields where both sides are null (name, company, linkedin_url) are
      // 'missing' and must be OMITTED, not present as 0.
      expect(result.fieldScores.name).toBeUndefined();
      expect(result.fieldScores.company).toBeUndefined();
      expect(result.fieldScores.linkedin_url).toBeUndefined();

      for (const score of Object.values(result.fieldScores)) {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      }
    });

    it('overall equals the underlying FellegiSunterMatcher normalizedScore', () => {
      const matcher = new UnifiedDedupMatcher();
      const rawMatcher = new FellegiSunterMatcher();
      const a = record({
        email: 'identical@example.com',
        phone: '+41791234567',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.scorePair(a, b);
      const raw = rawMatcher.match(a, b, {
        sameSource: false,
        keepSeparate: false,
      });

      expect(result.overall).toBeCloseTo(raw.normalizedScore, 10);
      expect(result.band).toBe(raw.band);
      expect(result.isDuplicate).toBe(raw.band !== 'no_match');
    });

    it('produces isDuplicate=true for auto/review bands, false for no_match', () => {
      const matcher = new UnifiedDedupMatcher();
      const dissimilarA = record({
        email: 'aaa@example.com',
        name: 'Alice Anderson',
      });
      const dissimilarB = record({
        entityId: 'b',
        email: 'zzz@other.com',
        name: 'Zoe Zimmerman',
      });

      const result = matcher.scorePair(dissimilarA, dissimilarB);

      expect(result.band).toBe('no_match');
      expect(result.isDuplicate).toBe(false);
    });

    it('sameSource (explicit sources) downgrades an auto-band score to review', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = record({
        email: 'identical@example.com',
        phone: '+41791234567',
        linkedinUrl: 'https://linkedin.com/in/identical',
        name: 'Identical Person',
        company: 'Acme Inc.',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.scorePair(a, b, {
        aSource: 'linkedin',
        bSource: 'linkedin',
      });

      expect(result.overall).toBeGreaterThanOrEqual(
        DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
      );
      expect(result.sameSource).toBe(true);
      expect(result.band).toBe('review');
    });

    it('sameSource ignores casing/whitespace in explicit source strings (52.4 review)', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = record({
        email: 'identical@example.com',
        phone: '+41791234567',
        linkedinUrl: 'https://linkedin.com/in/identical',
        name: 'Identical Person',
        company: 'Acme Inc.',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.scorePair(a, b, {
        aSource: 'LinkedIn',
        bSource: 'linkedin ',
      });

      expect(result.sameSource).toBe(true);
      expect(result.band).toBe('review');
    });

    it('resolves sameSource=false without throwing when a source is null (regression: null.trim crash)', () => {
      // A scanned entity with no `source` yields a runtime null (the field is
      // typed string|undefined). The guard must not call null.trim() and abort
      // the whole dedup scan; it falls through to the conservative
      // not-same-source path. See DuplicateScanService.scoreContactPair.
      const matcher = new UnifiedDedupMatcher();
      const a = record({ email: 'x@example.com' });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.scorePair(a, b, {
        aSource: null,
        bSource: null,
      });

      expect(result.sameSource).toBe(false);
    });

    it('sameSource resolves via ContactSourceRecordRepository when ids are given', () => {
      const sourceRecordRepo = fakeSourceRecordRepo({
        a: ['linkedin'],
        b: ['linkedin', 'gmail'],
      });
      const matcher = new UnifiedDedupMatcher({ sourceRecordRepo });
      const a = record({ entityId: 'a', email: 'x@example.com' });
      const b = record({ entityId: 'b', email: 'x@example.com' });

      const result = matcher.scorePair(a, b, { aId: 'a', bId: 'b' });

      expect(result.sameSource).toBe(true);
    });

    it('sameSource is false when repo-derived connector sets do not intersect', () => {
      const sourceRecordRepo = fakeSourceRecordRepo({
        a: ['linkedin'],
        b: ['gmail'],
      });
      const matcher = new UnifiedDedupMatcher({ sourceRecordRepo });
      const a = record({ entityId: 'a' });
      const b = record({ entityId: 'b' });

      const result = matcher.scorePair(a, b, { aId: 'a', bId: 'b' });

      expect(result.sameSource).toBe(false);
    });

    it('DW-358: live records win over equal source strings when both sides have some', () => {
      const sourceRecordRepo = fakeSourceRecordRepo({
        a: ['linkedin'],
        b: ['gmail'],
      });
      const matcher = new UnifiedDedupMatcher({ sourceRecordRepo });

      const result = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        { aId: 'a', bId: 'b', aSource: 'apple', bSource: 'apple' }
      );

      expect(result.sameSource).toBe(false);
    });

    it('DW-361: a side with no live record is not same-source, even with equal source strings', () => {
      // A has no live record; B has one. Before DW-361 this fell back to
      // the strings (true); now live records alone decide.
      const sourceRecordRepo = fakeSourceRecordRepo({ b: ['gmail'] });
      const matcher = new UnifiedDedupMatcher({ sourceRecordRepo });

      const noneOnA = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        { aId: 'a', bId: 'b', aSource: 'csv', bSource: 'CSV ' }
      );
      const noneOnB = matcher.scorePair(
        record({ entityId: 'b' }),
        record({ entityId: 'a' }),
        { aId: 'b', bId: 'a', aSource: 'gmail', bSource: 'gmail' }
      );

      expect(noneOnA.sameSource).toBe(false);
      expect(noneOnB.sameSource).toBe(false);
    });

    it('DW-361: an empty preloaded set is not same-source, even with equal source strings', () => {
      const getLiveByEntity = vi.fn(() => []);
      const matcher = new UnifiedDedupMatcher({
        sourceRecordRepo: { getLiveByEntity },
      });

      const result = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        {
          aId: 'a',
          bId: 'b',
          aSource: 'apple',
          bSource: 'apple',
          aConnectors: new Set(['apple']),
          bConnectors: new Set(),
        }
      );

      expect(result.sameSource).toBe(false);
      expect(getLiveByEntity).not.toHaveBeenCalled();
    });

    it('DW-361: a missing id (creation time) uses the source strings when the other side has live records', () => {
      const sourceRecordRepo = fakeSourceRecordRepo({ b: ['gmail'] });
      const matcher = new UnifiedDedupMatcher({ sourceRecordRepo });

      const result = matcher.scorePair(
        record({ entityId: '' }),
        record({ entityId: 'b' }),
        { bId: 'b', aSource: 'csv', bSource: 'CSV' }
      );

      expect(result.sameSource).toBe(true);
    });

    it('DW-361: a missing id with the other side known empty (repo returns none) is not same-source', () => {
      const getLiveByEntity = vi.fn(() => []);
      const matcher = new UnifiedDedupMatcher({
        sourceRecordRepo: { getLiveByEntity },
      });

      const result = matcher.scorePair(
        record({ entityId: '' }),
        record({ entityId: 'b' }),
        { bId: 'b', aSource: 'csv', bSource: 'CSV' }
      );

      expect(result.sameSource).toBe(false);
      expect(getLiveByEntity).toHaveBeenCalledWith('b');
    });

    it('DW-361: a missing id with preloaded bConnectors falls back to the source strings', () => {
      const matcher = new UnifiedDedupMatcher();

      const result = matcher.scorePair(
        record({ entityId: '' }),
        record({ entityId: 'b' }),
        {
          bId: 'b',
          aSource: 'apple',
          bSource: 'apple',
          bConnectors: new Set(['gmail']),
        }
      );

      expect(result.sameSource).toBe(true);
    });

    it('DW-361: a known-empty side is not same-source even when the other side is unreadable', () => {
      const matcher = new UnifiedDedupMatcher();

      const result = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        {
          aId: 'a',
          bId: 'b',
          aSource: 'csv',
          bSource: 'csv',
          aConnectors: new Set(),
        }
      );

      expect(result.sameSource).toBe(false);
    });

    it('DW-367: a throwing repo read is logged, that side is unreadable and the strings decide, without throwing', () => {
      const getLiveByEntity = vi.fn((id: string) => {
        if (id === 'a')
          throw new Error('no such table: contact_source_records');
        return fakeSourceRecordRepo({ b: ['gmail'] }).getLiveByEntity(id);
      });
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
      const matcher = new UnifiedDedupMatcher({
        sourceRecordRepo: { getLiveByEntity },
      });

      const result = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        { aId: 'a', bId: 'b', aSource: 'csv', bSource: 'CSV' }
      );
      const noStrings = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        { aId: 'a', bId: 'b' }
      );

      expect(result.sameSource).toBe(true);
      expect(noStrings.sameSource).toBe(false);
      expect(warn).toHaveBeenCalledWith(
        'UnifiedDedupMatcher: live source-record read failed',
        expect.objectContaining({ entityId: 'a' })
      );
      warn.mockRestore();
      expect(getLiveByEntity).toHaveBeenCalledWith('a');
    });

    it('DW-361: with ids but no repo, the source strings decide', () => {
      const matcher = new UnifiedDedupMatcher();

      const result = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        { aId: 'a', bId: 'b', aSource: 'csv', bSource: 'csv' }
      );

      expect(result.sameSource).toBe(true);
    });

    it('DW-358: preloaded connector sets are used without reading the repo', () => {
      const getLiveByEntity = vi.fn(() => []);
      const matcher = new UnifiedDedupMatcher({
        sourceRecordRepo: { getLiveByEntity },
      });

      const shared = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        {
          aId: 'a',
          bId: 'b',
          aConnectors: new Set(['apple', 'gmail']),
          bConnectors: new Set(['gmail']),
        }
      );
      const disjoint = matcher.scorePair(
        record({ entityId: 'a' }),
        record({ entityId: 'b' }),
        {
          aId: 'a',
          bId: 'b',
          aSource: 'apple',
          bSource: 'apple',
          aConnectors: new Set(['apple']),
          bConnectors: new Set(['gmail']),
        }
      );

      expect(shared.sameSource).toBe(true);
      expect(disjoint.sameSource).toBe(false);
      expect(getLiveByEntity).not.toHaveBeenCalled();
    });

    it('keepSeparate forces no_match and isDuplicate=false regardless of score', () => {
      const aggregationRuleService = fakeAggregationRuleService([['a', 'b']]);
      const matcher = new UnifiedDedupMatcher({ aggregationRuleService });
      const a = record({
        entityId: 'a',
        email: 'identical@example.com',
        phone: '+41791234567',
        name: 'Identical Person',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.scorePair(a, b, { aId: 'a', bId: 'b' });

      expect(result.keepSeparate).toBe(true);
      expect(result.band).toBe('no_match');
      expect(result.isDuplicate).toBe(false);
    });

    it('defaults sameSource/keepSeparate to false when no ids/deps are given', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = record({ email: 'x@example.com' });
      const b = record({ email: 'x@example.com' });

      const result = matcher.scorePair(a, b);

      expect(result.sameSource).toBe(false);
      expect(result.keepSeparate).toBe(false);
    });

    it('embedding field contributes agree when both vectors are present with high cosine similarity', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = record({ embedding: [1, 0, 0] });
      const b = record({ embedding: [1, 0, 0] });

      const result = matcher.scorePair(a, b);
      const embeddingContribution = result.fieldBreakdown.find(
        (f) => f.field === 'embedding'
      );

      expect(embeddingContribution?.agreement).toBe('agree');
      expect(result.fieldScores.embedding).toBe(1);
    });
  });

  describe('scoreNormalized', () => {
    function normalizedEntity(
      overrides: Partial<NormalizedEntity> = {}
    ): NormalizedEntity {
      return {
        id: overrides.id ?? 'entity-a',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: [],
        ...overrides,
      };
    }

    it('returns a SimilarityScore with 0-1 fieldScores and an explanation', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = normalizedEntity({
        id: 'a',
        normalizedFields: { email: 'jane@example.com', firstName: 'Jane' },
      });
      const b = normalizedEntity({
        id: 'b',
        normalizedFields: { email: 'jane@example.com', firstName: 'Jane' },
      });

      const score = matcher.scoreNormalized(a, b);

      expect(score.overall).toBeGreaterThanOrEqual(0);
      expect(score.overall).toBeLessThanOrEqual(1);
      for (const value of Object.values(score.fieldScores)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      expect(score.fieldScores.email).toBe(1);
      expect(typeof score.explanation).toBe('string');
      expect(score.explanation!.length).toBeGreaterThan(0);
    });

    it('DW-359: two entities sharing only info@acme.com score email missing, not agree', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = normalizedEntity({
        id: 'a',
        normalizedFields: { email: 'info@acme.com', firstName: 'ada' },
      });
      const b = normalizedEntity({
        id: 'b',
        normalizedFields: { email: 'info@acme.com', firstName: 'ada' },
      });

      const score = matcher.scoreNormalized(a, b);

      expect(score.fieldScores.email).toBeUndefined();
    });

    it("DW-359: a role precedence falls back to the entity's first non-role address, so a real mismatch scores disagree", () => {
      const matcher = new UnifiedDedupMatcher();
      const a = normalizedEntity({
        id: 'a',
        normalizedFields: { email: 'info@acme.com', firstName: 'ada' },
        originalEntity: {
          id: 'a',
          type: 'Contact',
          name: 'Ada',
          properties: {
            email: 'info@acme.com',
            emails: [{ address: 'info@acme.com' }, { address: 'Ada@X.ch' }],
          },
          confidence: 1,
          is_current: 1,
          deleted_at: null,
        },
      });
      const b = normalizedEntity({
        id: 'b',
        normalizedFields: { email: 'bob@y.ch', firstName: 'bob' },
      });
      const sameAddress = normalizedEntity({
        id: 'c',
        normalizedFields: { email: 'ada@x.ch', firstName: 'ada' },
      });

      expect(matcher.scoreNormalized(a, b).fieldScores.email).toBe(0);
      expect(matcher.scoreNormalized(a, sameAddress).fieldScores.email).toBe(1);
    });

    it('reads linkedin_url from originalEntity.properties', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = normalizedEntity({
        id: 'a',
        normalizedFields: {},
        originalEntity: {
          id: 'a',
          type: 'Contact',
          name: 'Jane Doe',
          properties: { linkedin_url: 'https://linkedin.com/in/janedoe' },
          confidence: 1,
          is_current: 1,
          deleted_at: null,
        },
      });
      const b = normalizedEntity({
        id: 'b',
        normalizedFields: {},
        originalEntity: {
          id: 'b',
          type: 'Contact',
          name: 'Jane Doe',
          properties: { linkedin_url: 'https://linkedin.com/in/janedoe' },
          confidence: 1,
          is_current: 1,
          deleted_at: null,
        },
      });

      const score = matcher.scoreNormalized(a, b);

      expect(score.fieldScores.linkedin_url).toBe(1);
    });

    it('returns 0 overall / no comparable-field explanation for two empty entities', () => {
      const matcher = new UnifiedDedupMatcher();
      const a = normalizedEntity({ id: 'a' });
      const b = normalizedEntity({ id: 'b' });

      const score = matcher.scoreNormalized(a, b);

      expect(score.fieldScores).toEqual({});
      expect(score.explanation).toBe('No comparable fields');
    });
  });
});
