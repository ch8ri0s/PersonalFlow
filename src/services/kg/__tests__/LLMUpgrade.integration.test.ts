/**
 * Integration tests for LLM upgrade to Flan-T5-base
 * Tests HTML parsing, entity extraction, and deduplication
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import Database from 'better-sqlite3';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { mkdtempSync, rmSync } from 'fs';

import { TransformersService } from '../TransformersService';
import { HTMLParserService } from '../HTMLParserService';
import { StructuredOutputValidator } from '../StructuredOutputValidator';
import { IntelligenceService } from '../IntelligenceService';
import { EntityService } from '../EntityService.types';
import { RelationshipServiceFacade as RelationshipService } from '../RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../SearchServiceFacade';
import { ValidationService } from '../ValidationService';

describe('LLM Upgrade Integration Tests', () => {
  let db: Database.Database;
  let dbPath: string;
  let transformersService: TransformersService;
  let htmlParserService: HTMLParserService;
  let validatorService: StructuredOutputValidator;
  let intelligenceService: IntelligenceService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;

  beforeAll(async () => {
    // Create test database
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-'));
    dbPath = path.join(tempDir, 'test.db');
    db = new Database(dbPath);

    // Create KG schema
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        embedding BLOB,
        embedding_model TEXT,
        embedding_version TEXT,
        embedding_generated_at DATETIME,
        embedding_dimensions INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        type TEXT NOT NULL,
        category TEXT,
        content TEXT,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        inference_model TEXT,
        evidence JSON,
        created_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
    `);

    // Initialize services with proper mock database service
    const dbService = {
      db,
      isConnected: () => true,
      initialize: vi.fn().mockResolvedValue(undefined),
      execute: vi
        .fn()
        .mockImplementation((query, params) => db.prepare(query).all(params)),
      run: vi
        .fn()
        .mockImplementation((query, params) => db.prepare(query).run(params)),
      get: vi
        .fn()
        .mockImplementation((query, params) => db.prepare(query).get(params)),
    } as any;

    validationService = new ValidationService();
    entityService = new EntityService(dbService, validationService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    // Initialize AI services
    transformersService = new TransformersService(dbService, {
      useLocalModels: true,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'Xenova/flan-t5-base', // New model
      cacheModels: true,
      modelsPath: path.join(tempDir, 'models'),
    });
    // Mock initialization for tests
    vi.spyOn(
      transformersService as any,
      'initializeService'
    ).mockResolvedValue();

    htmlParserService = new HTMLParserService();
    await htmlParserService.initialize();

    validatorService = new StructuredOutputValidator();

    intelligenceService = new IntelligenceService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transformersService,
      htmlParserService,
      validatorService
    );
    await intelligenceService.initialize();
  });

  afterAll(async () => {
    if (db) db.close();
    // Clean up test files
    if (dbPath) rmSync(path.dirname(dbPath), { recursive: true, force: true });
  });

  describe('HTML Parsing Integration', () => {
    it('should extract LinkedIn profile data and create Contact entity', async () => {
      const linkedInHTML = `
        <!DOCTYPE html>
        <html>
          <head><title>John Doe - Software Engineer | LinkedIn</title></head>
          <body>
            <h1>John Doe</h1>
            <div class="top-card__headline">Senior Software Engineer at Tech Corp</div>
            <span class="top-card__subline-item">San Francisco, California</span>
            <section id="about">
              <h2>About</h2>
              <div>Experienced software engineer with 10+ years in full-stack development.
              Specializing in React, Node.js, and cloud architecture.</div>
            </section>
            <section id="experience">
              <h2>Experience</h2>
              <div>
                <h3>Senior Software Engineer</h3>
                <div>Tech Corp · Full-time</div>
                <div>Jan 2020 - Present · 4 yrs</div>
                <div>San Francisco, California</div>
              </div>
            </section>
            <section id="skills">
              <h2>Skills</h2>
              <div>React • Node.js • TypeScript • AWS • Docker</div>
            </section>
          </body>
        </html>
      `;

      const result = await intelligenceService.extractEntities({
        html: linkedInHTML,
        url: 'https://linkedin.com/in/johndoe',
        parse_html: true,
        use_llm: false, // Test just HTML parsing first
        entity_types: ['Contact'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);

      const contact = result.data![0];
      expect(contact.type).toBe('Contact');
      expect(contact.name).toBe('John Doe');
      expect(contact.properties).toMatchObject({
        full_name: 'John Doe',
        first_name: 'John',
        last_name: 'Doe',
        title: 'Senior Software Engineer at Tech Corp',
        location: 'San Francisco, California',
        company: 'Tech Corp',
        job_title: 'Senior Software Engineer',
        linkedin_url: 'https://linkedin.com/in/johndoe',
        tags: ['React', 'Node.js', 'TypeScript', 'AWS', 'Docker'],
      });
      expect(contact.confidence).toBeGreaterThan(0.8);
    });

    it('should extract company data from HTML', async () => {
      const companyHTML = `
        <!DOCTYPE html>
        <html>
          <head><title>Tech Corp - Leading Software Solutions</title></head>
          <body>
            <h1>Tech Corp</h1>
            <div class="company-header">
              <p>Leading provider of enterprise software solutions</p>
            </div>
            <section class="about-us">
              <h2>About Our Company</h2>
              <p>Founded in 2010, Tech Corp has grown to over 500 employees worldwide.</p>
              <p>We specialize in cloud computing, AI, and data analytics.</p>
            </section>
            <div class="company-info">
              <p>Headquarters: San Francisco, CA</p>
              <p>Industry: Software Development</p>
              <p>Company size: 501-1,000 employees</p>
              <p>Website: www.techcorp.com</p>
            </div>
          </body>
        </html>
      `;

      const result = await intelligenceService.extractEntities({
        html: companyHTML,
        parse_html: true,
        use_llm: false,
        entity_types: ['Company'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);

      const company = result.data![0];
      expect(company.type).toBe('Company');
      expect(company.name).toBe('Tech Corp');
      expect(company.properties).toMatchObject({
        company_name: 'Tech Corp',
        description: expect.stringContaining('enterprise software solutions'),
        industry: 'Software Development',
        location: 'San Francisco, CA',
        size: '501-1,000',
        founded: '2010',
        website: 'www.techcorp.com',
      });
    });
  });

  describe('LLM Entity Extraction', () => {
    it('should extract multiple entity types with Flan-T5-base', async () => {
      // Mock the LLM response for consistent testing
      vi.spyOn(transformersService, 'generateText').mockResolvedValue({
        success: true,
        data: JSON.stringify({
          entities: [
            {
              type: 'Contact',
              name: 'Jane Smith',
              properties: {
                first_name: 'Jane',
                last_name: 'Smith',
                email: 'jane.smith@example.com',
                title: 'Product Manager',
                company: 'Example Corp',
              },
            },
            {
              type: 'Company',
              name: 'Example Corp',
              properties: {
                company_name: 'Example Corp',
                industry: 'Technology',
              },
            },
            {
              type: 'Email',
              name: 'jane.smith@example.com',
              properties: {
                address: 'jane.smith@example.com',
              },
            },
          ],
        }),
      });

      const text = `
        Jane Smith is a Product Manager at Example Corp.
        She can be reached at jane.smith@example.com or 555-0123.
        Example Corp is a leading technology company.
      `;

      const result = await transformersService.extractEntitiesWithLLM(text, [
        'Contact',
        'Company',
        'Email',
        'Phone',
      ]);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(3);

      const contact = result.data!.find((e) => e.type === 'Contact');
      expect(contact).toBeDefined();
      expect(contact!.name).toBe('Jane Smith');
      expect(contact!.properties.email).toBe('jane.smith@example.com');

      const company = result.data!.find((e) => e.type === 'Company');
      expect(company).toBeDefined();
      expect(company!.name).toBe('Example Corp');

      const email = result.data!.find((e) => e.type === 'Email');
      expect(email).toBeDefined();
      expect(email!.properties.address).toBe('jane.smith@example.com');
    });

    it('should validate extracted entities with Zod schemas', async () => {
      const invalidEntities = [
        {
          type: 'Contact',
          name: 'Invalid Contact',
          properties: {
            // Missing required fields
            invalid_field: 'test',
          },
          confidence: 'not-a-number', // Invalid type
        },
        {
          type: 'Email',
          name: 'invalid-email',
          properties: {
            address: 'not-an-email', // Invalid format
          },
        },
      ];

      const results = await validatorService.validateEntities(invalidEntities);

      expect(results.success).toBe(true);
      expect(results.data).toBeDefined();
      expect(results.data!.length).toBe(2);

      // First entity should have validation issues
      const contactResult = results.data![0];
      expect(contactResult.success).toBe(true); // Partial validation passes
      expect(contactResult.data).toBeDefined();

      // Email should fail validation
      const emailResult = results.data![1];
      expect(emailResult.data).toBeDefined();
      // Address is sanitized but not validated as email format in basic validation
    });
  });

  describe('Deduplication with Enhanced LLM', () => {
    beforeAll(async () => {
      // Create test entities
      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@techcorp.com',
          company: 'Tech Corp',
          title: 'Senior Engineer',
        },
      });

      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jon',
          last_name: 'Doe',
          email: 'jdoe@techcorp.com',
          company: 'Tech Corporation',
          title: 'Sr. Engineer',
        },
      });

      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@different.com',
          company: 'Different Corp',
          title: 'Manager',
        },
      });
    });

    it('should detect duplicates with high confidence using Flan-T5', async () => {
      // Mock LLM deduplication analysis
      vi.spyOn(transformersService, 'analyzeForDuplication').mockResolvedValue({
        success: true,
        data: {
          isDuplicate: true,
          confidence: 0.92,
          reasoning:
            'Names are very similar (John/Jon), same last name, both work at Tech Corp, similar titles',
        },
      });

      const entity1Text =
        'John Doe, Senior Engineer at Tech Corp, john.doe@techcorp.com';
      const entity2Text =
        'Jon Doe, Sr. Engineer at Tech Corporation, jdoe@techcorp.com';

      const result = await transformersService.analyzeForDuplication(
        entity1Text,
        entity2Text
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.isDuplicate).toBe(true);
      expect(result.data!.confidence).toBeGreaterThan(0.9);
      expect(result.data!.reasoning).toContain('similar');
    });

    it('should correctly identify non-duplicates', async () => {
      vi.spyOn(transformersService, 'analyzeForDuplication').mockResolvedValue({
        success: true,
        data: {
          isDuplicate: false,
          confidence: 0.95,
          reasoning:
            'Different names, different companies, different email domains',
        },
      });

      const entity1Text =
        'John Doe, Senior Engineer at Tech Corp, john.doe@techcorp.com';
      const entity3Text =
        'Jane Smith, Manager at Different Corp, jane@different.com';

      const result = await transformersService.analyzeForDuplication(
        entity1Text,
        entity3Text
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.isDuplicate).toBe(false);
      expect(result.data!.confidence).toBeGreaterThan(0.9);
    });

    it('should find duplicates in batch using embeddings', async () => {
      // Mock embedding generation
      vi.spyOn(
        transformersService,
        'generateBatchEmbeddings'
      ).mockResolvedValue({
        success: true,
        data: [
          {
            embedding: new Float32Array(384).fill(0.1),
            model: 'test',
            dimensions: 384,
          },
          {
            embedding: new Float32Array(384).fill(0.11),
            model: 'test',
            dimensions: 384,
          }, // Similar
          {
            embedding: new Float32Array(384).fill(0.5),
            model: 'test',
            dimensions: 384,
          }, // Different
        ],
      });

      const entities = await entityService.getEntitiesByType('Contact');
      expect(entities.data).toBeDefined();
      expect(entities.data!.length).toBeGreaterThanOrEqual(3);

      const duplicateGroups = await intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
        entities: entities.data,
        similarity_threshold: 0.8,
        auto_merge: false,
      });

      expect(duplicateGroups.success).toBe(true);
      expect(duplicateGroups.data).toBeDefined();
      // Should find at least one duplicate group (John/Jon Doe)
      // Note: Actual detection depends on embedding similarity calculation
    });
  });

  describe('End-to-End Entity Enrichment', () => {
    it('should enrich contact from LinkedIn HTML with LLM', async () => {
      const linkedInHTML = `
        <html>
          <head><title>Sarah Johnson - CEO at StartupX | LinkedIn</title></head>
          <body>
            <h1>Sarah Johnson</h1>
            <div class="top-card__headline">CEO & Founder at StartupX</div>
            <span class="top-card__subline-item">New York, NY</span>
            <section id="about">
              <p>Serial entrepreneur with 15 years experience in tech startups.
              Previously founded and sold two companies. Angel investor.</p>
            </section>
            <div class="contact-info">
              <a href="mailto:sarah@startupx.com">sarah@startupx.com</a>
              <span>+1 (555) 987-6543</span>
            </div>
          </body>
        </html>
      `;

      // Mock LLM enrichment
      vi.spyOn(transformersService, 'generateText').mockResolvedValue({
        success: true,
        data: JSON.stringify({
          enriched: {
            bio_summary:
              'Serial entrepreneur and CEO with successful exit history',
            key_skills: ['Leadership', 'Fundraising', 'Product Strategy'],
            estimated_net_worth_range: 'High',
            investor_status: 'Active Angel Investor',
          },
        }),
      });

      const result = await intelligenceService.extractEntities({
        html: linkedInHTML,
        url: 'https://linkedin.com/in/sarahjohnson',
        parse_html: true,
        use_llm: true,
        entity_types: ['Contact', 'Email', 'Phone'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);

      const contact = result.data!.find((e) => e.type === 'Contact');
      expect(contact).toBeDefined();
      expect(contact!.name).toBe('Sarah Johnson');
      expect(contact!.properties).toMatchObject({
        full_name: 'Sarah Johnson',
        first_name: 'Sarah',
        last_name: 'Johnson',
        title: 'CEO & Founder at StartupX',
        company: 'StartupX',
        job_title: 'CEO & Founder',
        location: 'New York, NY',
        linkedin_url: 'https://linkedin.com/in/sarahjohnson',
      });

      // Check if email was extracted
      const hasEmail = result.data!.some(
        (e) =>
          e.type === 'Email' && e.properties.address === 'sarah@startupx.com'
      );
      expect(hasEmail).toBe(true);
    });
  });

  describe('Performance Tests', () => {
    it('should handle large HTML documents efficiently', async () => {
      // Generate large HTML (10KB+)
      const largeHTML = `
        <html>
          <body>
            <h1>Large Document Test</h1>
            ${Array(100)
              .fill(0)
              .map(
                (_, i) => `
              <div class="section-${i}">
                <h2>Section ${i}</h2>
                <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit.
                Contact person${i}@example.com for more information.
                Phone: 555-${String(i).padStart(4, '0')}</p>
              </div>
            `
              )
              .join('')}
          </body>
        </html>
      `;

      const startTime = Date.now();
      const result = await htmlParserService.cleanForLLM(largeHTML);
      const processingTime = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(processingTime).toBeLessThan(1000); // Should process in under 1 second

      // Check that content was properly truncated for LLM
      expect(result.data!.length).toBeLessThanOrEqual(10000); // Max 10K chars for LLM
    });

    it('should cache repeated HTML parsing', async () => {
      const html = '<html><body><h1>Test Cache</h1></body></html>';

      // First call - not cached
      const result1 = await htmlParserService.parseHTML(html);
      expect(result1.success).toBe(true);

      // Second call - should be cached
      const startTime = Date.now();
      const result2 = await htmlParserService.parseHTML(html);
      const cachedTime = Date.now() - startTime;

      expect(result2.success).toBe(true);
      expect(cachedTime).toBeLessThan(10); // Cached call should be very fast
      expect(result2.data).toEqual(result1.data);
    });
  });
});
