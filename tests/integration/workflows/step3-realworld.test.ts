/**
 * Step 3 Real-World Scenario Tests
 *
 * Simulates actual user journeys through the complete contact creation workflow
 * Tests realistic scenarios with real SQLite database operations
 *
 * Scenarios:
 * 1. Sales rep adds new lead from LinkedIn
 * 2. User imports contact from business card
 * 3. Freelancer contact (no company)
 * 4. Duplicate company name handling
 * 5. Complex employment histories
 * 6. International contacts
 */

import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import {
  extractCompanyFromEmailDomain,
  extractCompanyFromJobTitle,
  extractCompaniesFromText,
  normalizeCompanyName,
  calculateCompanySimilarity,
} from '../../../src/utils/companyExtraction';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('Step 3: Real-World Scenarios', () => {
  let db: Database.Database;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;

  beforeAll(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');
    db.exec(KG_SCHEMA);

    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);
    searchService = createSearchServiceFacade(db);

    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM entities').run();
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM observations').run();
  });

  describe('Scenario 1: Sales Rep Adds New Lead from LinkedIn', () => {
    it('should create complete contact from LinkedIn profile data', async () => {
      // GIVEN: Sales rep found a prospect on LinkedIn
      const linkedInData = {
        firstName: 'Sarah',
        lastName: 'Chen',
        jobTitle: 'VP of Engineering at Stripe',
        email: 'sarah.chen@stripe.com',
        linkedinUrl: 'https://linkedin.com/in/sarahchen',
        bio: 'Experienced engineering leader at Stripe, previously at Google and Amazon',
      };

      // STEP 1: Create contact (Information Step)
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: linkedInData.firstName,
          last_name: linkedInData.lastName,
          email: linkedInData.email,
          linkedin_url: linkedInData.linkedinUrl,
          bio: linkedInData.bio,
        },
      });

      expect(contactResult.success).toBe(true);

      // STEP 2: No duplicates found (Deduplication Step)
      const duplicateCheck = await searchService.search({
        query: `${linkedInData.firstName} ${linkedInData.lastName}`,
        entity_types: ['Contact'],
        limit: 5,
      });

      // Assume no duplicates for new lead
      expect(duplicateCheck.data?.length).toBeLessThanOrEqual(1);

      // STEP 3: Extract company from multiple sources (Company Step)
      const emailExtraction = extractCompanyFromEmailDomain(linkedInData.email);
      const jobTitleExtraction = extractCompanyFromJobTitle(
        linkedInData.jobTitle
      );
      const bioCompanies = extractCompaniesFromText(linkedInData.bio);

      expect(emailExtraction).not.toBeNull();
      expect(emailExtraction!.name).toBe('Stripe');
      expect(jobTitleExtraction).toBe('Stripe');
      expect(bioCompanies).toContain('Google');
      expect(bioCompanies).toContain('Amazon');

      // Search for existing company
      const companySearch = await searchService.search({
        query: 'Stripe',
        entity_types: ['Company'],
        limit: 5,
      });

      let stripeCompany;
      if (companySearch.data && companySearch.data.length > 0) {
        // Use existing company
        stripeCompany = companySearch.data[0].entity;
      } else {
        // Create new company
        const companyResult = await entityService.createEntity({
          type: 'Company',
          data: {
            name: emailExtraction!.name,
            domain: emailExtraction!.domain,
          },
        });
        stripeCompany = companyResult.data!;
      }

      // STEP 4: Link contact to company with job details
      const employmentResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: stripeCompany.id,
        type: 'works_at',
        properties: {
          job_title: 'VP of Engineering',
          detection_method: 'linkedin',
          confidence: 0.9,
          is_current: true,
        },
      });

      expect(employmentResult.success).toBe(true);

      // VERIFY: Complete workflow succeeded
      const finalContact = await entityService.getEntity(
        contactResult.data!.id
      );
      expect(finalContact.success).toBe(true);
      expect(finalContact.data!.properties.first_name).toBe('Sarah');

      const relations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );
      expect(relations.data!.length).toBe(1);
      expect(relations.data![0].relation_type).toBe('works_at');
      expect(relations.data![0].properties?.job_title).toBe('VP of Engineering');
    });
  });

  describe('Scenario 2: User Imports Contact from Business Card', () => {
    it('should create contact from business card scan data', async () => {
      // GIVEN: User scanned a business card
      const businessCardData = {
        name: 'Michael Rodriguez',
        title: 'Senior Account Manager',
        company: 'Salesforce',
        email: 'michael.rodriguez@salesforce.com',
        phone: '+1 (415) 555-0123',
        address: '1 Market St, San Francisco, CA 94105',
      };

      // STEP 1: Parse name
      const [firstName, ...lastNameParts] = businessCardData.name.split(' ');
      const lastName = lastNameParts.join(' ');

      // STEP 2: Create contact
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: firstName,
          last_name: lastName,
          email: businessCardData.email,
          phone: businessCardData.phone,
          job_title: businessCardData.title,
        },
      });

      expect(contactResult.success).toBe(true);

      // STEP 3: Extract company from multiple sources
      const emailExtraction = extractCompanyFromEmailDomain(
        businessCardData.email
      );
      const explicitCompany = businessCardData.company;

      expect(emailExtraction).not.toBeNull();
      expect(emailExtraction!.name).toBe('Salesforce');

      // STEP 4: Search for Salesforce (common company)
      const companySearch = await searchService.search({
        query: explicitCompany,
        entity_types: ['Company'],
        limit: 5,
      });

      let salesforceCompany;
      if (companySearch.data && companySearch.data.length > 0) {
        // Use existing company
        salesforceCompany = companySearch.data[0].entity;
      } else {
        // Create new company
        const companyResult = await entityService.createEntity({
          type: 'Company',
          data: {
            name: explicitCompany,
            domain: emailExtraction!.domain,
          },
        });
        salesforceCompany = companyResult.data!;
      }

      // STEP 5: Link contact to company
      const employmentResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: salesforceCompany.id,
        type: 'works_at',
        properties: {
          job_title: businessCardData.title,
          detection_method: 'business_card',
          is_current: true,
        },
      });

      expect(employmentResult.success).toBe(true);

      // VERIFY: All data saved correctly
      const finalContact = await entityService.getEntity(
        contactResult.data!.id
      );
      expect(finalContact.data!.properties.email).toBe(businessCardData.email);
      expect(finalContact.data!.properties.phone).toBe(businessCardData.phone);
    });
  });

  describe('Scenario 3: Freelancer Contact (No Company)', () => {
    it('should create freelancer without company affiliation', async () => {
      // GIVEN: User adds a freelance designer
      const freelancerData = {
        firstName: 'Alex',
        lastName: 'Johnson',
        email: 'alex@gmail.com', // Personal email
        phone: '+1 (555) 123-4567',
        bio: 'Freelance UX/UI Designer specializing in SaaS products',
        website: 'alexjohnson.design',
      };

      // STEP 1: Create contact
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: freelancerData.firstName,
          last_name: freelancerData.lastName,
          email: freelancerData.email,
          phone: freelancerData.phone,
          bio: freelancerData.bio,
          website: freelancerData.website,
        },
      });

      expect(contactResult.success).toBe(true);

      // STEP 2: Extract company from email
      const emailExtraction = extractCompanyFromEmailDomain(
        freelancerData.email
      );

      // VERIFY: No company extracted from personal email
      expect(emailExtraction).toBeNull();

      // STEP 3: User chooses to skip company selection
      // (No company relation created)

      // VERIFY: Contact exists without company
      const relations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      const worksAtRelations = relations.data!.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(worksAtRelations.length).toBe(0);

      // VERIFY: Contact data is complete
      const finalContact = await entityService.getEntity(
        contactResult.data!.id
      );
      expect(finalContact.data!.properties.bio).toContain('Freelance');
    });
  });

  describe('Scenario 4: Duplicate Company Names', () => {
    it('should find existing company with fuzzy matching', async () => {
      // GIVEN: "Apple Inc" already exists in database
      const existingApple = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Apple Inc',
          domain: 'apple.com',
          employee_count: 160000,
        },
      });

      expect(existingApple.success).toBe(true);

      // SCENARIO: User enters new contact at "Apple"
      const contactData = {
        firstName: 'Tim',
        lastName: 'Cook',
        email: 'tim@apple.com',
        jobTitle: 'CEO at Apple',
      };

      // STEP 1: Create contact
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: contactData.firstName,
          last_name: contactData.lastName,
          email: contactData.email,
        },
      });

      // STEP 2: Extract company
      const emailExtraction = extractCompanyFromEmailDomain(contactData.email);
      const jobTitleExtraction = extractCompanyFromJobTitle(
        contactData.jobTitle
      );

      expect(emailExtraction!.name).toBe('Apple');
      expect(jobTitleExtraction).toBe('Apple');

      // STEP 3: Search for company (should find "Apple Inc")
      const companySearch = await searchService.search({
        query: 'Apple',
        entity_types: ['Company'],
        limit: 5,
      });

      expect(companySearch.success).toBe(true);
      expect(companySearch.data!.length).toBeGreaterThan(0);

      // STEP 4: Verify fuzzy match found existing company
      const foundCompany = companySearch.data![0].entity;
      expect(foundCompany.id).toBe(existingApple.data!.id);

      // Calculate similarity
      const similarity = calculateCompanySimilarity('Apple Inc', 'Apple');
      expect(similarity).toBeGreaterThan(0.8);

      // STEP 5: Link to existing company (no duplicate created)
      const beforeCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: foundCompany.id,
        type: 'works_at',
        properties: { job_title: 'CEO' },
      });

      const afterCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      // VERIFY: No new company created
      expect(afterCompanyCount.count).toBe(beforeCompanyCount.count);
    });

    it('should handle company name variations', async () => {
      // Create original company
      await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'International Business Machines',
          domain: 'ibm.com',
        },
      });

      // Test various name formats
      const variations = [
        'IBM',
        'IBM Corp',
        'I.B.M.',
        'International Business Machines',
      ];

      for (const variation of variations) {
        const searchResult = await searchService.search({
          query: variation,
          entity_types: ['Company'],
          limit: 5,
        });

        // Should find the original company (or at least not crash)
        expect(searchResult.success).toBe(true);
      }
    });
  });

  describe('Scenario 5: Complex Employment History', () => {
    it('should track career progression across multiple companies', async () => {
      // SCENARIO: Contact who changed jobs multiple times
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Emily',
          last_name: 'Williams',
          email: 'emily@netflix.com', // Current company
        },
      });

      // Create employment history
      const companies = [
        {
          name: 'Google',
          period: '2015-2018',
          title: 'Software Engineer',
          current: false,
        },
        {
          name: 'Amazon',
          period: '2018-2021',
          title: 'Senior Engineer',
          current: false,
        },
        {
          name: 'Netflix',
          period: '2021-present',
          title: 'Engineering Manager',
          current: true,
        },
      ];

      const createdCompanies = [];
      for (const companyData of companies) {
        const companyResult = await entityService.createEntity({
          type: 'Company',
          data: { name: companyData.name },
        });

        createdCompanies.push({
          ...companyData,
          id: companyResult.data!.id,
        });
      }

      // Create employment relations
      for (const company of createdCompanies) {
        await relationshipService.createRelation({
          from: contactResult.data!.id,
          to: company.id,
          type: 'works_at',
          properties: {
            job_title: company.title,
            is_current: company.current,
            employment_period: company.period,
          },
        });
      }

      // VERIFY: All employment history recorded
      const relations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      const worksAtRelations = relations.data!.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(worksAtRelations.length).toBe(3);

      // VERIFY: Only one current employment
      const currentEmployments = worksAtRelations.filter(
        (r) => r.properties.is_current
      );
      expect(currentEmployments.length).toBe(1);
      expect(currentEmployments[0].properties.job_title).toBe(
        'Engineering Manager'
      );
    });

    it('should handle consultant with multiple concurrent clients', async () => {
      const consultantResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'David',
          last_name: 'Brown',
          job_title: 'Independent Consultant',
        },
      });

      // Create multiple concurrent engagements
      const clients = ['Client A Corp', 'Client B Inc', 'Client C LLC'];

      for (const clientName of clients) {
        const clientResult = await entityService.createEntity({
          type: 'Company',
          data: { name: clientName },
        });

        await relationshipService.createRelation({
          from: consultantResult.data!.id,
          to: clientResult.data!.id,
          type: 'works_at',
          properties: {
            job_title: 'Consultant',
            is_current: true,
            is_primary: clientName === 'Client A Corp', // First one is primary
            engagement_type: 'consulting',
          },
        });
      }

      // VERIFY: Multiple current employments
      const relations = await relationshipService.getEntityRelations(
        consultantResult.data!.id
      );

      const activeConsulting = relations.data!.filter(
        (r) => r.relation_type === 'works_at' && r.properties?.is_current
      );
      expect(activeConsulting.length).toBe(3);

      // VERIFY: Only one primary
      const primary = activeConsulting.filter((r) => r.properties?.is_primary);
      expect(primary.length).toBe(1);
    });
  });

  describe('Scenario 6: International Contacts', () => {
    it('should handle international company names and domains', async () => {
      // SCENARIO: Contact from international company
      const internationalContact = {
        firstName: 'Hans',
        lastName: 'Müller',
        email: 'hans.mueller@volkswagen.de',
        jobTitle: 'Ingenieur bei Volkswagen',
        company: 'Volkswagen AG',
      };

      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: internationalContact.firstName,
          last_name: internationalContact.lastName,
          email: internationalContact.email,
        },
      });

      // Extract company from .de domain
      const emailExtraction = extractCompanyFromEmailDomain(
        internationalContact.email
      );
      expect(emailExtraction).not.toBeNull();
      expect(emailExtraction!.name).toBe('Volkswagen De');
      expect(emailExtraction!.domain).toBe('volkswagen.de');

      // Create company
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: internationalContact.company,
          domain: emailExtraction!.domain,
          country: 'Germany',
        },
      });

      // Link contact
      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
        properties: { job_title: 'Ingenieur' },
      });

      // VERIFY: International data preserved
      const finalCompany = await entityService.getEntity(
        companyResult.data!.id
      );
      expect(finalCompany.data!.properties.country).toBe('Germany');
      expect(finalCompany.data!.name).toContain('Volkswagen');
    });

    it('should handle Asian company names', async () => {
      const asianContact = {
        firstName: 'Yuki',
        lastName: 'Tanaka',
        email: 'yuki.tanaka@sony.co.jp',
        company: 'Sony Corporation',
      };

      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: asianContact.firstName,
          last_name: asianContact.lastName,
          email: asianContact.email,
        },
      });

      const emailExtraction = extractCompanyFromEmailDomain(asianContact.email);
      expect(emailExtraction).not.toBeNull();
      expect(emailExtraction!.name).toBe('Sony Co Jp');

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: asianContact.company,
          domain: emailExtraction!.domain,
        },
      });

      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
      });

      // VERIFY: All data saved
      expect(companyResult.success).toBe(true);
      expect(companyResult.data!.name).toBe('Sony Corporation');
    });
  });

  describe('Scenario 7: Startup Employee to Acquisition', () => {
    it('should handle company acquisition and employee transfer', async () => {
      // SCENARIO: Employee at startup that gets acquired
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jordan',
          last_name: 'Lee',
          email: 'jordan@startup.com',
        },
      });

      // Create original startup
      const startupResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Innovative Startup',
          domain: 'startup.com',
        },
      });

      // Link employee to startup
      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: startupResult.data!.id,
        type: 'works_at',
        properties: {
          job_title: 'Founding Engineer',
          start_date: '2020-01-01',
          is_current: true,
        },
      });

      // Startup gets acquired
      const acquirerResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Big Tech Corp',
          domain: 'bigtech.com',
        },
      });

      // Update employment: end startup, start at acquirer
      const startupRelations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      const startupRelation = startupRelations.data!.find(
        (r) => r.to_entity_id === startupResult.data!.id
      );

      // Update to end employment at startup
      await relationshipService.updateRelation(startupRelation!.id, {
        properties: {
          ...startupRelation!.properties,
          end_date: '2023-06-30',
          is_current: false,
          termination_reason: 'acquisition',
        },
      });

      // Create new employment at acquirer
      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: acquirerResult.data!.id,
        type: 'works_at',
        properties: {
          job_title: 'Senior Engineer',
          start_date: '2023-07-01',
          is_current: true,
          transfer_from: startupResult.data!.id,
        },
      });

      // VERIFY: Employment history shows transition
      const allRelations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      const employmentHistory = allRelations.data!.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(employmentHistory.length).toBe(2);

      const current = employmentHistory.find((r) => r.properties.is_current);
      const past = employmentHistory.find((r) => !r.properties.is_current);

      expect(current!.to_entity_id).toBe(acquirerResult.data!.id);
      expect(past!.to_entity_id).toBe(startupResult.data!.id);
      expect(past!.properties.termination_reason).toBe('acquisition');
    });
  });
});
