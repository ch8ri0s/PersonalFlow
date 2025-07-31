import { jest } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';
import { DatabaseConnectionService } from '../../src/services/database/core/DatabaseConnectionService';

describe('Complete Workflow Integration Tests', () => {
  let tempDbPath: string;
  let db: Database.Database;
  let dbService: DatabaseConnectionService;

  beforeAll(async () => {
    // Create a database with the schema applied
    tempDbPath = path.join(os.tmpdir(), `integration-workflow-${Date.now()}.db`);
    
    // Initialize database service
    dbService = new DatabaseConnectionService();
    dbService.setDatabasePaths(tempDbPath);
    await dbService.initialize();
    
    db = dbService.getDatabase();
    
    // Run migrations
    const migrator = createMigrator(db);
    await migrator.up();
  });

  afterAll(() => {
    if (dbService && dbService.isConnected()) {
      dbService.close();
    }
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe('Complete CRM Workflow', () => {
    test('should support full contact lifecycle with all relationships', async () => {
      // 1. Create a user (system user for tracking)
      const userId = 'user-workflow-1';
      db.prepare(`
        INSERT INTO users (id, email, name, encrypted_master_key) 
        VALUES (?, ?, ?, ?)
      `).run(userId, 'admin@personalflow.com', 'Admin User', 'encrypted-master-key');

      // 2. Create companies
      const companies = [
        {
          id: 'company-tech-1',
          name: 'TechCorp Solutions',
          display_name: 'TechCorp',
          domain: 'techcorp.com',
          website: 'https://techcorp.com',
          industry: 'Technology',
          sector: 'Software',
          size_range: '100-500',
          founded_year: 2015,
          headquarters_location: 'San Francisco, CA',
          linkedin_url: 'https://linkedin.com/company/techcorp'
        },
        {
          id: 'company-startup-1',
          name: 'AI Innovations Inc',
          display_name: 'AI Innovations',
          domain: 'aiinnovations.io',
          industry: 'Technology',
          sector: 'Artificial Intelligence',
          size_range: '10-50',
          founded_year: 2020,
          headquarters_location: 'New York, NY'
        }
      ];

      companies.forEach(company => {
        db.prepare(`
          INSERT INTO companies (
            id, name, display_name, domain, website, industry, sector,
            size_range, founded_year, headquarters_location, linkedin_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          company.id, company.name, company.display_name, company.domain,
          company.website, company.industry, company.sector, company.size_range,
          company.founded_year, company.headquarters_location, company.linkedin_url
        );
      });

      // 3. Create normalized positions
      const positions = [
        { id: 'pos-1', title: 'Software Engineer', category: 'Individual Contributor', level: 'Senior', function: 'Engineering' },
        { id: 'pos-2', title: 'Product Manager', category: 'Management', level: 'Senior', function: 'Product' },
        { id: 'pos-3', title: 'Data Scientist', category: 'Individual Contributor', level: 'Mid-Level', function: 'Data Science' },
        { id: 'pos-4', title: 'Engineering Manager', category: 'Management', level: 'Director', function: 'Engineering' }
      ];

      positions.forEach(position => {
        const altTitles = JSON.stringify([
          position.title.replace(' ', ' II'),
          position.title.replace(' ', ' III'),
          `${position.level} ${position.title}`
        ]);

        db.prepare(`
          INSERT INTO positions (id, title, category, level, function, alternative_titles) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(position.id, position.title, position.category, position.level, position.function, altTitles);
      });

      // 4. Create contacts with complete profiles
      const contacts = [
        {
          id: 'contact-workflow-1',
          first_name: 'Sarah',
          last_name: 'Chen',
          display_name: 'Sarah Chen',
          bio: 'Experienced software engineer specializing in distributed systems and cloud architecture.',
          methods: [
            { type: 'email', subtype: 'work', value: 'sarah.chen@techcorp.com', is_primary: true },
            { type: 'email', subtype: 'personal', value: 'sarah@gmail.com', is_primary: false },
            { type: 'phone', subtype: 'mobile', value: '+1-555-0101', is_primary: true },
            { type: 'social', subtype: 'linkedin', value: 'https://linkedin.com/in/sarahchen', is_primary: false },
            { type: 'address', subtype: 'work', value: '123 Tech Street, San Francisco, CA 94105', is_primary: false }
          ],
          employment: {
            company_id: 'company-tech-1',
            position_id: 'pos-1',
            custom_title: 'Senior Software Engineer',
            department: 'Platform Engineering',
            is_current: true,
            start_date: '2022-03-15',
            description: 'Leading the development of microservices architecture for the core platform.'
          }
        },
        {
          id: 'contact-workflow-2',
          first_name: 'Michael',
          last_name: 'Rodriguez',
          display_name: 'Mike Rodriguez',
          bio: 'Product manager with focus on AI/ML products and user experience.',
          methods: [
            { type: 'email', subtype: 'work', value: 'mike@aiinnovations.io', is_primary: true },
            { type: 'phone', subtype: 'mobile', value: '+1-555-0202', is_primary: true },
            { type: 'social', subtype: 'linkedin', value: 'https://linkedin.com/in/mikerodriguez', is_primary: false }
          ],
          employment: {
            company_id: 'company-startup-1',
            position_id: 'pos-2',
            custom_title: 'Senior Product Manager',
            department: 'Product',
            is_current: true,
            start_date: '2021-08-01',
            description: 'Driving product strategy for AI-powered analytics platform.'
          }
        },
        {
          id: 'contact-workflow-3',
          first_name: 'Emily',
          last_name: 'Watson',
          display_name: 'Dr. Emily Watson',
          bio: 'Data scientist and ML researcher with PhD in Computer Science.',
          methods: [
            { type: 'email', subtype: 'work', value: 'emily.watson@aiinnovations.io', is_primary: true },
            { type: 'phone', subtype: 'mobile', value: '+1-555-0303', is_primary: true }
          ],
          employment: {
            company_id: 'company-startup-1',
            position_id: 'pos-3',
            custom_title: 'Senior Data Scientist',
            department: 'Research & Development',
            is_current: true,
            start_date: '2020-11-01',
            description: 'Research and development of machine learning algorithms for predictive analytics.'
          }
        }
      ];

      // Insert contacts with all their data
      contacts.forEach((contact, contactIndex) => {
        // Insert contact
        db.prepare(`
          INSERT INTO contacts (id, first_name, last_name, display_name, bio) 
          VALUES (?, ?, ?, ?, ?)
        `).run(contact.id, contact.first_name, contact.last_name, contact.display_name, contact.bio);

        // Insert contact methods
        contact.methods.forEach((method, methodIndex) => {
          const metadata = JSON.stringify({
            verified: method.type === 'email' ? true : false,
            source: 'manual_entry',
            confidence: 0.95
          });

          db.prepare(`
            INSERT INTO contact_methods (
              id, contact_id, method_type, subtype, value, is_primary, metadata
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(
            `cm-${contactIndex + 1}-${methodIndex + 1}`,
            contact.id,
            method.type,
            method.subtype,
            method.value,
            method.is_primary ? 1 : 0,
            metadata
          );
        });

        // Insert employment
        db.prepare(`
          INSERT INTO employments (
            id, contact_id, company_id, position_id, custom_title, department,
            is_current, is_primary, start_date, description, verified_source, confidence_score
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `emp-${contactIndex + 1}`,
          contact.id,
          contact.employment.company_id,
          contact.employment.position_id,
          contact.employment.custom_title,
          contact.employment.department,
          contact.employment.is_current ? 1 : 0,
          1, // is_primary
          contact.employment.start_date,
          contact.employment.description,
          'manual',
          0.95
        );
      });

      // 5. Create and apply tags
      const tags = [
        { id: 'tag-js', name: 'JavaScript', slug: 'javascript', category: 'skill', color: '#f7df1e' },
        { id: 'tag-react', name: 'React', slug: 'react', category: 'skill', color: '#61dafb' },
        { id: 'tag-python', name: 'Python', slug: 'python', category: 'skill', color: '#3776ab' },
        { id: 'tag-ml', name: 'Machine Learning', slug: 'machine-learning', category: 'skill', color: '#ff6b6b' },
        { id: 'tag-senior', name: 'Senior Level', slug: 'senior-level', category: 'experience', color: '#28a745' },
        { id: 'tag-remote', name: 'Remote Friendly', slug: 'remote-friendly', category: 'work_style', color: '#6c757d' },
        { id: 'tag-startup', name: 'Startup', slug: 'startup', category: 'company_type', color: '#e83e8c' },
        { id: 'tag-enterprise', name: 'Enterprise', slug: 'enterprise', category: 'company_type', color: '#6f42c1' }
      ];

      tags.forEach(tag => {
        db.prepare(`
          INSERT INTO tags (id, name, slug, category, color, is_system) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(tag.id, tag.name, tag.slug, tag.category, tag.color, 0);
      });

      // Tag contacts
      const contactTagAssignments = [
        { contact_id: 'contact-workflow-1', tag_id: 'tag-js', confidence: 0.9, source: 'linkedin' },
        { contact_id: 'contact-workflow-1', tag_id: 'tag-react', confidence: 0.85, source: 'linkedin' },
        { contact_id: 'contact-workflow-1', tag_id: 'tag-senior', confidence: 1.0, source: 'manual' },
        { contact_id: 'contact-workflow-2', tag_id: 'tag-ml', confidence: 0.8, source: 'resume_parsing' },
        { contact_id: 'contact-workflow-2', tag_id: 'tag-senior', confidence: 1.0, source: 'manual' },
        { contact_id: 'contact-workflow-3', tag_id: 'tag-python', confidence: 0.95, source: 'github' },
        { contact_id: 'contact-workflow-3', tag_id: 'tag-ml', confidence: 0.98, source: 'linkedin' },
        { contact_id: 'contact-workflow-3', tag_id: 'tag-senior', confidence: 1.0, source: 'manual' }
      ];

      contactTagAssignments.forEach((assignment, index) => {
        db.prepare(`
          INSERT INTO contact_tags (id, contact_id, tag_id, added_by, confidence_score, source) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(`ct-assign-${index + 1}`, assignment.contact_id, assignment.tag_id, userId, assignment.confidence, assignment.source);
      });

      // Tag companies
      const companyTagAssignments = [
        { company_id: 'company-tech-1', tag_id: 'tag-enterprise', confidence: 0.9, source: 'manual' },
        { company_id: 'company-startup-1', tag_id: 'tag-startup', confidence: 0.95, source: 'manual' },
        { company_id: 'company-startup-1', tag_id: 'tag-ml', confidence: 0.9, source: 'website_analysis' }
      ];

      companyTagAssignments.forEach((assignment, index) => {
        db.prepare(`
          INSERT INTO company_tags (id, company_id, tag_id, added_by, confidence_score, source) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(`cot-assign-${index + 1}`, assignment.company_id, assignment.tag_id, userId, assignment.confidence, assignment.source);
      });

      // 6. Create contact relationships
      const relationships = [
        {
          from_contact_id: 'contact-workflow-2',
          to_contact_id: 'contact-workflow-3',
          relationship_type: 'COLLABORATES_WITH',
          strength: 'strong',
          context: 'Work together on AI product development',
          metadata: { project: 'AI Analytics Platform', frequency: 'daily' }
        }
      ];

      relationships.forEach((rel, index) => {
        db.prepare(`
          INSERT INTO relationships (
            id, from_contact_id, to_contact_id, relationship_type, 
            strength, context, is_active, metadata
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `rel-${index + 1}`,
          rel.from_contact_id,
          rel.to_contact_id,
          rel.relationship_type,
          rel.strength,
          rel.context,
          1,
          JSON.stringify(rel.metadata)
        );
      });

      // 7. Create graph entities for advanced relationship modeling
      const graphEntities = [
        { id: 'ent-sarah', type: 'Person', name: 'Sarah Chen', description: 'Senior Software Engineer' },
        { id: 'ent-mike', type: 'Person', name: 'Michael Rodriguez', description: 'Product Manager' },
        { id: 'ent-emily', type: 'Person', name: 'Emily Watson', description: 'Data Scientist' },
        { id: 'ent-techcorp', type: 'Company', name: 'TechCorp Solutions', description: 'Technology Company' },
        { id: 'ent-ai-innov', type: 'Company', name: 'AI Innovations Inc', description: 'AI Startup' },
        { id: 'ent-sf-tech', type: 'Location', name: 'San Francisco Tech Hub', description: 'Tech ecosystem in SF' },
        { id: 'ent-platform-proj', type: 'Project', name: 'Platform Modernization', description: 'Microservices migration' }
      ];

      graphEntities.forEach(entity => {
        const properties = JSON.stringify({
          source: 'crm_data',
          confidence: 0.95,
          last_updated: new Date().toISOString()
        });

        db.prepare(`
          INSERT INTO entities (id, type, name, description, properties) 
          VALUES (?, ?, ?, ?, ?)
        `).run(entity.id, entity.type, entity.name, entity.description, properties);
      });

      // Create graph relations
      const graphRelations = [
        { from: 'ent-sarah', to: 'ent-techcorp', type: 'EMPLOYED_BY', confidence: 1.0 },
        { from: 'ent-mike', to: 'ent-ai-innov', type: 'EMPLOYED_BY', confidence: 1.0 },
        { from: 'ent-emily', to: 'ent-ai-innov', type: 'EMPLOYED_BY', confidence: 1.0 },
        { from: 'ent-mike', to: 'ent-emily', type: 'COLLABORATES_WITH', confidence: 0.9 },
        { from: 'ent-techcorp', to: 'ent-sf-tech', type: 'LOCATED_IN', confidence: 0.95 },
        { from: 'ent-sarah', to: 'ent-platform-proj', type: 'WORKS_ON', confidence: 0.9 }
      ];

      graphRelations.forEach((rel, index) => {
        const properties = JSON.stringify({
          created_from: 'employment_data',
          strength: 'high'
        });

        db.prepare(`
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, confidence, properties) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(`graph-rel-${index + 1}`, rel.from, rel.to, rel.type, rel.confidence, properties);
      });

      // === VERIFICATION QUERIES ===

      // Query 1: Complete contact profile with all data
      const completeProfile = db.prepare(`
        SELECT 
          c.id,
          c.first_name || ' ' || c.last_name as full_name,
          c.display_name,
          c.bio,
          GROUP_CONCAT(DISTINCT cm_email.value) as emails,
          GROUP_CONCAT(DISTINCT cm_phone.value) as phones,
          co.name as current_company,
          co.domain as company_domain,
          p.title as position_title,
          e.custom_title,
          e.department,
          GROUP_CONCAT(DISTINCT t.name) as skills_tags
        FROM contacts c
        LEFT JOIN contact_methods cm_email ON c.id = cm_email.contact_id AND cm_email.method_type = 'email'
        LEFT JOIN contact_methods cm_phone ON c.id = cm_phone.contact_id AND cm_phone.method_type = 'phone'
        LEFT JOIN employments e ON c.id = e.contact_id AND e.is_current = 1
        LEFT JOIN companies co ON e.company_id = co.id
        LEFT JOIN positions p ON e.position_id = p.id
        LEFT JOIN contact_tags ct ON c.id = ct.contact_id
        LEFT JOIN tags t ON ct.tag_id = t.id AND t.category = 'skill'
        WHERE c.id = ?
        GROUP BY c.id
      `).get('contact-workflow-1') as any;

      expect(completeProfile).toBeDefined();
      expect(completeProfile.full_name).toBe('Sarah Chen');
      expect(completeProfile.current_company).toBe('TechCorp Solutions');
      expect(completeProfile.position_title).toBe('Software Engineer');
      expect(completeProfile.custom_title).toBe('Senior Software Engineer');
      expect(completeProfile.emails).toContain('sarah.chen@techcorp.com');
      expect(completeProfile.skills_tags).toContain('JavaScript');

      // Query 2: Company analysis with employee insights
      const companyAnalysis = db.prepare(`
        SELECT 
          co.name as company_name,
          co.industry,
          co.size_range,
          COUNT(DISTINCT e.contact_id) as employee_count,
          GROUP_CONCAT(DISTINCT p.level) as employee_levels,
          GROUP_CONCAT(DISTINCT t.name) as company_tags,
          AVG(e.confidence_score) as avg_data_confidence
        FROM companies co
        LEFT JOIN employments e ON co.id = e.company_id AND e.is_current = 1
        LEFT JOIN positions p ON e.position_id = p.id
        LEFT JOIN company_tags cot ON co.id = cot.company_id
        LEFT JOIN tags t ON cot.tag_id = t.id
        WHERE co.id = ?
        GROUP BY co.id
      `).get('company-startup-1') as any;

      expect(companyAnalysis.company_name).toBe('AI Innovations Inc');
      expect(companyAnalysis.employee_count).toBe(2); // Mike and Emily
      expect(companyAnalysis.employee_levels).toContain('Senior');
      expect(companyAnalysis.company_tags).toContain('Startup');
      expect(companyAnalysis.avg_data_confidence).toBe(0.95);

      // Query 3: Network analysis through relationships
      const networkAnalysis = db.prepare(`
        SELECT 
          c1.first_name || ' ' || c1.last_name as person1,
          r.relationship_type,
          c2.first_name || ' ' || c2.last_name as person2,
          r.strength,
          r.context,
          co1.name as person1_company,
          co2.name as person2_company
        FROM relationships r
        JOIN contacts c1 ON r.from_contact_id = c1.id
        JOIN contacts c2 ON r.to_contact_id = c2.id
        LEFT JOIN employments e1 ON c1.id = e1.contact_id AND e1.is_current = 1
        LEFT JOIN employments e2 ON c2.id = e2.contact_id AND e2.is_current = 1
        LEFT JOIN companies co1 ON e1.company_id = co1.id
        LEFT JOIN companies co2 ON e2.company_id = co2.id
        WHERE r.is_active = 1
      `).all() as any[];

      expect(networkAnalysis.length).toBe(1);
      expect(networkAnalysis[0].person1).toBe('Michael Rodriguez');
      expect(networkAnalysis[0].person2).toBe('Emily Watson');
      expect(networkAnalysis[0].relationship_type).toBe('COLLABORATES_WITH');
      expect(networkAnalysis[0].person1_company).toBe('AI Innovations Inc');
      expect(networkAnalysis[0].person2_company).toBe('AI Innovations Inc');

      // Query 4: Graph traversal for advanced insights
      const graphTraversal = db.prepare(`
        SELECT DISTINCT
          e1.name as person,
          e1.type as person_type,
          e2.name as company,
          e2.type as company_type,
          e3.name as location,
          e3.type as location_type
        FROM entities e1
        JOIN relations r1 ON e1.id = r1.from_entity_id
        JOIN entities e2 ON r1.to_entity_id = e2.id
        JOIN relations r2 ON e2.id = r2.from_entity_id
        JOIN entities e3 ON r2.to_entity_id = e3.id
        WHERE e1.type = 'Person' 
          AND e2.type = 'Company' 
          AND e3.type = 'Location'
          AND r1.relation_type = 'EMPLOYED_BY'
          AND r2.relation_type = 'LOCATED_IN'
      `).all() as any[];

      expect(graphTraversal.length).toBe(1);
      expect(graphTraversal[0].person).toBe('Sarah Chen');
      expect(graphTraversal[0].company).toBe('TechCorp Solutions');
      expect(graphTraversal[0].location).toBe('San Francisco Tech Hub');

      // Query 5: Tag-based contact discovery
      const tagBasedDiscovery = db.prepare(`
        SELECT 
          c.first_name || ' ' || c.last_name as contact_name,
          GROUP_CONCAT(t.name) as matching_tags,
          COUNT(ct.tag_id) as tag_match_count,
          AVG(ct.confidence_score) as avg_confidence
        FROM contacts c
        JOIN contact_tags ct ON c.id = ct.contact_id
        JOIN tags t ON ct.tag_id = t.id
        WHERE t.category = 'skill' AND t.name IN ('Machine Learning', 'Python')
        GROUP BY c.id
        HAVING tag_match_count >= 1
        ORDER BY tag_match_count DESC, avg_confidence DESC
      `).all() as any[];

      expect(tagBasedDiscovery.length).toBeGreaterThan(0);
      const emilyResult = tagBasedDiscovery.find(r => r.contact_name === 'Emily Watson');
      expect(emilyResult).toBeDefined();
      expect(emilyResult.tag_match_count).toBe(2); // Both ML and Python
      expect(emilyResult.avg_confidence).toBeGreaterThan(0.9);

      console.log('✅ Complete CRM workflow integration test passed');
      console.log(`   - Created ${contacts.length} contacts with full profiles`);
      console.log(`   - Created ${companies.length} companies with metadata`);
      console.log(`   - Applied ${contactTagAssignments.length} contact tags`);
      console.log(`   - Established ${relationships.length} contact relationships`);
      console.log(`   - Created ${graphEntities.length} graph entities with ${graphRelations.length} relations`);
    });

    test('should demonstrate advanced query capabilities', async () => {
      // This test runs after the previous one, so data should exist
      
      // Complex query: Find potential networking opportunities
      const networkingOpportunities = db.prepare(`
        WITH contact_skills AS (
          SELECT 
            c.id as contact_id,
            c.first_name || ' ' || c.last_name as name,
            GROUP_CONCAT(t.name) as skills,
            co.name as company_name,
            co.industry
          FROM contacts c
          JOIN employments e ON c.id = e.contact_id AND e.is_current = 1
          JOIN companies co ON e.company_id = co.id
          LEFT JOIN contact_tags ct ON c.id = ct.contact_id
          LEFT JOIN tags t ON ct.tag_id = t.id AND t.category = 'skill'
          GROUP BY c.id
        ),
        skill_matches AS (
          SELECT 
            c1.contact_id as contact1_id,
            c1.name as contact1_name,
            c1.company_name as contact1_company,
            c2.contact_id as contact2_id,
            c2.name as contact2_name,
            c2.company_name as contact2_company,
            c1.skills as contact1_skills,
            c2.skills as contact2_skills
          FROM contact_skills c1
          CROSS JOIN contact_skills c2
          WHERE c1.contact_id != c2.contact_id
            AND c1.company_name != c2.company_name
            AND (c1.skills LIKE '%Machine Learning%' OR c2.skills LIKE '%Machine Learning%')
        )
        SELECT DISTINCT
          contact1_name,
          contact1_company,
          contact2_name,
          contact2_company,
          CASE 
            WHEN contact1_skills LIKE '%Machine Learning%' AND contact2_skills LIKE '%Machine Learning%' 
            THEN 'Shared ML Interest'
            ELSE 'Complementary Skills'
          END as opportunity_type
        FROM skill_matches
        WHERE NOT EXISTS (
          SELECT 1 FROM relationships r 
          WHERE (r.from_contact_id = contact1_id AND r.to_contact_id = contact2_id)
             OR (r.from_contact_id = contact2_id AND r.to_contact_id = contact1_id)
        )
        LIMIT 5
      `).all() as any[];

      expect(networkingOpportunities.length).toBeGreaterThan(0);
      console.log('Networking opportunities found:', networkingOpportunities.length);

      // Performance query: Contact search with ranking
      const contactSearch = db.prepare(`
        SELECT 
          c.id,
          c.first_name || ' ' || c.last_name as name,
          c.display_name,
          co.name as company,
          p.title as position,
          GROUP_CONCAT(DISTINCT t.name) as tags,
          (
            CASE WHEN c.first_name LIKE '%Sarah%' THEN 10 ELSE 0 END +
            CASE WHEN co.name LIKE '%Tech%' THEN 5 ELSE 0 END +
            CASE WHEN t.name LIKE '%JavaScript%' THEN 3 ELSE 0 END
          ) as relevance_score
        FROM contacts c
        LEFT JOIN employments e ON c.id = e.contact_id AND e.is_current = 1
        LEFT JOIN companies co ON e.company_id = co.id
        LEFT JOIN positions p ON e.position_id = p.id
        LEFT JOIN contact_tags ct ON c.id = ct.contact_id
        LEFT JOIN tags t ON ct.tag_id = t.id
        GROUP BY c.id
        HAVING relevance_score > 0
        ORDER BY relevance_score DESC, c.first_name
        LIMIT 10
      `).all() as any[];

      expect(contactSearch.length).toBeGreaterThan(0);
      expect(contactSearch[0].relevance_score).toBeGreaterThan(0);
      console.log('Search results with ranking:', contactSearch.length);
    });
  });
});