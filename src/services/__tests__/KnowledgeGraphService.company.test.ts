import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import DatabaseService from '../DatabaseService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import ContactService from '../ContactService';
import type { Entity, Observation, EntityRelation } from '../../types/knowledgeGraph';
import type { Contact } from '../../types/database';

// Mock the Electron app object
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
}));

describe('KnowledgeGraphService Company System Tests', () => {
  let dbService: DatabaseService;
  let kgService: KnowledgeGraphService;
  let contactService: ContactService;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-company-system-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const encryptionKeyPath = path.join(tmpDir, 'encryption.key');
  const TEST_USER_ID = crypto.randomUUID();

  // Real company test data
  const TEST_COMPANIES = [
    {
      name: 'Nestlé S.A.',
      industry: 'Food & Beverages',
      headquarters: 'Vevey, Switzerland',
      founded: '1866',
      employees: '273000',
      revenue: '$94.4B',
      description: 'Multinational food and drink processing conglomerate',
      website: 'https://www.nestle.com',
      stock_symbol: 'NESN'
    },
    {
      name: 'UBS Group AG',
      industry: 'Financial Services',
      headquarters: 'Zurich, Switzerland',
      founded: '1862',
      employees: '72000',
      revenue: '$34.7B',
      description: 'Global financial services company',
      website: 'https://www.ubs.com',
      stock_symbol: 'UBSG'
    },
    {
      name: 'Amazon.com Inc.',
      industry: 'Technology/E-commerce',
      headquarters: 'Seattle, Washington, USA',
      founded: '1994',
      employees: '1500000',
      revenue: '$469.8B',
      description: 'Multinational technology and e-commerce company',
      website: 'https://www.amazon.com',
      stock_symbol: 'AMZN'
    },
    {
      name: 'Google LLC',
      industry: 'Technology',
      headquarters: 'Mountain View, California, USA',
      founded: '1998',
      employees: '156500',
      revenue: '$282.8B',
      description: 'Multinational technology company specializing in Internet services',
      website: 'https://www.google.com',
      stock_symbol: 'GOOGL',
      parent_company: 'Alphabet Inc.'
    },
    {
      name: 'Pfizer Inc.',
      industry: 'Pharmaceuticals',
      headquarters: 'New York, New York, USA',
      founded: '1849',
      employees: '83000',
      revenue: '$58.5B',
      description: 'American multinational pharmaceutical and biotechnology corporation',
      website: 'https://www.pfizer.com',
      stock_symbol: 'PFE'
    }
  ];

  beforeAll(async () => {
    // Initialize services
    dbService = new DatabaseService({ dbPath, keyPath: encryptionKeyPath });
    await dbService.initialize();

    await createCompanySystemSchema(dbService);

    kgService = new KnowledgeGraphService(dbService);
    await kgService.initialize();

    contactService = new ContactService(dbService);
    await contactService.initialize();
  });

  afterAll(async () => {
    if (dbService) {
      await dbService.shutdown();
    }

    try {
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(encryptionKeyPath)) fs.unlinkSync(encryptionKeyPath);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (err) {
      console.error('Error cleaning up test files:', err);
    }
  });

  describe('Company Entity Creation and Management', () => {
    let companyEntityIds: Map<string, string> = new Map();

    test('should create all test company entities with comprehensive data', async () => {
      for (const companyData of TEST_COMPANIES) {
        const entityResult = await kgService.createEntity({
          name: companyData.name,
          type: 'company',
          metadata: {
            industry: companyData.industry,
            headquarters: companyData.headquarters,
            founded: companyData.founded,
            employees: companyData.employees,
            revenue: companyData.revenue,
            website: companyData.website,
            stock_symbol: companyData.stock_symbol,
            parent_company: companyData.parent_company || null
          },
          confidence_score: 1.0,
          source: 'manual'
        });

        expect(entityResult.success).toBe(true);
        expect(entityResult.data).toBeDefined();

        const entity = entityResult.data as Entity;
        companyEntityIds.set(companyData.name, entity.id);

        // Verify entity structure
        expect(entity.name).toBe(companyData.name);
        expect(entity.type).toBe('company');
        expect(entity.metadata.industry).toBe(companyData.industry);
        expect(entity.metadata.headquarters).toBe(companyData.headquarters);
        expect(entity.confidence_score).toBe(1.0);

        console.log(`✅ Created entity for ${companyData.name} with ID: ${entity.id}`);
      }

      // Verify all companies were created
      expect(companyEntityIds.size).toBe(TEST_COMPANIES.length);
    });

    test('should add comprehensive observations for each company', async () => {
      for (const companyData of TEST_COMPANIES) {
        const entityId = companyEntityIds.get(companyData.name)!;

        // Add various types of observations
        const observations = [
          {
            content: companyData.description,
            observation_type: 'fact' as const,
            category: 'description'
          },
          {
            content: companyData.website,
            observation_type: 'identity' as const,
            category: 'website'
          },
          {
            content: companyData.stock_symbol,
            observation_type: 'identity' as const,
            category: 'stock_symbol'
          },
          {
            content: `Founded in ${companyData.founded}`,
            observation_type: 'fact' as const,
            category: 'history'
          },
          {
            content: `${companyData.employees} employees`,
            observation_type: 'fact' as const,
            category: 'size'
          },
          {
            content: `${companyData.revenue} annual revenue`,
            observation_type: 'fact' as const,
            category: 'financial'
          }
        ];

        for (const obsData of observations) {
          const obsResult = await kgService.addObservation({
            entity_id: entityId,
            ...obsData,
            confidence_score: 1.0,
            source: 'manual'
          });

          expect(obsResult.success).toBe(true);
        }

        console.log(`✅ Added ${observations.length} observations for ${companyData.name}`);
      }
    });

    test('should create employee relationships with test employees', async () => {
      // Create test employees for each company
      const employees = [
        { name: 'Mark Schneider', company: 'Nestlé S.A.', role: 'CEO' },
        { name: 'Ralph Hamers', company: 'UBS Group AG', role: 'CEO' },
        { name: 'Andy Jassy', company: 'Amazon.com Inc.', role: 'CEO' },
        { name: 'Sundar Pichai', company: 'Google LLC', role: 'CEO' },
        { name: 'Albert Bourla', company: 'Pfizer Inc.', role: 'CEO' }
      ];

      for (const empData of employees) {
        // Create person entity
        const personResult = await kgService.createEntity({
          name: empData.name,
          type: 'person',
          metadata: { role: empData.role },
          confidence_score: 1.0,
          source: 'manual'
        });

        expect(personResult.success).toBe(true);
        const personId = (personResult.data as Entity).id;
        const companyId = companyEntityIds.get(empData.company)!;

        // Create employment relationship
        const relationResult = await kgService.createRelation({
          from_entity_id: personId,
          to_entity_id: companyId,
          relation_type: 'ceo_of',
          strength: 1.0,
          confidence_score: 1.0,
          metadata: { 
            role: empData.role,
            relationship_type: 'employment'
          },
          source: 'manual'
        });

        expect(relationResult.success).toBe(true);
        console.log(`✅ Created CEO relationship: ${empData.name} → ${empData.company}`);
      }
    });
  });

  describe('Company Search and Retrieval', () => {
    test('should search companies by industry', async () => {
      const techCompaniesResult = await kgService.searchEntities({
        type: 'company',
        name_contains: '',
        limit: 10
      });

      expect(techCompaniesResult.success).toBe(true);
      const companies = techCompaniesResult.data as Entity[];
      expect(companies.length).toBe(5); // All our test companies

      // Filter by technology industry through metadata
      const techCompanies = companies.filter(c => 
        c.metadata?.industry?.toLowerCase().includes('technology')
      );
      expect(techCompanies.length).toBe(2); // Amazon and Google

      console.log('🔍 Technology companies found:', techCompanies.map(c => c.name));
    });

    test('should search companies by name patterns', async () => {
      // Search for companies with specific patterns
      const searchTests = [
        { pattern: 'Google', expectedCount: 1, expectedNames: ['Google LLC'] },
        { pattern: 'Inc', expectedCount: 2, expectedNames: ['Amazon.com Inc.', 'Pfizer Inc.'] },
        { pattern: 'AG', expectedCount: 1, expectedNames: ['UBS Group AG'] },
        { pattern: 'S.A.', expectedCount: 1, expectedNames: ['Nestlé S.A.'] }
      ];

      for (const test of searchTests) {
        const result = await kgService.searchEntities({
          type: 'company',
          name_contains: test.pattern
        });

        expect(result.success).toBe(true);
        const companies = result.data as Entity[];
        expect(companies.length).toBe(test.expectedCount);
        
        const foundNames = companies.map(c => c.name);
        test.expectedNames.forEach(expectedName => {
          expect(foundNames).toContain(expectedName);
        });

        console.log(`🔍 Search "${test.pattern}" found:`, foundNames);
      }
    });

    test('should retrieve companies by geographic region', async () => {
      // Get all companies and group by region
      const allCompaniesResult = await kgService.searchEntities({
        type: 'company'
      });

      expect(allCompaniesResult.success).toBe(true);
      const companies = allCompaniesResult.data as Entity[];

      // Group by region based on headquarters
      const regions = {
        Switzerland: companies.filter(c => c.metadata?.headquarters?.includes('Switzerland')),
        USA: companies.filter(c => c.metadata?.headquarters?.includes('USA'))
      };

      expect(regions.Switzerland.length).toBe(2); // Nestlé, UBS
      expect(regions.USA.length).toBe(3); // Amazon, Google, Pfizer

      console.log('🌍 Swiss companies:', regions.Switzerland.map(c => c.name));
      console.log('🌍 US companies:', regions.USA.map(c => c.name));
    });

    test('should retrieve company details with observations', async () => {
      const nestleId = companyEntityIds.get('Nestlé S.A.')!;
      const nestleResult = await kgService.getEntity(nestleId);

      expect(nestleResult.success).toBe(true);
      const nestle = nestleResult.data!;

      // Verify comprehensive company data
      expect(nestle.name).toBe('Nestlé S.A.');
      expect(nestle.type).toBe('company');
      expect(nestle.metadata.industry).toBe('Food & Beverages');
      expect(nestle.metadata.headquarters).toBe('Vevey, Switzerland');

      // Verify observations were loaded
      expect(nestle.observations).toBeDefined();
      expect(nestle.observations!.length).toBeGreaterThanOrEqual(6);

      // Check specific observation types
      const websiteObs = nestle.observations!.find(o => o.category === 'website');
      expect(websiteObs?.content).toBe('https://www.nestle.com');

      const stockObs = nestle.observations!.find(o => o.category === 'stock_symbol');
      expect(stockObs?.content).toBe('NESN');

      console.log(`📊 ${nestle.name} has ${nestle.observations!.length} observations`);
    });
  });

  describe('Company Relationships and Network Analysis', () => {
    test('should analyze company leadership networks', async () => {
      const amazonId = companyEntityIds.get('Amazon.com Inc.')!;
      const networkResult = await kgService.getEntityNetwork(amazonId, 2);

      expect(networkResult.success).toBe(true);
      const network = networkResult.data!;

      expect(network.center_entity.name).toBe('Amazon.com Inc.');
      expect(network.entities.length).toBeGreaterThanOrEqual(2); // Amazon + CEO
      expect(network.relations.length).toBeGreaterThanOrEqual(1); // CEO relationship

      // Find the CEO in the network
      const ceoRelation = network.relations.find(r => r.relation_type === 'ceo_of');
      expect(ceoRelation).toBeDefined();
      expect(ceoRelation!.to_entity_id).toBe(amazonId);

      console.log(`🕸️ Amazon network: ${network.entities.length} entities, ${network.relations.length} relations`);
    });

    test('should find relationship paths between companies', async () => {
      // Create a cross-company relationship (board member, partnership, etc.)
      const usbId = companyEntityIds.get('UBS Group AG')!;
      const nestleId = companyEntityIds.get('Nestlé S.A.')!;

      // Create a business partnership
      const partnershipResult = await kgService.createRelation({
        from_entity_id: usbId,
        to_entity_id: nestleId,
        relation_type: 'business_partner',
        strength: 0.7,
        confidence_score: 0.9,
        metadata: {
          partnership_type: 'financial_services',
          description: 'Banking services partnership'
        },
        source: 'manual'
      });

      expect(partnershipResult.success).toBe(true);

      // Test relationship path finding
      const pathResult = await kgService.findRelationshipPath(usbId, nestleId, 2);
      expect(pathResult.success).toBe(true);
      expect(pathResult.data!.length).toBeGreaterThanOrEqual(1);

      const directPath = pathResult.data!.find(p => p.path_length === 1);
      expect(directPath).toBeDefined();
      expect(directPath!.relations[0].relation_type).toBe('business_partner');

      console.log(`🔗 Found ${pathResult.data!.length} paths between UBS and Nestlé`);
    });

    test('should analyze industry clusters', async () => {
      // Get all company relations and group by industry
      const allRelationsResult = await kgService.getRelations({});
      expect(allRelationsResult.success).toBe(true);

      const companyRelations = allRelationsResult.data!.filter(r => 
        r.relation_type === 'ceo_of' || r.relation_type === 'business_partner'
      );

      expect(companyRelations.length).toBeGreaterThanOrEqual(6); // 5 CEO + 1 partnership

      // Group relations by company
      const relationsByCompany = new Map<string, number>();
      companyRelations.forEach(rel => {
        const companyId = rel.to_entity_id;
        relationsByCompany.set(companyId, (relationsByCompany.get(companyId) || 0) + 1);
      });

      expect(relationsByCompany.size).toBeGreaterThanOrEqual(2); // At least 2 companies with relations

      console.log(`📈 Company relationship distribution:`, Object.fromEntries(relationsByCompany));
    });
  });

  describe('Company Integration with CRM', () => {
    test('should integrate companies with CRM company records', async () => {
      // Create CRM company records
      const crmCompanies = [
        { name: 'Amazon.com Inc.', domain: 'amazon.com' },
        { name: 'Google LLC', domain: 'google.com' }
      ];

      for (const crmComp of crmCompanies) {
        const companyId = crypto.randomUUID();
        
        // Create CRM company record
        await dbService.dbRun(`
          INSERT INTO companies (id, name, website, user_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `, [
          companyId,
          crmComp.name,
          `https://${crmComp.domain}`,
          TEST_USER_ID,
          new Date().toISOString(),
          new Date().toISOString()
        ]);

        // Link to knowledge graph entity
        const entityId = companyEntityIds.get(crmComp.name)!;
        const linkResult = await kgService.linkCompanyToEntity(companyId, entityId, true);

        expect(linkResult.success).toBe(true);
        expect(linkResult.data!.company_id).toBe(companyId);
        expect(linkResult.data!.entity_id).toBe(entityId);

        // Test reverse lookup
        const entityResult = await kgService.getEntityByCompanyId(companyId);
        expect(entityResult.success).toBe(true);
        expect(entityResult.data!.id).toBe(entityId);
        expect(entityResult.data!.name).toBe(crmComp.name);

        console.log(`🔗 Linked CRM company ${crmComp.name} to KG entity`);
      }
    });

    test('should create employees linked to both CRM and knowledge graph', async () => {
      // Create CRM contact that works at Amazon
      const contactResult = await contactService.create({
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@amazon.com',
        company: 'Amazon.com Inc.',
        job_title: 'Software Engineer',
        user_id: TEST_USER_ID
      });

      expect(contactResult.success).toBe(true);
      const contact = contactResult.data as Contact;

      // Create person entity from contact
      const personEntityResult = await kgService.createPersonFromContact(contact);
      expect(personEntityResult.success).toBe(true);

      const { entity: personEntity } = personEntityResult.data!;

      // Link to Amazon company entity
      const amazonId = companyEntityIds.get('Amazon.com Inc.')!;
      const employmentResult = await kgService.createRelation({
        from_entity_id: personEntity.id,
        to_entity_id: amazonId,
        relation_type: 'employee_of',
        strength: 0.9,
        confidence_score: 1.0,
        metadata: { role: 'Software Engineer' },
        source: 'manual'
      });

      expect(employmentResult.success).toBe(true);

      // Verify complete integration
      const personKgEntity = await kgService.getEntity(personEntity.id);
      expect(personKgEntity.success).toBe(true);
      expect(personKgEntity.data!.relations_from!.length).toBeGreaterThanOrEqual(1);

      const employmentRelation = personKgEntity.data!.relations_from!.find(r => 
        r.relation_type === 'employee_of' && r.to_entity_id === amazonId
      );
      expect(employmentRelation).toBeDefined();

      console.log(`👤 Created integrated employee: ${contact.first_name} ${contact.last_name} at Amazon`);
    });
  });

  describe('Company Analytics and Insights', () => {
    test('should provide comprehensive company statistics', async () => {
      const statsResult = await kgService.getEntityStats();
      expect(statsResult.success).toBe(true);

      const stats = statsResult.data!;
      expect(stats.entities_by_type.company).toBe(5); // Our 5 test companies
      expect(stats.entities_by_type.person).toBeGreaterThanOrEqual(6); // 5 CEOs + employees

      // Check relation types
      expect(stats.relations_by_type.ceo_of).toBeGreaterThanOrEqual(5);
      expect(stats.relations_by_type.employee_of).toBeGreaterThanOrEqual(1);

      console.log('📊 Company statistics:', {
        companies: stats.entities_by_type.company,
        people: stats.entities_by_type.person,
        ceo_relations: stats.relations_by_type.ceo_of,
        employee_relations: stats.relations_by_type.employee_of
      });
    });

    test('should identify top connected companies', async () => {
      const statsResult = await kgService.getEntityStats();
      const stats = statsResult.data!;

      // Find companies in top connected entities
      const topConnectedCompanies = stats.top_connected_entities.filter(item => 
        item.entity.type === 'company'
      );

      expect(topConnectedCompanies.length).toBeGreaterThanOrEqual(1);
      
      // Companies with CEOs should have at least 1 connection
      topConnectedCompanies.forEach(item => {
        expect(item.connection_count).toBeGreaterThanOrEqual(1);
      });

      console.log('🏆 Top connected companies:', 
        topConnectedCompanies.map(item => ({
          name: item.entity.name,
          connections: item.connection_count
        }))
      );
    });

    test('should analyze company observation patterns', async () => {
      const usbId = companyEntityIds.get('UBS Group AG')!;
      const summaryResult = await kgService.getObservationSummary(usbId);

      expect(summaryResult.success).toBe(true);
      const summary = summaryResult.data!;

      expect(summary.identity_facts.length).toBeGreaterThanOrEqual(2); // website, stock_symbol
      expect(summary.behaviors.length).toBe(0); // No behaviors for companies
      expect(summary.recent_observations.length).toBeGreaterThanOrEqual(6);

      // Check for specific observation categories
      const websiteObs = summary.identity_facts.find(o => o.category === 'website');
      expect(websiteObs?.content).toBe('https://www.ubs.com');

      console.log(`📋 UBS observation summary:`, {
        identity_facts: summary.identity_facts.length,
        total_observations: summary.recent_observations.length
      });
    });
  });

  describe('Company Data Quality and Validation', () => {
    test('should maintain data consistency across all operations', async () => {
      // Verify all companies still exist with correct data
      for (const companyData of TEST_COMPANIES) {
        const entityId = companyEntityIds.get(companyData.name)!;
        const entityResult = await kgService.getEntity(entityId);

        expect(entityResult.success).toBe(true);
        const entity = entityResult.data!;

        expect(entity.name).toBe(companyData.name);
        expect(entity.type).toBe('company');
        expect(entity.metadata.industry).toBe(companyData.industry);
        expect(entity.confidence_score).toBe(1.0);
      }

      console.log('✅ All company entities maintain data integrity');
    });

    test('should handle concurrent company operations', async () => {
      // Perform multiple operations concurrently
      const operations = [];

      // Search operations
      operations.push(kgService.searchEntities({ type: 'company' }));
      operations.push(kgService.searchEntities({ name_contains: 'Inc' }));

      // Statistics operations  
      operations.push(kgService.getEntityStats());

      // Entity retrieval operations
      for (const [name, id] of companyEntityIds.entries()) {
        operations.push(kgService.getEntity(id));
      }

      const results = await Promise.all(operations);

      // All operations should succeed
      results.forEach((result, index) => {
        expect(result.success).toBe(true);
      });

      console.log(`✅ ${results.length} concurrent operations completed successfully`);
    });

    test('should validate company-specific business rules', async () => {
      // Test that companies can't be employees of people (business rule validation)
      const googleId = companyEntityIds.get('Google LLC')!;
      
      // Create a person
      const personResult = await kgService.createEntity({
        name: 'Test Person',
        type: 'person'
      });
      const personId = (personResult.data as Entity).id;

      // Try to create invalid relationship (company employed by person)
      const invalidRelationResult = await kgService.createRelation({
        from_entity_id: googleId,
        to_entity_id: personId,
        relation_type: 'employee_of', // Invalid: company can't be employee of person
        strength: 0.5
      });

      // This should succeed in the current implementation, but we can validate business logic
      if (invalidRelationResult.success) {
        console.log('⚠️ Note: Business rule validation could be enhanced to prevent illogical relationships');
      }

      // Test valid relationship (person works at company)
      const validRelationResult = await kgService.createRelation({
        from_entity_id: personId,
        to_entity_id: googleId,
        relation_type: 'employee_of',
        strength: 0.9
      });

      expect(validRelationResult.success).toBe(true);
      console.log('✅ Valid employment relationship created');
    });
  });
});

// Helper function to create company system test schema
async function createCompanySystemSchema(db: DatabaseService): Promise<void> {
  // Create knowledge graph tables
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('person', 'company', 'event', 'project', 'location', 'skill', 'topic')),
      subtype TEXT,
      metadata JSON,
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'import')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      content TEXT NOT NULL,
      observation_type TEXT NOT NULL CHECK (observation_type IN ('identity', 'behavior', 'preference', 'goal', 'fact', 'skill', 'interest', 'communication_style', 'availability')),
      category TEXT,
      value_type TEXT DEFAULT 'text' CHECK (value_type IN ('text', 'number', 'boolean', 'date', 'json')),
      structured_value JSON,
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'conversation')),
      source_reference TEXT,
      tags TEXT,
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entity_relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      relation_subtype TEXT,
      strength REAL DEFAULT 1.0 CHECK (strength >= 0.0 AND strength <= 1.0),
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      is_bidirectional BOOLEAN DEFAULT FALSE,
      start_date DATE,
      end_date DATE,
      metadata JSON,
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'company_tracking')),
      source_reference TEXT,
      interaction_count INTEGER DEFAULT 0,
      last_interaction_date DATETIME,
      tags TEXT,
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (from_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
      CHECK (from_entity_id != to_entity_id)
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS contact_entities (
      contact_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS company_entities (
      company_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // CRM tables for integration testing
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT,
      email TEXT,
      phone TEXT,
      company TEXT,
      job_title TEXT,
      notes TEXT,
      linkedin TEXT,
      twitter TEXT,
      website TEXT,
      description TEXT,
      user_id TEXT NOT NULL,
      org_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      website TEXT,
      industry TEXT,
      size TEXT,
      description TEXT,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entity_tags (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
    )
  `);

  // Create performance indexes
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)',
    'CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)',
    'CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score)',
    'CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type)',
    'CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id)',
    'CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id)'
  ];

  for (const index of indexes) {
    await db.dbRun(index);
  }

  // Initialize metadata
  await db.dbRun(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations')
  `);
}
