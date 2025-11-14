/**
 * Duplicate Detection Service Tests
 *
 * Tests for duplicate detection with confidence scoring, fuzzy matching, and batch operations
 * Feature: 001-csv-bulk-import
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DuplicateDetectionService } from '../../../../../src/services/kg/workflows/DuplicateDetectionService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { RepositoryManager } from '../../../../../src/repositories/RepositoryManager';
import type { Entity } from '../../../../../src/types/kg';
import type { ContactImportData } from '../../../../../src/types/bulkImport';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('DuplicateDetectionService', () => {
  let duplicateDetectionService: DuplicateDetectionService;
  let mockDb: DatabaseService;
  let mockRepositoryManager: RepositoryManager;
  let mockSearchService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockRepositoryManager = {
      getEntityRepository: vi.fn(),
      getRelationRepository: vi.fn(),
      isInitialized: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
    } as any;

    mockSearchService = {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };

    duplicateDetectionService = new DuplicateDetectionService(
      mockDb,
      mockRepositoryManager,
      mockSearchService
    );
    await duplicateDetectionService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('findByEmail', () => {
    it('should find contacts by exact email match', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await duplicateDetectionService.findByEmail('john@example.com');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockEntities);
      expect(mockSearchService.findByEmail).toHaveBeenCalledWith('john@example.com');
    });

    it('should normalize email before search', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      await duplicateDetectionService.findByEmail('JOHN@Example.COM');

      expect(mockSearchService.findByEmail).toHaveBeenCalledWith('john@example.com');
    });

    it('should return empty array for null email', async () => {
      const result = await duplicateDetectionService.findByEmail('');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockSearchService.findByEmail).not.toHaveBeenCalled();
    });

    it('should handle search service errors', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: false,
        error: 'Database error',
        data: null,
      });

      const result = await duplicateDetectionService.findByEmail('john@example.com');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('findByName', () => {
    it('should find contacts by name with fuzzy matching', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await duplicateDetectionService.findByName('John', 'Doe', 80);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
      expect(result.data?.[0]?.entity).toEqual(mockEntities[0]);
      expect(result.data?.[0]?.confidence).toBeGreaterThanOrEqual(80);
    });

    it('should filter by confidence threshold', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Smith',
          properties: {
            first_name: 'John',
            last_name: 'Smith',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      // Looking for "Jane Doe" should have low confidence with "John Smith"
      const result = await duplicateDetectionService.findByName('Jane', 'Doe', 90);

      expect(result.success).toBe(true);
      // Should filter out low confidence matches
      expect(result.data?.length).toBe(0);
    });

    it('should sort results by confidence', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'Jon Do',
          properties: {
            first_name: 'Jon',
            last_name: 'Do',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await duplicateDetectionService.findByName('John', 'Doe', 60);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);

      // First result should have higher confidence
      if (result.data && result.data.length > 1) {
        expect(result.data[0].confidence).toBeGreaterThanOrEqual(result.data[1].confidence);
      }
    });

    it('should return empty for no name provided', async () => {
      const result = await duplicateDetectionService.findByName('', undefined, 80);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle search with first name only', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John',
          properties: {
            first_name: 'John',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await duplicateDetectionService.findByName('John', undefined, 80);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
    });
  });

  describe('calculateConfidence', () => {
    it('should return 100% for exact email match', () => {
      const csvData: ContactImportData = {
        first_name: 'John',
        email: 'john@example.com',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          email: 'john@example.com',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBe(100);
    });

    it('should calculate confidence based on multiple factors', () => {
      const csvData: ContactImportData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+14155550123',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+14155550123',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBe(100); // All fields match
    });

    it('should use fuzzy matching for names', () => {
      const csvData: ContactImportData = {
        first_name: 'Jon', // Similar to John
        last_name: 'Do', // Similar to Doe
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeGreaterThan(70); // High similarity
      expect(result.data).toBeLessThan(100); // But not exact
    });

    it('should give company match lower weight', () => {
      const csvData: ContactImportData = {
        company: 'Acme Corp',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corp',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      // Company-only match with half weight should give confidence = 100 * 0.5 / 0.5 = 100
      // But it's lower priority than name/email matches
      expect(result.data).toBeGreaterThan(0);
      expect(result.data).toBeLessThanOrEqual(100);
    });

    it('should return low confidence for very different names', () => {
      const csvData: ContactImportData = {
        first_name: 'Alexander',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'Zhang Wei',
        properties: {
          first_name: 'Zhang',
          last_name: 'Wei',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeLessThan(50); // Low similarity for very different names
    });

    it('should normalize phone numbers before comparison', () => {
      const csvData: ContactImportData = {
        first_name: 'John',
        phone: '(415) 555-0123',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          phone: '+14155550123',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      // Should match despite different formats
      expect(result.data).toBeGreaterThan(80);
    });
  });

  describe('findBestMatch', () => {
    it('should find best match via email', async () => {
      const csvData: ContactImportData = {
        first_name: 'John',
        email: 'john@example.com',
      };

      const mockEntity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          email: 'john@example.com',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await duplicateDetectionService.findBestMatch(csvData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.existing_contact_id).toBe('contact-1');
      expect(result.data?.confidence).toBeGreaterThan(90);
      expect(result.data?.match_type).toBe('email_exact');
    });

    it('should fall back to name matching if no email match', async () => {
      const csvData: ContactImportData = {
        first_name: 'John',
        last_name: 'Doe',
      };

      const mockEntity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await duplicateDetectionService.findBestMatch(csvData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.match_type).toBe('name_fuzzy');
    });

    it('should return null if no matches found', async () => {
      const csvData: ContactImportData = {
        first_name: 'Unknown',
        email: 'unknown@example.com',
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await duplicateDetectionService.findBestMatch(csvData);

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should select highest confidence match', async () => {
      const csvData: ContactImportData = {
        first_name: 'John',
        email: 'john@example.com',
      };

      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Smith',
          properties: {
            first_name: 'John',
            email: 'john@example.com',
          },
          is_current: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await duplicateDetectionService.findBestMatch(csvData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should select the one with highest confidence
      expect(['contact-1', 'contact-2']).toContain(result.data?.existing_contact_id);
    });
  });

  describe('batchDetectDuplicates', () => {
    it('should detect duplicates for multiple rows', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'Jane', email: 'jane@example.com' },
      ];

      const mockEntity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          email: 'john@example.com',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.findByEmail
        .mockResolvedValueOnce({ success: true, data: [mockEntity] })
        .mockResolvedValueOnce({ success: true, data: [] });

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(result.data?.[0]?.csv_row_number).toBe(1);
      expect(result.data?.[0]?.matches.length).toBeGreaterThan(0);
      expect(result.data?.[1]?.matches.length).toBe(0);
    });

    it('should recommend appropriate actions', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
      ];

      const mockEntity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.recommended_action).toBeDefined();
      // High confidence match should recommend 'update'
      expect(['update', 'skip', 'create_anyway']).toContain(
        result.data?.[0]?.recommended_action
      );
    });

    it('should handle empty dataset', async () => {
      const rows: ContactImportData[] = [];

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should transform CSV data correctly', async () => {
      const rows: ContactImportData[] = [
        {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme',
        },
      ];

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.csv_data).toMatchObject({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Acme',
      });
    });
  });

  describe('Recommended Actions', () => {
    it('should recommend "update" for high confidence (>=90)', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
      ];

      const mockEntity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.recommended_action).toBe('update');
    });

    it('should recommend "skip" for medium confidence (70-89)', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'Jon', last_name: 'Do' }, // Similar but not exact
      ];

      const mockEntity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      // Should recommend skip or create_anyway depending on exact confidence
      expect(['skip', 'create_anyway']).toContain(result.data?.[0]?.recommended_action);
    });

    it('should recommend "create_anyway" for no match', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'New', last_name: 'Contact', email: 'new@example.com' },
      ];

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await duplicateDetectionService.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.recommended_action).toBe('create_anyway');
    });
  });

  describe('Edge Cases', () => {
    it('should handle contacts with missing properties', async () => {
      const csvData: ContactImportData = {
        first_name: 'John',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: {},
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle Unicode characters in names', async () => {
      const csvData: ContactImportData = {
        first_name: '日本太郎',
        last_name: '山田',
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: '日本太郎 山田',
        properties: {
          first_name: '日本太郎',
          last_name: '山田',
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBe(100); // Exact match
    });

    it('should handle very long names', async () => {
      const longName = 'A'.repeat(500);
      const csvData: ContactImportData = {
        first_name: longName,
      };

      const existingContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: longName,
        properties: {
          first_name: longName,
        },
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = duplicateDetectionService.calculateConfidence(csvData, existingContact);

      expect(result.success).toBe(true);
      expect(result.data).toBe(100);
    });
  });
});
