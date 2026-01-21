/**
 * Intelligence Operations Performance Tests
 *
 * Measures performance of AI/LLM operations including entity extraction,
 * embedding generation, and deduplication analysis.
 *
 * Note: These tests use mocked AI services to avoid dependency on external models.
 * Real performance will vary based on model and hardware.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { IntelligenceService } from '../../src/services/kg/IntelligenceService';
import type { DatabaseService } from '../../src/types/services';
import {
  measurePerformance,
  measureAveragePerformance,
  extendExpect,
  formatPerformanceResult,
} from './utils/performance-matchers';
import { BenchmarkReporter } from './utils/benchmark-reporter';

extendExpect();

describe('Intelligence Operations Performance', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let searchService: SearchService;
  let relationshipService: RelationshipService;
  let intelligenceService: IntelligenceService;
  let reporter: BenchmarkReporter;

  // Mock AI services
  const mockTransformersService = {
    generateEmbedding: vi.fn().mockResolvedValue({
      success: true,
      data: new Float32Array(384).fill(0.5), // Mock 384-dim embedding
    }),
    extractEntitiesWithLLM: vi.fn().mockResolvedValue({
      success: true,
      data: [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          confidence: 0.95,
        },
      ],
    }),
    analyzeForDuplication: vi.fn().mockResolvedValue({
      success: true,
      data: {
        isDuplicate: false,
        confidence: 0.3,
        reasoning: 'Different entities',
      },
    }),
  };

  const mockHtmlParserService = {
    parseLinkedInProfile: vi.fn().mockResolvedValue({
      name: 'John Doe',
      headline: 'Software Engineer',
      location: 'San Francisco, CA',
      about: 'Experienced engineer...',
    }),
    cleanForLLM: vi.fn().mockImplementation((html: string) => {
      return html.replace(/<[^>]*>/g, ''); // Simple HTML strip
    }),
  };

  const mockValidatorService = {
    validateEntity: vi.fn().mockResolvedValue({
      valid: true,
      data: { type: 'Contact', properties: {} },
    }),
  };

  beforeAll(() => {
    reporter = new BenchmarkReporter();

    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Create KG schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT,
        encrypted_properties BLOB,
        valid_from DATETIME,
        valid_to DATETIME,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE INDEX idx_entities_type ON entities(type);

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        strength REAL,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        valid_from DATETIME,
        valid_to DATETIME,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE TABLE observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observed_at DATETIME NOT NULL,
        observation_type TEXT NOT NULL,
        observed_properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
    `);

    dbService = { db } as DatabaseService;
    entityService = new EntityService(dbService);
    searchService = new SearchService(dbService);
    relationshipService = new RelationshipService(dbService);

    // Initialize intelligence service with mocked AI services
    intelligenceService = new IntelligenceService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      mockTransformersService as any,
      mockHtmlParserService as any,
      mockValidatorService as any
    );
  });

  afterAll(() => {
    db.close();

    const jsonPath = reporter.saveReport();
    const htmlPath = reporter.generateHTMLReport();

    console.log(`\nPerformance reports saved:`);
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  HTML: ${htmlPath}`);

    reporter.printSummary();
  });

  beforeEach(() => {
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');

    // Reset mocks
    vi.clearAllMocks();
  });

  describe('Entity Extraction from HTML', () => {
    it('should extract entities from HTML < 2s', async () => {
      const linkedInHTML = `
        <html>
          <body>
            <div class="profile">
              <h1>John Doe</h1>
              <p class="headline">Senior Software Engineer at Acme Corp</p>
              <p class="location">San Francisco, CA</p>
              <div class="about">
                Experienced full-stack engineer with 10+ years...
              </div>
              <section class="experience">
                <div class="position">
                  <h3>Senior Software Engineer</h3>
                  <p>Acme Corp</p>
                  <p>2020 - Present</p>
                </div>
              </section>
            </div>
          </body>
        </html>
      `;

      const baseline = reporter.loadBaseline('intelligence-extract-html');

      const result = await measurePerformance(async () => {
        return await intelligenceService.extractEntities({
          html: linkedInHTML,
          url: 'https://linkedin.com/in/johndoe',
          parse_html: true,
          use_llm: true,
          entity_types: ['Contact', 'Company'],
        });
      });

      console.log(`  Extract from HTML: ${formatPerformanceResult(result)}`);

      // Note: This is mocked, real LLM extraction would be slower
      expect(result).toMeetPerformanceThreshold({
        maxDuration: 2000,
        maxMemoryMB: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Extract Entities from HTML',
        category: 'Intelligence Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 2000 },
        passed: result.duration <= 2000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('intelligence-extract-html', result);
    });
  });

  describe('Embedding Generation', () => {
    it('should generate embedding < 500ms', async () => {
      const text = 'John Doe is a software engineer at Acme Corp with 10 years of experience';

      const baseline = reporter.loadBaseline('intelligence-generate-embedding');

      const result = await measurePerformance(async () => {
        return await intelligenceService.generateEmbedding({ text });
      });

      console.log(`  Generate Embedding: ${formatPerformanceResult(result)}`);

      // Note: This is mocked, real embedding generation depends on model
      expect(result).toMeetPerformanceThreshold({
        maxDuration: 500,
        maxMemoryMB: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Generate Text Embedding',
        category: 'Intelligence Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 500 },
        passed: result.duration <= 500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('intelligence-generate-embedding', result);
    });

    it('should batch generate embeddings efficiently', async () => {
      // Generate 10 embeddings
      const texts = Array.from(
        { length: 10 },
        (_, i) => `Contact ${i} bio and information`
      );

      const baseline = reporter.loadBaseline('intelligence-batch-embeddings');

      const result = await measurePerformance(async () => {
        const embeddings = await Promise.all(
          texts.map((text) => intelligenceService.generateEmbedding({ text }))
        );
        return embeddings;
      });

      console.log(`  Batch Generate 10 Embeddings: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 2000,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Generate Embeddings',
        category: 'Intelligence Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 2000 },
        passed: result.duration <= 2000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('intelligence-batch-embeddings', result);
    });
  });

  describe('Deduplication Analysis', () => {
    beforeEach(async () => {
      // Create test entities with potential duplicates
      const entities = [
        {
          type: 'Contact' as const,
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
        {
          type: 'Contact' as const,
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'johndoe@example.com',
          },
        },
        {
          type: 'Contact' as const,
          data: {
            first_name: 'Jane',
            last_name: 'Smith',
            email: 'jane@example.com',
          },
        },
      ];

      await entityService.batchCreate(entities);
    });

    it('should analyze duplicates < 1s', async () => {
      const baseline = reporter.loadBaseline('intelligence-deduplicate');

      const result = await measurePerformance(async () => {
        return await intelligenceService.findDuplicateGroups({
          entity_type: 'Contact',
          similarity_threshold: 0.8,
          auto_merge: false,
        });
      });

      console.log(`  Deduplication Analysis: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1000,
        maxMemoryMB: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Deduplication Analysis',
        category: 'Intelligence Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1000 },
        passed: result.duration <= 1000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('intelligence-deduplicate', result);
    });
  });

  describe('Entity Enrichment', () => {
    it('should enrich entity with AI insights < 1s', async () => {
      // Create a contact entity
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Alice',
          last_name: 'Johnson',
          email: 'alice@example.com',
          bio: 'Software architect specializing in distributed systems',
        },
      });

      const baseline = reporter.loadBaseline('intelligence-enrich-entity');

      const result = await measurePerformance(async () => {
        // Enrich with embedding
        const embedding = await intelligenceService.generateEmbedding({
          text: `${contact.data!.name} ${contact.data!.properties.bio || ''}`,
        });

        // Update entity with embedding
        if (embedding.success && embedding.data) {
          const buffer = Buffer.from(embedding.data.buffer);
          await entityService.updateEntity({
            id: contact.data!.id,
            data: {
              embedding: buffer,
            },
          });
        }

        return embedding;
      });

      console.log(`  Enrich Entity: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1000,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Enrich Entity with AI',
        category: 'Intelligence Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1000 },
        passed: result.duration <= 1000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('intelligence-enrich-entity', result);
    });
  });

  describe('Relationship Inference', () => {
    beforeEach(async () => {
      // Create contact and company
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Smith' },
      });

      const company = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Tech Corp' },
      });

      // Create relationship
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });
    });

    it('should infer relationships < 500ms', async () => {
      const contacts = await entityService.getEntitiesByType('Contact', { limit: 1 });
      const contactId = contacts.data![0].id;

      const baseline = reporter.loadBaseline('intelligence-infer-relations');

      const result = await measurePerformance(async () => {
        return await intelligenceService.inferRelationships({
          entity_id: contactId,
          max_suggestions: 5,
          confidence_threshold: 0.7,
        });
      });

      console.log(`  Infer Relationships: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 500,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Infer Relationships',
        category: 'Intelligence Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 500 },
        passed: result.duration <= 500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('intelligence-infer-relations', result);
    });
  });
});
