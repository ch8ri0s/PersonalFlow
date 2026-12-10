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

describe('ChatExtractionService', () => {
  let service: ChatExtractionService;
  let mockIntelligenceService: {
    extractEntities: ReturnType<typeof vi.fn>;
  };
  let mockSearchService: {
    findDuplicates: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockIntelligenceService = {
      extractEntities: vi.fn(),
    };
    mockSearchService = {
      findDuplicates: vi.fn(),
    };
    service = new ChatExtractionService({
      intelligenceService: mockIntelligenceService,
      searchService: mockSearchService,
    });
  });

  describe('extractFromMessage', () => {
    it('should return create action when contact is extracted and no duplicate found', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'John Doe',
            properties: { first_name: 'John', last_name: 'Doe' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.extractFromMessage(
        'Add John Doe as a contact'
      );

      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('create');
      expect(result.data?.fields.first_name).toBe('John');
      expect(result.data?.fields.last_name).toBe('Doe');
      expect(result.data?.suggestion_id).toBeDefined();
    });

    it('should return link action when a high-confidence duplicate is found', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Jane Smith',
            properties: { first_name: 'Jane', last_name: 'Smith' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: { id: 'existing-entity-123' },
            similarity: 0.95,
          },
        ],
      });

      const result = await service.extractFromMessage(
        'Add Jane Smith as a contact'
      );

      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('link');
      expect(result.data?.existing_entity_id).toBe('existing-entity-123');
      expect(result.data?.fields.first_name).toBe('Jane');
      expect(result.data?.fields.last_name).toBe('Smith');
    });

    it('should return create action when duplicate confidence is below threshold', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Bob Jones',
            properties: { first_name: 'Bob', last_name: 'Jones' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: { id: 'some-entity-456' },
            similarity: 0.5,
          },
        ],
      });

      const result = await service.extractFromMessage(
        'Add Bob Jones as a contact'
      );

      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('create');
      expect(result.data?.existing_entity_id).toBeUndefined();
    });

    it('should return clarify action when no entities are extracted', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.extractFromMessage('hello there');

      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('clarify');
      expect(result.data?.clarification_prompt).toBeDefined();
      expect(result.data?.clarification_prompt).toContain('name');
    });

    // Story 38.5 follow-up: when the user types just a bare proper
    // name (no trigger phrase, no email) and the model misses it, fall
    // back to a synthesized Contact create suggestion instead of the
    // confusing "I could not extract enough information" clarify path.
    describe('bare-name fallback', () => {
      beforeEach(() => {
        // Empty extraction from the model — fallback is what's under test.
        mockIntelligenceService.extractEntities.mockResolvedValue({
          success: true,
          data: [],
        });
        mockSearchService.findDuplicates.mockResolvedValue({
          success: true,
          data: [],
        });
      });

      it('synthesizes a Contact for "Philippe Schaer"', async () => {
        const result = await service.extractFromMessage('Philippe Schaer');
        expect(result.success).toBe(true);
        expect(result.data?.action).toBe('create');
        expect(result.data?.fields.first_name).toBe('Philippe');
        expect(result.data?.fields.last_name).toBe('Schaer');
      });

      it('handles single-token names', async () => {
        const result = await service.extractFromMessage('Madonna');
        expect(result.data?.action).toBe('create');
        expect(result.data?.fields.first_name).toBe('Madonna');
        expect(result.data?.fields.last_name).toBeUndefined();
      });

      it('joins multi-word last names', async () => {
        const result = await service.extractFromMessage(
          'Jean-Pierre Van Damme'
        );
        expect(result.data?.action).toBe('create');
        expect(result.data?.fields.first_name).toBe('Jean-Pierre');
        expect(result.data?.fields.last_name).toBe('Van Damme');
      });

      it('rejects sentences (still clarifies)', async () => {
        const result = await service.extractFromMessage('hello there');
        expect(result.data?.action).toBe('clarify');
      });

      it('rejects messages with trailing punctuation', async () => {
        const result = await service.extractFromMessage('Philippe Schaer.');
        expect(result.data?.action).toBe('clarify');
      });

      it('rejects more than 4 tokens', async () => {
        const result = await service.extractFromMessage(
          'Alice Bob Carol Dave Eve'
        );
        expect(result.data?.action).toBe('clarify');
      });
    });

    it('should return success:false when extraction fails (P-10)', async () => {
      // P-10: service errors (LLM down, timeout) must be distinguishable
      // from "insufficient info in user message". Failures surface as
      // success:false + error so the UI can show a real error state
      // instead of a misleading clarify prompt.
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: false,
        error: 'Extraction model not loaded',
      });

      const result = await service.extractFromMessage(
        'Add someone to contacts'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Extraction model not loaded');
    });

    it('should merge email entity into fields', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Alice Johnson',
            properties: { first_name: 'Alice', last_name: 'Johnson' },
            confidence: 0.85,
          },
          {
            type: 'Email',
            name: 'alice@example.com',
            properties: { address: 'alice@example.com' },
            confidence: 0.95,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.extractFromMessage(
        'Add Alice Johnson alice@example.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.fields.first_name).toBe('Alice');
      expect(result.data?.fields.email).toBe('alice@example.com');
    });

    it('should merge phone entity into fields', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Tom Lee',
            properties: { first_name: 'Tom', last_name: 'Lee' },
            confidence: 0.85,
          },
          {
            type: 'Phone',
            name: '555-1234',
            properties: { number: '5551234' },
            confidence: 0.85,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.extractFromMessage(
        'Add Tom Lee phone 555-1234'
      );

      expect(result.success).toBe(true);
      expect(result.data?.fields.phone).toBe('5551234');
    });

    it('should merge company entity into fields', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Sam Park',
            properties: { first_name: 'Sam', last_name: 'Park' },
            confidence: 0.85,
          },
          {
            type: 'Company',
            name: 'Acme Corp',
            properties: { company_name: 'Acme Corp' },
            confidence: 0.75,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.extractFromMessage(
        'Add Sam Park from Acme Corp'
      );

      expect(result.success).toBe(true);
      expect(result.data?.fields.company).toBe('Acme Corp');
    });

    it('should return error result on unexpected exception', async () => {
      mockIntelligenceService.extractEntities.mockRejectedValue(
        new Error('Service crashed')
      );

      const result = await service.extractFromMessage('something');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Service crashed');
    });

    it('should fail fast on duplicate-search failure (no silent duplicate creation)', async () => {
      // Previously the service silently degraded "search failed" to
      // "no duplicate → create" — a transient search outage would
      // then spawn duplicate Contact entities. Epic 38 review finding
      // #11 (HIGH) required this to surface instead.
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Grace Kim',
            properties: { first_name: 'Grace', last_name: 'Kim' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: false,
        error: 'Search unavailable',
      });

      const result = await service.extractFromMessage(
        'Add Grace Kim as a contact'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Duplicate check failed');
      expect(result.error).toContain('Search unavailable');
    });

    it('should fail fast when duplicate search throws', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Henry Smith',
            properties: { first_name: 'Henry', last_name: 'Smith' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockRejectedValue(
        new Error('network timeout')
      );

      const result = await service.extractFromMessage('Add Henry Smith');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Duplicate check failed');
    });

    it('should return clarify when extraction returns only non-identifying entities', async () => {
      // e.g., only a Company with no contact name or email
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Company',
            name: 'SomeCo',
            properties: { company_name: 'SomeCo' },
            confidence: 0.7,
          },
        ],
      });

      const result = await service.extractFromMessage('Tell me about SomeCo');

      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('clarify');
    });

    it('falls back to the score field when similarity is missing', async () => {
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Lara Croft',
            properties: { first_name: 'Lara', last_name: 'Croft' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: { id: 'alt-entity-789' },
            // Epic 38 review finding #24 (adapted): hits must carry
            // `similarity` or `score`; `score` alone still qualifies.
            score: 0.9,
          },
        ],
      });

      const result = await service.extractFromMessage('Add Lara Croft');

      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('link');
      expect(result.data?.existing_entity_id).toBe('alt-entity-789');
    });

    it('skips dedup (returns create) when the duplicate hit lacks a score', async () => {
      // Finding #24: if the search backend returned `confidence` but
      // not `score`, the old code used either as dedup basis. New
      // behaviour is to treat missing-score as "can't dedup safely"
      // and route to create. Test the legacy-only-confidence shape.
      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'Legacy Hit',
            properties: { first_name: 'Legacy', last_name: 'Hit' },
            confidence: 0.9,
          },
        ],
      });
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: { id: 'legacy-entity' },
            confidence: 0.99, // neither similarity nor score
          },
        ],
      });

      const result = await service.extractFromMessage('Add Legacy Hit');
      expect(result.success).toBe(true);
      expect(result.data?.action).toBe('create');
    });
  });
});

describe('ChatExtractionService — local AI readiness (Story 91.7)', () => {
  function build(ready: () => Promise<boolean>) {
    const intelligenceService = {
      extractEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
    const llmRegistry = {
      generateObject: vi.fn(),
      generateText: vi.fn(),
      classifySender: vi.fn(),
    };
    const service = new ChatExtractionService({
      intelligenceService,
      searchService: { findDuplicates: vi.fn() },
      llmRegistry: llmRegistry as any,
      readiness: { isGenerationReady: ready },
    });
    return { service, intelligenceService, llmRegistry };
  }

  it('not ready: skips the port, falls through to heuristic extraction and asks to clarify', async () => {
    const { service, intelligenceService, llmRegistry } = build(
      async () => false
    );
    const result = await service.extractFromMessage(
      'some pasted notes without a clear contact'
    );
    expect(llmRegistry.generateObject).not.toHaveBeenCalled();
    expect(intelligenceService.extractEntities).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
    expect(result.data?.action).toBe('clarify');
  });

  it('ready: chat extraction goes through the port with task extraction', async () => {
    const { service, llmRegistry } = build(async () => true);
    llmRegistry.generateObject.mockResolvedValue({ output: { entities: [] } });
    await service.extractFromMessage('Met John Doe from Acme yesterday');
    expect(llmRegistry.generateObject).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'extraction' })
    );
  });
});
