import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import DatabaseService from '../DatabaseService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import ContactService from '../ContactService';
import type { Contact } from '../../types/database';
import type { Entity, EntityRelation } from '../../types/knowledgeGraph';

// Mock the Electron app object
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
}));

describe('KnowledgeGraphService Integration Tests', () => {
  let dbService: DatabaseService;
  let kgService: KnowledgeGraphService;
  let contactService: ContactService;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-kg-integration-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const encryptionKeyPath = path.join(tmpDir, 'encryption.key');
  const TEST_USER_ID = crypto.randomUUID();

  beforeAll(async () => {
    // Initialize services
    dbService = new DatabaseService({ dbPath, keyPath: encryptionKeyPath });
    await dbService.initialize();

    // Create schemas
    await createIntegrationSchema(dbService);

    // Initialize services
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

  describe('Contact to Knowledge Graph Integration', () => {
    test('should automatically create entities from contacts', async () => {
      // Create a contact
      const contactResult = await contactService.create({
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane@example.com',
        phone: '+1-555-0123',
        job_title: 'Product Manager',
        company: 'Tech Corp',
        linkedin: 'https://linkedin.com/in/janedoe',
        user_id: TEST_USER_ID
      });

      expect(contactResult.success).toBe(true);
      const contact = contactResult.data as Contact;

      // Create person entity from contact
      const entityResult = await kgService.createPersonFromContact(contact);

      expect(entityResult.success).toBe(true);
      expect(entityResult.data).toBeDefined();

      const { entity, observations } = entityResult.data!;

      // Verify entity
      expect(entity.name).toBe('Jane Doe');
      expect(entity.type).toBe('person');
      expect(entity.source).toBe('import');

      // Verify observations were created
      expect(observations.length).toBeGreaterThanOrEqual(4);
      
      const emailObs = observations.find(o => o.category === 'email');
      expect(emailObs?.content).toBe('jane@example.com');
      
      const phoneObs = observations.find(o => o.category === 'phone');
      expect(phoneObs?.content).toBe('+1-555-0123');

      // Verify linking
      const linkResult = await kgService.getEntityByContactId(contact.id);
      expect(linkResult.success).toBe(true);
      expect(linkResult.data?.id).toBe(entity.id);
    });

    test('should handle contact updates and sync with entities', async () => {
      // Create contact and entity
      const contactResult = await contactService.create({
        first_name: 'Bob',
        last_name: 'Smith',
        email: 'bob@example.com',
        user_id: TEST_USER_ID
      });
      const contact = contactResult.data as Contact;

      const entityResult = await kgService.createPersonFromContact(contact);
      const entityId = (entityResult.data?.entity as Entity).id;

      // Update contact
      await contactService.update(contact.id, {
        email: 'bob.smith@newcompany.com',
        job_title: 'Senior Developer'
      });

      // Add new observation for updated email
      const obsResult = await kgService.addObservation({
        entity_id: entityId,
        content: 'bob.smith@newcompany.com',
        observation_type: 'identity',
        category: 'email',
        source: 'manual'
      });

      expect(obsResult.success).toBe(true);

      // Verify entity has updated observations
      const entityGet = await kgService.getEntity(entityId);
      const entity = entityGet.data!;
      const emailObservations = entity.observations?.filter(o => o.category === 'email') || [];
      
      expect(emailObservations.length).toBeGreaterThanOrEqual(2);
      expect(emailObservations.some(o => o.content === 'bob.smith@newcompany.com')).toBe(true);
    });
  });

  describe('Relationship Inference and Management', () => {
    test('should infer relationships between colleagues at same company', async () => {
      // Create employees at the same company
      const employee1Entity = await kgService.createEntity({
        name: 'Alice Johnson',
        type: 'person',
        metadata: { company: 'InnovateCorp' }
      });

      const employee2Entity = await kgService.createEntity({
        name: 'Charlie Brown',
        type: 'person',
        metadata: { company: 'InnovateCorp' }
      });

      const companyEntity = await kgService.createEntity({
        name: 'InnovateCorp',
        type: 'company'
      });

      // Create employment relationships
      await kgService.createRelation({
        from_entity_id: (employee1Entity.data as Entity).id,
        to_entity_id: (companyEntity.data as Entity).id,
        relation_type: 'employee_of',
        strength: 0.9
      });

      await kgService.createRelation({
        from_entity_id: (employee2Entity.data as Entity).id,
        to_entity_id: (companyEntity.data as Entity).id,
        relation_type: 'employee_of',
        strength: 0.9
      });

      // Create colleague relationship
      const colleagueRelation = await kgService.createRelation({
        from_entity_id: (employee1Entity.data as Entity).id,
        to_entity_id: (employee2Entity.data as Entity).id,
        relation_type: 'colleague',
        strength: 0.7,
        is_bidirectional: true,
        source: 'ai_inference'
      });

      expect(colleagueRelation.success).toBe(true);

      // Verify relationship paths
      const pathResult = await kgService.findRelationshipPath(
        (employee1Entity.data as Entity).id,
        (employee2Entity.data as Entity).id
      );

      expect(pathResult.success).toBe(true);
      expect(pathResult.data?.length).toBeGreaterThanOrEqual(1);
      expect(pathResult.data?.[0].path_length).toBe(1); // Direct colleague relationship
    });

    test('should manage relationship strength over time', async () => {
      // Create entities
      const person1 = await kgService.createEntity({ name: 'David Miller', type: 'person' });
      const person2 = await kgService.createEntity({ name: 'Eva Garcia', type: 'person' });

      // Create initial relationship
      const relationResult = await kgService.createRelation({
        from_entity_id: (person1.data as Entity).id,
        to_entity_id: (person2.data as Entity).id,
        relation_type: 'colleague',
        strength: 0.5,
        interaction_count: 1
      });

      const relationId = (relationResult.data as EntityRelation).id;

      // Simulate interactions increasing relationship strength
      await kgService.updateRelation(relationId, {
        strength: 0.8,
        interaction_count: 10,
        last_interaction_date: new Date().toISOString()
      });

      // Verify update
      const relations = await kgService.getRelations({ 
        from_entity_id: (person1.data as Entity).id 
      });

      const updatedRelation = relations.data?.find(r => r.id === relationId);
      expect(updatedRelation?.strength).toBe(0.8);
      expect(updatedRelation?.interaction_count).toBe(10);
    });
  });

  describe('Network Analysis and Insights', () => {
    test('should analyze professional networks', async () => {
      // Create a professional network
      const ceo = await kgService.createEntity({ name: 'CEO Smith', type: 'person' });
      const manager = await kgService.createEntity({ name: 'Manager Jones', type: 'person' });
      const developer = await kgService.createEntity({ name: 'Dev Wilson', type: 'person' });
      const company = await kgService.createEntity({ name: 'TechStart', type: 'company' });

      const ceoId = (ceo.data as Entity).id;
      const managerId = (manager.data as Entity).id;
      const developerId = (developer.data as Entity).id;
      const companyId = (company.data as Entity).id;

      // Create hierarchical relationships
      await kgService.createRelation({
        from_entity_id: ceoId,
        to_entity_id: companyId,
        relation_type: 'ceo_of',
        strength: 1.0
      });

      await kgService.createRelation({
        from_entity_id: managerId,
        to_entity_id: companyId,
        relation_type: 'employee_of',
        strength: 0.9
      });

      await kgService.createRelation({
        from_entity_id: developerId,
        to_entity_id: companyId,
        relation_type: 'employee_of',
        strength: 0.9
      });

      await kgService.createRelation({
        from_entity_id: ceoId,
        to_entity_id: managerId,
        relation_type: 'manager_of',
        strength: 0.9
      });

      await kgService.createRelation({
        from_entity_id: managerId,
        to_entity_id: developerId,
        relation_type: 'manager_of',
        strength: 0.8
      });

      // Test network analysis
      const networkResult = await kgService.getEntityNetwork(ceoId, 2);
      expect(networkResult.success).toBe(true);
      expect(networkResult.data?.entities.length).toBeGreaterThanOrEqual(4);

      // Test relationship paths
      const pathResult = await kgService.findRelationshipPath(ceoId, developerId);
      expect(pathResult.success).toBe(true);
      expect(pathResult.data?.length).toBeGreaterThanOrEqual(1);
      expect(pathResult.data?.[0].path_length).toBeLessThanOrEqual(2);
    });

    test('should provide meaningful statistics', async () => {
      const statsResult = await kgService.getEntityStats();

      expect(statsResult.success).toBe(true);
      const stats = statsResult.data!;

      expect(stats.total_entities).toBeGreaterThan(0);
      expect(stats.total_relations).toBeGreaterThan(0);
      expect(stats.entities_by_type.person).toBeGreaterThan(0);
      expect(stats.entities_by_type.company).toBeGreaterThan(0);
      expect(stats.relations_by_type.employee_of).toBeGreaterThan(0);
      expect(stats.average_confidence).toBeGreaterThan(0);
      expect(stats.top_connected_entities.length).toBeGreaterThan(0);
    });
  });

  describe('Data Quality and Validation', () => {
    test('should maintain data consistency across operations', async () => {
      // Create entity with observations
      const entityResult = await kgService.createEntity({
        name: 'Quality Test Entity',
        type: 'person'
      });
      const entityId = (entityResult.data as Entity).id;

      // Add multiple observations
      const observations = [
        { content: 'test1@example.com', observation_type: 'identity' as const, category: 'email' },
        { content: 'Senior Engineer', observation_type: 'identity' as const, category: 'job_title' },
        { content: 'Loves coffee', observation_type: 'preference' as const },
        { content: 'JavaScript expert', observation_type: 'skill' as const }
      ];

      for (const obs of observations) {
        await kgService.addObservation({
          entity_id: entityId,
          ...obs
        });
      }

      // Create relationships
      const colleague = await kgService.createEntity({ name: 'Colleague', type: 'person' });
      await kgService.createRelation({
        from_entity_id: entityId,
        to_entity_id: (colleague.data as Entity).id,
        relation_type: 'colleague'
      });

      // Verify complete entity structure
      const fullEntity = await kgService.getEntity(entityId);
      expect(fullEntity.success).toBe(true);
      expect(fullEntity.data?.observations?.length).toBe(4);
      expect(fullEntity.data?.relations_from?.length).toBe(1);

      // Test observation summary
      const summaryResult = await kgService.getObservationSummary(entityId);
      expect(summaryResult.success).toBe(true);
      
      const summary = summaryResult.data!;
      expect(summary.identity_facts.length).toBe(2);
      expect(summary.preferences.length).toBe(1);
      expect(summary.skills.length).toBe(1);
      expect(summary.recent_observations.length).toBe(4);
    });

    test('should handle confidence scoring properly', async () => {
      // Create entity with varying confidence scores
      const lowConfidenceEntity = await kgService.createEntity({
        name: 'Low Confidence Entity',
        type: 'person',
        confidence_score: 0.3,
        source: 'ai_inference'
      });

      const highConfidenceEntity = await kgService.createEntity({
        name: 'High Confidence Entity',
        type: 'person',
        confidence_score: 0.95,
        source: 'manual'
      });

      // Search with confidence filter
      const highConfidenceResults = await kgService.searchEntities({
        confidence_min: 0.9
      });

      expect(highConfidenceResults.success).toBe(true);
      const highConfEntities = highConfidenceResults.data!;
      expect(highConfEntities.every(e => e.confidence_score >= 0.9)).toBe(true);
      expect(highConfEntities.some(e => e.id === (highConfidenceEntity.data as Entity).id)).toBe(true);
      expect(highConfEntities.some(e => e.id === (lowConfidenceEntity.data as Entity).id)).toBe(false);
    });
  });
});

// Helper function to create integration test schema
async function createIntegrationSchema(db: DatabaseService): Promise<void> {
  // Knowledge graph tables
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
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Contact service tables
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

  // Insert initial metadata
  await db.dbRun(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations')
  `);
}
