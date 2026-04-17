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
    },
    relationshipService: {
      createRelation: vi.fn().mockResolvedValue({ success: true }),
    },
    searchService: {
      semanticSearch: vi.fn().mockResolvedValue({ success: true, data: [] }),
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
      expect(phone!.replace(/\s/g, '')).toContain('555');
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
});
