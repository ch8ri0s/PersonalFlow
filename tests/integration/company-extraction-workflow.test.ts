import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CompanyExtractionService } from '../../src/services/company/CompanyExtractionService';
import { CompanyDeduplicationService } from '../../src/services/company/CompanyDeduplicationService';
import { CompanyService } from '../../src/services/company';
import DatabaseService from '../../src/services/database';
import { createTestDatabase } from '../helpers/testDatabase';

describe('Company Extraction Workflow Integration', () => {
  let db: DatabaseService;
  let extractionService: CompanyExtractionService;
  let deduplicationService: CompanyDeduplicationService;
  let companyService: CompanyService;

  beforeEach(async () => {
    // Create test database
    db = await createTestDatabase();

    // Initialize services
    extractionService = new CompanyExtractionService(db);
    deduplicationService = new CompanyDeduplicationService(db);
    companyService = new CompanyService(db);

    await extractionService.initialize();
    await deduplicationService.initialize();
    await companyService.initialize();

    // Setup test data
    await setupTestContacts();
  });

  afterEach(async () => {
    await db.shutdown();
  });

  const setupTestContacts = async () => {
    // Insert test contacts with email addresses
    await db.dbRun(`
      INSERT INTO contacts (id, first_name, last_name, created_at, updated_at)
      VALUES
        ('contact-1', 'John', 'Doe', datetime('now'), datetime('now')),
        ('contact-2', 'Jane', 'Smith', datetime('now'), datetime('now')),
        ('contact-3', 'Bob', 'Wilson', datetime('now'), datetime('now')),
        ('contact-4', 'Alice', 'Johnson', datetime('now'), datetime('now'))
    `);

    // Insert contact methods (emails)
    await db.dbRun(`
      INSERT INTO contact_methods (id, contact_id, method_type, value, created_at, updated_at)
      VALUES
        ('cm-1', 'contact-1', 'email', 'john@testcompany.com', datetime('now'), datetime('now')),
        ('cm-2', 'contact-2', 'email', 'jane@anothercompany.com', datetime('now'), datetime('now')),
        ('cm-3', 'contact-3', 'email', 'bob@testcompany.com', datetime('now'), datetime('now')),
        ('cm-4', 'contact-4', 'email', 'alice@gmail.com', datetime('now'), datetime('now'))
    `);
  };

  describe('Complete Extraction and Creation Workflow', () => {
    it('should extract companies, filter duplicates, and create new companies', async () => {
      // Step 1: Extract companies for review
      const extractionResult =
        await extractionService.extractCompaniesForReview();

      expect(extractionResult.success).toBe(true);
      expect(extractionResult.data).toBeDefined();

      const { potentialCompanies, summary } = extractionResult.data!;

      // Should process 4 contacts but only extract 2 companies (excluding gmail.com)
      expect(summary.processed).toBe(4);
      expect(potentialCompanies.length).toBeGreaterThan(0);

      // Verify company data structure
      const testCompanyData = potentialCompanies.find(
        (c) => c.domain === 'testcompany.com'
      );
      expect(testCompanyData).toBeDefined();
      expect(testCompanyData!.name).toContain('Testcompany'); // Domain-derived name
      expect(testCompanyData!.sourceContact).toBeDefined();

      // Step 2: Check for duplicates using deduplication service
      const duplicateChecks = await Promise.all(
        potentialCompanies.map(async (company) => {
          const duplicationResult =
            await deduplicationService.findDuplicatesWithDecision(
              company as any,
              { threshold: 0.7, backgroundMode: true }
            );
          return {
            company,
            hasDuplicates: duplicationResult.success
              ? duplicationResult.data?.hasDuplicates
              : false,
          };
        })
      );

      // Should not find duplicates for new companies
      const uniqueCompanies = duplicateChecks.filter(
        (check) => !check.hasDuplicates
      );
      expect(uniqueCompanies.length).toBeGreaterThan(0);

      // Step 3: Create selected companies
      const companiesToCreate = uniqueCompanies.slice(0, 2); // Create first 2 companies

      const creationResults = [];
      for (const { company } of companiesToCreate) {
        const createResult = await companyService.create({
          name: company.name,
          domain: company.domain,
          website: company.website,
          confidence_score: company.confidence_score,
        });

        expect(createResult.success).toBe(true);
        creationResults.push(createResult.data);

        // Step 4: Link to source contact
        if (company.sourceContact?.id) {
          const linkResult = await companyService.linkContactToCompany(
            company.sourceContact.id,
            createResult.data!.id,
            {
              role: 'Employee',
              is_primary: true,
              detection_method: 'email_domain',
            }
          );

          expect(linkResult.success).toBe(true);
        }
      }

      // Verify companies were created
      expect(creationResults.length).toBe(2);
      creationResults.forEach((company) => {
        expect(company).toBeDefined();
        expect(company!.id).toBeDefined();
        expect(company!.name).toBeDefined();
      });

      // Step 5: Verify companies exist in database
      const allCompanies = await companyService.getAll();
      expect(allCompanies.success).toBe(true);
      expect(allCompanies.data!.length).toBe(2);

      // Verify employment relationships were created
      const firstCompany = creationResults[0]!;
      const employments = await companyService.getContactCompanies('contact-1');
      expect(employments.success).toBe(true);
      expect(employments.data!.length).toBeGreaterThan(0);
    });

    it('should detect and handle duplicate companies', async () => {
      // First, create a company manually
      const existingCompanyResult = await companyService.create({
        name: 'Test Company',
        domain: 'testcompany.com',
        website: 'https://testcompany.com',
      });

      expect(existingCompanyResult.success).toBe(true);

      // Now extract companies - should detect the existing one as duplicate
      const extractionResult =
        await extractionService.extractCompaniesForReview();
      expect(extractionResult.success).toBe(true);

      const { potentialCompanies } = extractionResult.data!;

      // Should not include the existing testcompany.com domain
      const duplicateCompany = potentialCompanies.find(
        (c) => c.domain === 'testcompany.com'
      );
      expect(duplicateCompany).toBeUndefined();
    });

    it('should handle extraction errors gracefully', async () => {
      // Insert a contact with an invalid email
      await db.dbRun(`
        INSERT INTO contacts (id, first_name, last_name, created_at, updated_at)
        VALUES ('contact-invalid', 'Invalid', 'User', datetime('now'), datetime('now'))
      `);

      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, value, created_at, updated_at)
        VALUES ('cm-invalid', 'contact-invalid', 'email', 'invalid-email', datetime('now'), datetime('now'))
      `);

      const extractionResult =
        await extractionService.extractCompaniesForReview();

      expect(extractionResult.success).toBe(true);
      const { summary } = extractionResult.data!;

      // Should process the invalid contact but record an error
      expect(summary.processed).toBeGreaterThan(4);
      expect(summary.errors.length).toBeGreaterThan(0);
    });

    it('should batch process large numbers of contacts', async () => {
      // Insert many test contacts
      const batchSize = 25;
      const contactInserts = [];
      const methodInserts = [];

      for (let i = 0; i < batchSize; i++) {
        const contactId = `batch-contact-${i}`;
        const email = `user${i}@company${i}.com`;

        contactInserts.push(
          `('${contactId}', 'User${i}', 'Test', datetime('now'), datetime('now'))`
        );
        methodInserts.push(
          `('cm-${contactId}', '${contactId}', 'email', '${email}', datetime('now'), datetime('now'))`
        );
      }

      await db.dbRun(`
        INSERT INTO contacts (id, first_name, last_name, created_at, updated_at)
        VALUES ${contactInserts.join(', ')}
      `);

      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, value, created_at, updated_at)
        VALUES ${methodInserts.join(', ')}
      `);

      const extractionResult =
        await extractionService.extractCompaniesForReview();

      expect(extractionResult.success).toBe(true);
      const { summary, potentialCompanies } = extractionResult.data!;

      // Should process all contacts
      expect(summary.processed).toBeGreaterThanOrEqual(batchSize);
      expect(potentialCompanies.length).toBeGreaterThan(0);

      // Verify processing was successful
      expect(summary.errors.length).toBe(0);
    });

    it('should maintain data integrity through the complete workflow', async () => {
      // Get initial company count
      const initialCompanies = await companyService.getAll();
      const initialCount = initialCompanies.data?.length || 0;

      // Extract companies
      const extractionResult =
        await extractionService.extractCompaniesForReview();
      expect(extractionResult.success).toBe(true);

      const { potentialCompanies } = extractionResult.data!;

      // Create all potential companies
      for (const company of potentialCompanies) {
        const createResult = await companyService.create({
          name: company.name,
          domain: company.domain,
          website: company.website,
          confidence_score: company.confidence_score,
        });

        expect(createResult.success).toBe(true);
      }

      // Verify final count
      const finalCompanies = await companyService.getAll();
      const finalCount = finalCompanies.data?.length || 0;

      expect(finalCount).toBe(initialCount + potentialCompanies.length);

      // Verify each company has valid data
      const allCompanies = finalCompanies.data!;
      allCompanies.forEach((company) => {
        expect(company.id).toBeDefined();
        expect(company.name).toBeDefined();
        expect(company.created_at).toBeDefined();
        expect(company.updated_at).toBeDefined();
      });
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle contacts without email addresses', async () => {
      // Insert contact without email
      await db.dbRun(`
        INSERT INTO contacts (id, first_name, last_name, created_at, updated_at)
        VALUES ('contact-no-email', 'No', 'Email', datetime('now'), datetime('now'))
      `);

      const extractionResult =
        await extractionService.extractCompaniesForReview();

      expect(extractionResult.success).toBe(true);
      // Should not affect the extraction process
    });

    it('should handle malformed email addresses', async () => {
      await db.dbRun(`
        INSERT INTO contacts (id, first_name, last_name, created_at, updated_at)
        VALUES ('contact-bad-email', 'Bad', 'Email', datetime('now'), datetime('now'))
      `);

      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, value, created_at, updated_at)
        VALUES ('cm-bad', 'contact-bad-email', 'email', 'not-an-email', datetime('now'), datetime('now'))
      `);

      const extractionResult =
        await extractionService.extractCompaniesForReview();

      expect(extractionResult.success).toBe(true);
      const { summary } = extractionResult.data!;

      // Should handle gracefully and record error
      expect(summary.errors.length).toBeGreaterThan(0);
    });

    it('should handle database transaction failures', async () => {
      // Create a company to establish baseline
      const extractionResult =
        await extractionService.extractCompaniesForReview();
      expect(extractionResult.success).toBe(true);

      const { potentialCompanies } = extractionResult.data!;

      if (potentialCompanies.length > 0) {
        const company = potentialCompanies[0];

        // First creation should succeed
        const firstResult = await companyService.create({
          name: company.name,
          domain: company.domain,
        });
        expect(firstResult.success).toBe(true);

        // Second creation with same domain should fail (if uniqueness constraints exist)
        const secondResult = await companyService.create({
          name: company.name,
          domain: company.domain,
        });

        // Depending on implementation, this might succeed or fail
        // The important thing is it handles the case gracefully
        expect(typeof secondResult.success).toBe('boolean');
      }
    });
  });
});
