/**
 * Regression test for the deduplication bug
 * Ensures that "Roger Fedrer" is correctly detected as a duplicate of "Roger Federer"
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { StreamlinedContactWorkflow } from '../../src/services/contact/StreamlinedContactWorkflow';

describe('Deduplication Bug Regression Tests', () => {
  // Mock contact service with Roger Federer data
  const mockContactService = {
    async getAll() {
      return {
        success: true,
        data: [
          {
            id: '3cca2050-3968-49c9-ad99-e384647af540',
            first_name: 'Roger',
            last_name: 'Federer',
            display_name: 'Roger Federer',
            email: 'roger.federer@tennis.com',
            phone: '+41791234567',
            created_at: '1754240605448',
            updated_at: '1754240605448'
          }
        ]
      };
    }
  };

  const mockCompanyService = {
    async findOrCreateFromContactData() {
      return { success: true, data: null };
    }
  };

  const mockKnowledgeGraphService = {
    async createContact() {
      return { success: true, data: { id: 'kg-contact-id' } };
    }
  };

  // Test input with intentional typo
  const rogerFedrerInput = {
    firstName: 'Roger',
    lastName: 'Fedrer', // Intentional typo
    email: 'roger.fedrer@test.com',
    phone: '+41791234999'
  };

  describe('ContactDeduplicationService Direct Tests', () => {
    let deduplicationService: ContactDeduplicationService;

    beforeEach(async () => {
      deduplicationService = new ContactDeduplicationService(mockContactService as any);
      await deduplicationService.initialize();
    });

    it('should detect "Roger Fedrer" as duplicate of "Roger Federer" with high confidence', async () => {
      const result = await deduplicationService.checkForDuplicates(rogerFedrerInput);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90); // Should be ~97%
      expect(result.possibleDuplicates).toHaveLength(1);
      expect(result.possibleDuplicates[0].name).toBe('Roger Federer');
      expect(result.possibleDuplicates[0].id).toBe('3cca2050-3968-49c9-ad99-e384647af540');
      expect(result.reasoning).toContain('FuzzyMatching');
    });

    it('should have fuzzy matching strategy available even without vector services', async () => {
      const result = await deduplicationService.checkForDuplicates(rogerFedrerInput);

      expect(result.reasoning).not.toBe('No deduplication strategies available');
      expect(result.reasoning).toContain('FuzzyMatching');
    });

    it('should provide detailed confidence and matching fields', async () => {
      const result = await deduplicationService.checkForDuplicates(rogerFedrerInput);

      expect(result.possibleDuplicates[0].confidence).toBeGreaterThan(90);
      expect(result.possibleDuplicates[0].matchingFields).toContain('firstName');
      expect(result.possibleDuplicates[0].matchingFields).toContain('lastName');
    });
  });

  describe('StreamlinedContactWorkflow Integration Tests', () => {
    let workflow: StreamlinedContactWorkflow;
    let deduplicationService: ContactDeduplicationService;

    beforeEach(async () => {
      deduplicationService = new ContactDeduplicationService(mockContactService as any);
      await deduplicationService.initialize();

      workflow = new StreamlinedContactWorkflow(
        mockContactService as any,
        mockCompanyService as any,
        mockKnowledgeGraphService as any,
        deduplicationService
      );
    });

    it('should detect duplicates in the complete workflow', async () => {
      const result = await workflow.processContact(rogerFedrerInput);

      expect(result.success).toBe(true);
      expect(result.data.requiresConfirmation).toBe(true);
      expect(result.data.confirmationData?.duplicates).toHaveLength(1);
      expect(result.data.confirmationData?.duplicates[0].name).toBe('Roger Federer');
      expect(result.data.confirmationData?.duplicates[0].confidence).toBeGreaterThan(90);
    });

    it('should work even without vector deduplication service', async () => {
      // Test with basic deduplication service only
      const basicDeduplicationService = new ContactDeduplicationService(mockContactService as any);
      await basicDeduplicationService.initialize();

      const basicWorkflow = new StreamlinedContactWorkflow(
        mockContactService as any,
        mockCompanyService as any,
        mockKnowledgeGraphService as any,
        basicDeduplicationService
      );

      const result = await basicWorkflow.processContact(rogerFedrerInput);

      expect(result.success).toBe(true);
      expect(result.data.requiresConfirmation).toBe(true);
      expect(result.data.confirmationData?.duplicates).toHaveLength(1);
    });
  });

  describe('Edge Case Tests', () => {
    let deduplicationService: ContactDeduplicationService;

    beforeEach(async () => {
      deduplicationService = new ContactDeduplicationService(mockContactService as any);
      await deduplicationService.initialize();
    });

    it('should handle various typos in names', async () => {
      const testCases = [
        { firstName: 'Roger', lastName: 'Fedrer' }, // Single character difference
        { firstName: 'Rogar', lastName: 'Federer' }, // Different character
        { firstName: 'Roger', lastName: 'Fedrer' }, // Missing character
        { firstName: 'Rogger', lastName: 'Federer' }, // Extra character
      ];

      for (const testCase of testCases) {
        const result = await deduplicationService.checkForDuplicates({
          ...testCase,
          email: 'test@example.com'
        });

        expect(result.hasDuplicates).toBe(true);
        expect(result.confidence).toBeGreaterThan(80); // Should have reasonable confidence
      }
    });

    it('should not match completely different names', async () => {
      const result = await deduplicationService.checkForDuplicates({
        firstName: 'John',
        lastName: 'Smith',
        email: 'john.smith@example.com'
      });

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBeLessThan(70);
    });
  });

  describe('Service Availability Tests', () => {
    it('should create deduplication service without vector dependencies', async () => {
      // Test that service can be created with only contactService
      const basicService = new ContactDeduplicationService(mockContactService as any);
      await basicService.initialize();

      const result = await basicService.checkForDuplicates(rogerFedrerInput);

      expect(result.hasDuplicates).toBe(true);
      expect(result.reasoning).not.toBe('No deduplication strategies available');
    });

    it('should handle missing contact service gracefully', async () => {
      const serviceWithoutContacts = new ContactDeduplicationService(undefined);

      // Should not throw during initialization
      await expect(serviceWithoutContacts.initialize()).resolves.not.toThrow();

      // Should handle gracefully when no contacts available
      const result = await serviceWithoutContacts.checkForDuplicates(rogerFedrerInput);
      expect(result.hasDuplicates).toBe(false);
      expect(result.reasoning).toContain('No existing contacts');
    });
  });
});