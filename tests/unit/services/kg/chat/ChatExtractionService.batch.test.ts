// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChatExtractionService } from '../../../../../src/services/kg/chat/ChatExtractionService';

// Mock the logger
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('ChatExtractionService - Batch Extraction (Story 38-2)', () => {
  let service: ChatExtractionService;
  let mockIntelligenceService: {
    extractEntities: ReturnType<typeof vi.fn>;
  };
  let mockSearchService: {
    findDuplicates: ReturnType<typeof vi.fn>;
  };
  let mockEntityService: {
    queryEntities: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockIntelligenceService = {
      extractEntities: vi.fn(),
    };
    mockSearchService = {
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
    mockEntityService = {
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } }),
    };
    service = new ChatExtractionService({
      intelligenceService: mockIntelligenceService,
      searchService: mockSearchService,
      entityService: mockEntityService,
    });
  });

  describe('extractBatchFromMessage', () => {
    it('should extract two contacts from a batch message', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Sarah Chen',
            properties: { first_name: 'Sarah', last_name: 'Chen' },
            confidence: 0.9,
          },
          {
            type: 'Contact',
            name: 'Tom Liu',
            properties: { first_name: 'Tom', last_name: 'Liu' },
            confidence: 0.9,
          },
        ],
      });

      const result = await service.extractBatchFromMessage(
        'Met Sarah Chen and Tom Liu at YC dinner'
      );

      expect(result.success).toBe(true);
      expect(result.data?.contacts).toHaveLength(2);
      expect(result.data?.contacts[0].fields.first_name).toBe('Sarah');
      expect(result.data?.contacts[0].fields.last_name).toBe('Chen');
      expect(result.data?.contacts[1].fields.first_name).toBe('Tom');
      expect(result.data?.contacts[1].fields.last_name).toBe('Liu');
      expect(result.data?.contacts[0].action).toBe('create');
      expect(result.data?.contacts[1].action).toBe('create');
    });

    it('should surface extraction failure as success:false (P-10)', async () => {
      // Epic 38 close-out: a real extraction failure must not be
      // coerced into an empty-contacts "clarify" — mirror of the
      // single-path P-10 rule.
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: false,
        error: 'Extraction failed',
      });

      const result = await service.extractBatchFromMessage('hello');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Extraction failed');
    });

    it('should return event_date as today ISO date', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Alice',
            properties: { first_name: 'Alice' },
            confidence: 0.9,
          },
        ],
      });

      const result = await service.extractBatchFromMessage('Met Alice');
      const today = new Date().toISOString().slice(0, 10);

      expect(result.data?.event_date).toBe(today);
    });

    it('should mark contacts as link when duplicates found', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Jane Smith',
            properties: { first_name: 'Jane', last_name: 'Smith' },
            confidence: 0.9,
          },
          {
            type: 'Contact',
            name: 'Bob Jones',
            properties: { first_name: 'Bob', last_name: 'Jones' },
            confidence: 0.9,
          },
        ],
      });

      // Jane matches existing, Bob does not
      mockSearchService.findDuplicates
        .mockResolvedValueOnce({
          success: true,
          data: [{ entity: { id: 'existing-jane-id' }, similarity: 0.95 }],
        })
        .mockResolvedValueOnce({
          success: true,
          data: [],
        });

      const result = await service.extractBatchFromMessage(
        'Met Jane Smith and Bob Jones'
      );

      expect(result.data?.contacts).toHaveLength(2);
      expect(result.data?.contacts[0].action).toBe('link');
      expect(result.data?.contacts[0].existing_entity_id).toBe(
        'existing-jane-id'
      );
      expect(result.data?.contacts[1].action).toBe('create');
    });

    it('should handle errors gracefully', async () => {
      mockIntelligenceService.extractEntities.mockRejectedValue(
        new Error('Service crashed')
      );

      const result = await service.extractBatchFromMessage('something');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Service crashed');
    });
  });

  describe('parseAndMatchTags', () => {
    it('should parse hashtag-style tags', async () => {
      const tags = await service.parseAndMatchTags(
        'Met them at dinner #investor #vip'
      );

      expect(tags).toHaveLength(2);
      expect(tags[0].name).toBe('investor');
      expect(tags[0].action).toBe('create-new');
      expect(tags[1].name).toBe('vip');
      expect(tags[1].action).toBe('create-new');
    });

    it('should match existing tags case-insensitively', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            { id: 'tag-investor-id', name: 'Investor' },
            { id: 'tag-vip-id', name: 'VIP' },
          ],
        },
      });

      const tags = await service.parseAndMatchTags(
        'Tag them #investor #networking'
      );

      expect(tags).toHaveLength(2);
      // "investor" matches "Investor" (case-insensitive)
      expect(tags[0].name).toBe('Investor');
      expect(tags[0].action).toBe('apply-existing');
      expect(tags[0].existing_entity_id).toBe('tag-investor-id');
      // "networking" does not match existing
      expect(tags[1].name).toBe('networking');
      expect(tags[1].action).toBe('create-new');
    });

    it('should parse "tag them X" phrases', async () => {
      const tags = await service.parseAndMatchTags(
        'Add them and tag them networking, investor'
      );

      expect(tags).toHaveLength(2);
      expect(
        tags.map((t) => t.name).sort((a, b) => a.localeCompare(b))
      ).toEqual(['investor', 'networking'].sort((a, b) => a.localeCompare(b)));
    });

    it('should return empty array when no tags found', async () => {
      const tags = await service.parseAndMatchTags('Met Sarah at dinner');

      expect(tags).toHaveLength(0);
    });

    it('should handle entity service failure gracefully', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: false,
        error: 'Service down',
      });

      const tags = await service.parseAndMatchTags('Tag them #investor');

      expect(tags).toHaveLength(1);
      expect(tags[0].action).toBe('create-new');
    });

    it('should deduplicate hashtags', async () => {
      const tags = await service.parseAndMatchTags(
        '#investor is great #investor'
      );

      // Set deduplication — only unique names
      expect(tags).toHaveLength(1);
      expect(tags[0].name).toBe('investor');
    });
  });

  describe('extractForChat (Epic 38 close-out)', () => {
    const contactEntity = (first: string, last: string) => ({
      type: 'Contact',
      name: `${first} ${last}`,
      properties: { first_name: first, last_name: last },
      confidence: 0.9,
    });

    it('returns a batch outcome for multi-contact messages', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [contactEntity('Sarah', 'Chen'), contactEntity('Tom', 'Liu')],
      });

      const result = await service.extractForChat('Met Sarah Chen and Tom Liu');

      expect(result.success).toBe(true);
      expect(result.data?.kind).toBe('batch');
      if (result.data?.kind === 'batch') {
        expect(result.data.result.contacts).toHaveLength(2);
      }
    });

    it('returns a single outcome for one contact without tags/event', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [contactEntity('Sarah', 'Chen')],
      });

      const result = await service.extractForChat('Met Sarah Chen');

      expect(result.success).toBe(true);
      expect(result.data?.kind).toBe('single');
      if (result.data?.kind === 'single') {
        expect(result.data.result.action).toBe('create');
        expect(result.data.result.fields.first_name).toBe('Sarah');
      }
    });

    it('returns a batch outcome when tags are present even with one contact', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [contactEntity('Sarah', 'Chen')],
      });

      const result = await service.extractForChat('Met Sarah Chen #investor');

      expect(result.success).toBe(true);
      expect(result.data?.kind).toBe('batch');
    });

    it('returns a single clarify outcome when nothing is extracted', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.extractForChat('hello there');

      expect(result.success).toBe(true);
      expect(result.data?.kind).toBe('single');
      if (result.data?.kind === 'single') {
        expect(result.data.result.action).toBe('clarify');
      }
    });

    it('propagates extraction failure as success:false', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: false,
        error: 'model offline',
      });

      const result = await service.extractForChat('Met Sarah Chen');

      expect(result.success).toBe(false);
      expect(result.error).toContain('model offline');
    });
  });

  describe('parseEventTitle', () => {
    it('should parse "at X dinner" pattern', () => {
      const title = service.parseEventTitle(
        'Met Sarah at YC dinner with investors'
      );
      expect(title).toBe('YC dinner');
    });

    it('should parse "at the X event" pattern', () => {
      const title = service.parseEventTitle(
        'Met people at the startup event last night'
      );
      expect(title).toBe('startup event');
    });

    it('should parse "at X meeting" pattern', () => {
      const title = service.parseEventTitle('Met Bob at board meeting');
      expect(title).toBe('board meeting');
    });

    it('should return undefined when no event context found', () => {
      const title = service.parseEventTitle('Add John Doe as a contact');
      expect(title).toBeUndefined();
    });

    it('should parse "at X conference" pattern', () => {
      const title = service.parseEventTitle(
        'Met several people at TechCrunch conference'
      );
      expect(title).toBe('TechCrunch conference');
    });
  });
});
