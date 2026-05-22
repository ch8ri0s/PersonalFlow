// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ChatEnrichmentService,
  getStagedEnrichment,
  clearStagedEnrichment,
} from '../../../../../src/services/kg/chat/ChatEnrichmentService';

function createMockDeps() {
  return {
    entityService: {
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'ent-1',
          name: 'John Doe',
          properties: { title: 'Engineer', email: 'old@example.com' },
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'created-1', name: 'NewCo' },
      }),
    },
    relationshipService: {
      createRelation: vi.fn().mockResolvedValue({ success: true }),
    },
    searchService: {
      semanticSearch: vi.fn().mockResolvedValue({ success: true, data: [] }),
    },
    noteService: {
      appendContactToNote: vi.fn().mockResolvedValue({ success: true }),
    },
    sessionService: {
      getEventNotePath: vi.fn().mockReturnValue(null),
    },
  };
}

describe('ChatEnrichmentService', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let service: ChatEnrichmentService;

  beforeEach(() => {
    deps = createMockDeps();
    service = new ChatEnrichmentService(deps);
  });

  describe('extractTitle', () => {
    it('should extract CEO from message', () => {
      const title = service.extractTitle("He's the CEO of NewCo");
      expect(title).toBe('CEO');
    });

    it('should extract VP from message', () => {
      const title = service.extractTitle('She is a VP at Google');
      expect(title).toBe('VP');
    });

    it('should extract "title is X" pattern', () => {
      const title = service.extractTitle('title is Product Manager');
      expect(title).toBe('Product Manager');
    });

    it('should return null for no title', () => {
      const title = service.extractTitle('Add his email');
      expect(title).toBeNull();
    });

    // Epic 38 review finding #21: the "is a X at/of/for" pattern used
    // to happily capture arbitrary long phrases like "Really Great
    // Person". It now caps at 1-3 capitalised words so free-text
    // descriptions don't surface as titles.
    it('does not capture multi-word free-text like "Really Great Person"', () => {
      const title = service.extractTitle(
        'Alice is a Really Great Person at home'
      );
      // Under the old regex this returned "Really Great Person". The
      // tightened pattern caps word count but still allows up to three
      // capitalised words (e.g. "Senior Product Manager") so we assert
      // on the specific free-text fallout.
      expect(title).not.toBe('Really Great Person');
    });

    // Finding #22: the bare-title pattern ("CEO", "VP" etc.) is only
    // accepted when there's a verb-of-being / possessive context. A
    // mention like "we aren't the CEO type" no longer surfaces as a
    // proposed field update.
    it('does not extract bare title from incidental mentions', () => {
      expect(service.extractTitle("we aren't the CEO type")).toBeNull();
      expect(service.extractTitle('CEO jokes are the worst')).toBeNull();
    });

    it('still extracts bare title when context is valid', () => {
      expect(service.extractTitle('She is the CEO')).toMatch(/CEO/i);
      expect(service.extractTitle('our new CEO')).toMatch(/CEO/i);
      expect(service.extractTitle('appointed CEO last week')).toMatch(/CEO/i);
    });
  });

  describe('extractCompany', () => {
    it('should extract company from "at X" pattern', () => {
      const company = service.extractCompany("He's the CEO at NewCo");
      expect(company).toBe('NewCo');
    });

    it('should extract company from "works at X" pattern', () => {
      const company = service.extractCompany('She works at Google');
      expect(company).toBe('Google');
    });

    it('should extract company from "company is X" pattern', () => {
      const company = service.extractCompany('company is Acme Corp');
      expect(company).toBe('Acme Corp');
    });

    it('should return null when no company found', () => {
      const company = service.extractCompany('Add his email please');
      expect(company).toBeNull();
    });
  });

  describe('extractEmail', () => {
    it('should extract email from message', () => {
      const email = service.extractEmail('His email is john@example.com');
      expect(email).toBe('john@example.com');
    });

    it('should return null when no email', () => {
      const email = service.extractEmail('No email here');
      expect(email).toBeNull();
    });
  });

  describe('extractPhone', () => {
    it('should extract phone number from message', () => {
      const phone = service.extractPhone('Call him at +1 555 123 4567');
      expect(phone).toBeTruthy();
      expect(phone!.replaceAll(/\s/g, '')).toContain('555');
    });

    it('should return null when no phone', () => {
      const phone = service.extractPhone('No phone here');
      expect(phone).toBeNull();
    });
  });

  describe('extractUrl', () => {
    it('should extract URL from message', () => {
      const url = service.extractUrl('His website is https://example.com');
      expect(url).toBe('https://example.com');
    });

    it('should return null when no URL', () => {
      const url = service.extractUrl('No URL here');
      expect(url).toBeNull();
    });
  });

  describe('extractEnrichment', () => {
    it('should extract title and company from follow-up message', async () => {
      deps.searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [{ entity_id: 'co-1', name: 'NewCo', score: 0.9 }],
      });

      const result = await service.extractEnrichment(
        "He's the CEO of NewCo",
        'ent-1'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.target_entity_id).toBe('ent-1');
      expect(result.data!.updates.length).toBeGreaterThanOrEqual(1);
      expect(result.data!.updates.some((u) => u.field === 'title')).toBe(true);
      expect(result.data!.relations.length).toBeGreaterThanOrEqual(1);
      expect(result.data!.relations[0].relation_type).toBe('works_at');
      expect(result.data!.relations[0].target_entity_id).toBe('co-1');
    });

    it('should extract email from follow-up message', async () => {
      const result = await service.extractEnrichment(
        'His email is john@newco.com',
        'ent-1'
      );

      expect(result.success).toBe(true);
      const emailUpdate = result.data!.updates.find((u) => u.field === 'email');
      expect(emailUpdate).toBeDefined();
      expect(emailUpdate!.proposed_value).toBe('john@newco.com');
    });

    it('should return empty updates when nothing extractable', async () => {
      const result = await service.extractEnrichment(
        'just a random message',
        'ent-1'
      );

      expect(result.success).toBe(true);
      expect(result.data!.updates).toEqual([]);
      expect(result.data!.relations).toEqual([]);
    });

    it('should stage the enrichment for later confirmation', async () => {
      const result = await service.extractEnrichment(
        "She's the CTO of Acme",
        'ent-1'
      );

      const enrichmentId = result.data!.enrichment_id;
      const staged = getStagedEnrichment(enrichmentId);
      expect(staged).toBeDefined();
      expect(staged!.target_entity_id).toBe('ent-1');

      // Cleanup
      clearStagedEnrichment(enrichmentId);
    });

    it('should handle entity fetch error gracefully', async () => {
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: false,
        error: 'Not found',
      });

      const result = await service.extractEnrichment(
        "He's the CEO of NewCo",
        'ent-missing'
      );

      // Should still succeed with extraction
      expect(result.success).toBe(true);
    });
  });

  describe('applyEnrichment', () => {
    it('should apply field updates via entityService', async () => {
      // First extract to stage
      const extractResult = await service.extractEnrichment(
        "He's the CEO of NewCo, email john@newco.com",
        'ent-1'
      );
      const enrichmentId = extractResult.data!.enrichment_id;

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(true);
      expect(deps.entityService.updateEntity).toHaveBeenCalled();
      const [entityId, updates] = deps.entityService.updateEntity.mock.calls[0];
      expect(entityId).toBe('ent-1');
      expect(updates.email).toBe('john@newco.com');
    });

    it('should create relations via relationshipService', async () => {
      deps.searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [{ entity_id: 'co-99', name: 'NewCo' }],
      });

      const extractResult = await service.extractEnrichment(
        "He's the CEO of NewCo",
        'ent-1'
      );
      const enrichmentId = extractResult.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(deps.relationshipService.createRelation).toHaveBeenCalled();
      const callArgs = deps.relationshipService.createRelation.mock.calls[0][0];
      expect(callArgs.from).toBe('ent-1');
      expect(callArgs.to).toBe('co-99');
      expect(callArgs.type).toBe('works_at');
    });

    it('should return error for non-existent enrichment', async () => {
      const result = await service.applyEnrichment('nonexistent-id', 'ent-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should clean up staged enrichment after apply', async () => {
      const extractResult = await service.extractEnrichment(
        "She's the VP of Google",
        'ent-1'
      );
      const enrichmentId = extractResult.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1');

      const staged = getStagedEnrichment(enrichmentId);
      expect(staged).toBeUndefined();
    });
  });

  // Epic 38 review finding #9 (HIGH): entity update failure must NOT
  // silently report success. Previously applyFieldUpdates logged a
  // warn and returned undefined, so the caller reported success:true
  // and proceeded to create relations despite the failed write.
  describe('applyEnrichment — field update failure propagation', () => {
    it('returns success:false when updateEntity fails and skips relations', async () => {
      deps.entityService.updateEntity.mockResolvedValueOnce({
        success: false,
        error: 'disk full',
      });
      const extract = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('disk full');
      expect(deps.relationshipService.createRelation).not.toHaveBeenCalled();
    });

    it('returns success:false when createRelation fails', async () => {
      // Extract routes company through search → target_entity_id 'co-99'
      deps.searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [{ entity_id: 'co-99', name: 'NewCo' }],
      });
      const extract = await service.extractEnrichment(
        "He's the CEO of NewCo",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      deps.relationshipService.createRelation.mockResolvedValueOnce({
        success: false,
        error: 'constraint violation',
      });

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('constraint violation');
    });
  });

  // Epic 38 review finding #8: narrow TOCTOU window between the drift
  // check read and the write. We re-read + re-check immediately before
  // issuing updateEntity so a concurrent writer slipping in is caught
  // instead of silently overwritten.
  describe('applyEnrichment — pre-write drift re-check', () => {
    it('catches a concurrent writer that slips between the two reads', async () => {
      // Stage email 'john@newco.com' against current 'old@example.com'.
      const extract = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      // First read (initial drift check) still returns the staged
      // baseline → no drift.
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'ent-1', properties: { email: 'old@example.com' } },
      });
      // Second read (pre-write re-check) now shows a concurrent writer
      // mutated the entity. The service must refuse to overwrite.
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'ent-1',
          properties: { email: 'someone-else@example.com' },
        },
      });

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('drifted');
      expect(deps.entityService.updateEntity).not.toHaveBeenCalled();
    });
  });

  // P-4: create-new-entity branch when semantic search found no match
  describe('applyEnrichment P-4 create-new-entity', () => {
    it('creates the company entity when search returned no match', async () => {
      // Default search mock returns empty -> proposal lacks target_entity_id
      const extract = await service.extractEnrichment(
        "He's the CEO of BrandNewCo",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(true);
      expect(deps.entityService.createEntity).toHaveBeenCalledWith(
        'Company',
        expect.objectContaining({ name: 'BrandNewCo' })
      );
      expect(deps.relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'ent-1',
          to: 'created-1',
          type: 'works_at',
        })
      );
    });

    it('skips the relation when entity creation fails', async () => {
      deps.entityService.createEntity.mockResolvedValueOnce({
        success: false,
        error: 'boom',
      });
      const extract = await service.extractEnrichment(
        "He's the CEO of BrandNewCo",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(true);
      expect(deps.relationshipService.createRelation).not.toHaveBeenCalled();
    });

    it('uses existing target_entity_id when search found a match (no create)', async () => {
      deps.searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [{ entity_id: 'existing-co', name: 'Google' }],
      });
      const extract = await service.extractEnrichment(
        "She's the VP at Google",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(deps.entityService.createEntity).not.toHaveBeenCalled();
      expect(deps.relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'existing-co' })
      );
    });
  });

  // P-5: note-append hook for FR-AC9
  describe('applyEnrichment P-5 FR-AC9 note-append hook', () => {
    it('appends newly-created entity to registered event note', async () => {
      deps.sessionService.getEventNotePath.mockReturnValue(
        'chat-events/2026-04-21-yc-dinner.md'
      );
      const extract = await service.extractEnrichment(
        "He's the CEO of BrandNewCo",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1', 'session-1');

      expect(deps.sessionService.getEventNotePath).toHaveBeenCalledWith(
        'session-1'
      );
      expect(deps.noteService.appendContactToNote).toHaveBeenCalledWith(
        'chat-events/2026-04-21-yc-dinner.md',
        expect.objectContaining({ entity_id: 'created-1', name: 'BrandNewCo' })
      );
    });

    it('does not append when session has no registered note path', async () => {
      deps.sessionService.getEventNotePath.mockReturnValue(null);
      const extract = await service.extractEnrichment(
        "He's the CEO of BrandNewCo",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1', 'session-1');

      expect(deps.noteService.appendContactToNote).not.toHaveBeenCalled();
    });

    it('does not append when session_id is omitted', async () => {
      deps.sessionService.getEventNotePath.mockReturnValue(
        'chat-events/2026-04-21-yc-dinner.md'
      );
      const extract = await service.extractEnrichment(
        "He's the CEO of BrandNewCo",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(deps.sessionService.getEventNotePath).not.toHaveBeenCalled();
      expect(deps.noteService.appendContactToNote).not.toHaveBeenCalled();
    });

    it('does not append when no new entities were created', async () => {
      deps.sessionService.getEventNotePath.mockReturnValue(
        'chat-events/2026-04-21-yc-dinner.md'
      );
      // Search hit -> target id resolves to existing, no creation
      deps.searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [{ entity_id: 'existing-co', name: 'Google' }],
      });
      const extract = await service.extractEnrichment(
        "She's the VP at Google",
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      await service.applyEnrichment(enrichmentId, 'ent-1', 'session-1');

      expect(deps.noteService.appendContactToNote).not.toHaveBeenCalled();
    });
  });

  // P-6: drift detection on field overwrite
  describe('applyEnrichment P-6 drift detection', () => {
    it('rejects with drift when a field changed since staging', async () => {
      // Stage with current email 'old@example.com'
      const extract = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      // Someone else updates the entity in between
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'ent-1',
          properties: { email: 'changed-by-someone-else@example.com' },
        },
      });

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('drifted');
      expect(result.drift).toBeDefined();
      expect(result.drift![0]).toEqual(
        expect.objectContaining({
          field: 'email',
          staged_current_value: 'old@example.com',
          fresh_current_value: 'changed-by-someone-else@example.com',
        })
      );
      expect(deps.entityService.updateEntity).not.toHaveBeenCalled();
    });

    it('keeps the enrichment staged on drift so UI can re-present it', async () => {
      const extract = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;

      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'ent-1', properties: { email: 'drifted@example.com' } },
      });

      await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(getStagedEnrichment(enrichmentId)).toBeDefined();
    });

    it('treats null/undefined/empty-string as equivalent (no false drift)', async () => {
      // Stage with current title undefined (entity has no title)
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'ent-1', properties: {} },
      });
      const extract = await service.extractEnrichment("He's the CEO", 'ent-1');
      const enrichmentId = extract.data!.enrichment_id;

      // Apply does two fresh reads (initial + TOCTOU re-check just
      // before the write). Both must report an empty-string title to
      // trigger the '' ≡ undefined equivalence path.
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'ent-1', properties: { title: '' } },
      });
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'ent-1', properties: { title: '' } },
      });

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(true);
      expect(result.drift).toBeUndefined();
    });

    it('applies updates normally when no drift detected', async () => {
      const extract = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1'
      );
      const enrichmentId = extract.data!.enrichment_id;
      // Fresh read same as staged
      deps.entityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'ent-1', properties: { email: 'old@example.com' } },
      });

      const result = await service.applyEnrichment(enrichmentId, 'ent-1');

      expect(result.success).toBe(true);
      expect(deps.entityService.updateEntity).toHaveBeenCalledWith(
        'ent-1',
        expect.objectContaining({ email: 'john@newco.com' })
      );
    });
  });

  it('serialises non-primitive fresh values via JSON, never "[object Object]"', async () => {
    // Stage an enrichment; entity property starts as a plain string.
    const extract = await service.extractEnrichment(
      'Email john@newco.com',
      'ent-1'
    );
    const enrichmentId = extract.data!.enrichment_id;

    // Fresh read returns a non-primitive for the same field (defensive
    // case — property shape drifted). The drift report must not
    // collapse this to Object's default "[object Object]" form.
    const freshEmailObject = { address: 'other@example.com' };
    deps.entityService.getEntity.mockResolvedValueOnce({
      success: true,
      data: { id: 'ent-1', properties: { email: freshEmailObject } },
    });

    const result = await service.applyEnrichment(enrichmentId, 'ent-1');

    expect(result.success).toBe(false);
    expect(result.drift).toBeDefined();
    const driftEntry = result.drift![0];
    expect(driftEntry.field).toBe('email');
    expect(typeof driftEntry.fresh_current_value).toBe('string');
    expect(driftEntry.fresh_current_value).not.toContain('[object Object]');
    expect(driftEntry.fresh_current_value).toBe(
      JSON.stringify(freshEmailObject)
    );
  });

  // Epic 38 review finding #13: staged enrichments must be keyed by
  // (session, user, target). Another user in a different session who
  // guesses the enrichment id cannot apply or clear it.
  describe('applyEnrichment — cross-user ownership (finding #13)', () => {
    it('rejects apply from a different user_id', async () => {
      const staged = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1',
        { session_id: 'sess-alice', user_id: 'alice' }
      );
      const enrichmentId = staged.data!.enrichment_id;

      // Bob in the same session (knows the id) tries to apply.
      const result = await service.applyEnrichment(
        enrichmentId,
        'ent-1',
        'sess-alice',
        { user_id: 'bob' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
      expect(deps.entityService.updateEntity).not.toHaveBeenCalled();
    });

    it('rejects apply from a different session_id', async () => {
      const staged = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1',
        { session_id: 'sess-alice', user_id: 'alice' }
      );
      const enrichmentId = staged.data!.enrichment_id;

      const result = await service.applyEnrichment(
        enrichmentId,
        'ent-1',
        'sess-other',
        { user_id: 'alice' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('accepts apply from the same session + user', async () => {
      const staged = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1',
        { session_id: 'sess-alice', user_id: 'alice' }
      );
      const enrichmentId = staged.data!.enrichment_id;

      const result = await service.applyEnrichment(
        enrichmentId,
        'ent-1',
        'sess-alice',
        { user_id: 'alice' }
      );

      expect(result.success).toBe(true);
    });

    it('evicts the oldest staged entry when the LRU cap is reached', async () => {
      // Cap is 1000 in production. We stage 1001 entries and verify
      // the first one is no longer retrievable while a later one is.
      // This is a smoke test — exhaustive LRU semantics are the job of
      // the underlying data structure.
      const { _resetStagedEnrichmentsForTesting } =
        await import('../../../../../src/services/kg/chat/ChatEnrichmentService');
      _resetStagedEnrichmentsForTesting();

      const ids: string[] = [];
      for (let i = 0; i < 1001; i++) {
        const staged = await service.extractEnrichment(
          'Email x@y.com',
          `ent-${i}`,
          { session_id: 'sess', user_id: 'alice' }
        );
        ids.push(staged.data!.enrichment_id);
      }

      // First one should have been evicted, last one still present.
      expect(getStagedEnrichment(ids[0])).toBeUndefined();
      expect(getStagedEnrichment(ids[1000])).toBeDefined();
    });

    it('clearStagedEnrichment rejects wrong target_entity_id', async () => {
      const staged = await service.extractEnrichment(
        'Email john@newco.com',
        'ent-1',
        { session_id: 'sess-alice', user_id: 'alice' }
      );
      const enrichmentId = staged.data!.enrichment_id;

      // Caller passes a target id that doesn't match — the staged entry
      // must survive so the legitimate owner can still confirm it.
      const dismissed = clearStagedEnrichment(enrichmentId, 'ent-2');
      expect(dismissed).toBe(false);
      expect(getStagedEnrichment(enrichmentId)).toBeDefined();
    });
  });
});
