/**
 * Simple unit tests for DuplicateDetectionService - Full Scan Functionality
 *
 * Story 4.1: AI-Powered Duplicate Detection
 * Task 1: Extend DuplicateDetectionService for full scan
 *
 * These tests verify the logic without full database setup to avoid migration issues
 */

import { describe, it, expect, vi } from 'vitest';
import { DuplicateDetectionService } from '../../../../../src/services/kg/workflows/DuplicateDetectionService';
import type { Entity } from '../../../../../src/types/kg';

describe('DuplicateDetectionService - Full Scan Logic', () => {
  describe('blocking algorithm - Subtask 1.2', () => {
    it('should create email domain blocks', () => {
      // Create mock service
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const contacts: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { email: 'user1@company-a.com', first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { email: 'user2@company-a.com', first_name: 'Jane', last_name: 'Doe' },
          is_current: 1,
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
        },
        {
          id: 'c3',
          type: 'Contact',
          properties: { email: 'user3@company-b.com', first_name: 'Bob', last_name: 'Smith' },
          is_current: 1,
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
        },
      ];

      // Access private method for testing (TypeScript hack)
      const blocks = (service as any).createBlocks(contacts);

      // Verify blocks created
      expect(blocks.size).toBeGreaterThan(0);

      // Contacts with same domain should be in same block
      const companyABlock = blocks.get('email:company-a.com');
      expect(companyABlock).toBeDefined();
      expect(companyABlock?.length).toBe(2);
      expect(companyABlock?.map((c: Entity) => c.id)).toContain('c1');
      expect(companyABlock?.map((c: Entity) => c.id)).toContain('c2');

      // Different domain should be in different block
      const companyBBlock = blocks.get('email:company-b.com');
      expect(companyBBlock).toBeDefined();
      expect(companyBBlock?.length).toBe(1);
      expect(companyBBlock?.[0].id).toBe('c3');
    });

    it('should create name prefix blocks', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const contacts: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { first_name: 'Alice', last_name: 'Anderson', email: 'a1@ex.com' },
          is_current: 1,
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { first_name: 'Albert', last_name: 'Andrews', email: 'a2@ex.com' },
          is_current: 1,
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
        },
        {
          id: 'c3',
          type: 'Contact',
          properties: { first_name: 'Bob', last_name: 'Brown', email: 'b1@ex.com' },
          is_current: 1,
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
        },
      ];

      const blocks = (service as any).createBlocks(contacts);

      // Contacts with names starting with 'And' should be in same block
      const andBlock = blocks.get('name:and');
      expect(andBlock).toBeDefined();
      expect(andBlock?.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('match confidence calculation - Subtask 2.4', () => {
    it('should calculate high confidence for email exact match', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const matchReasons = [
        {
          type: 'email_exact' as const,
          field: 'email',
          similarity: 1.0,
          details: 'Emails match',
        },
      ];

      const confidence = (service as any).calculateMultiStrategyConfidence(matchReasons);

      expect(confidence).toBeGreaterThan(0.9); // High confidence for email match
    });

    it('should calculate medium confidence for name fuzzy match', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const matchReasons = [
        {
          type: 'name_fuzzy' as const,
          field: 'first_name',
          similarity: 0.85,
          details: 'Names similar',
        },
      ];

      const confidence = (service as any).calculateMultiStrategyConfidence(matchReasons);

      expect(confidence).toBeGreaterThan(0.5);
      expect(confidence).toBeLessThan(0.9);
    });

    it('should combine multiple strategies with weights', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const matchReasons = [
        {
          type: 'email_exact' as const,
          field: 'email',
          similarity: 1.0,
          details: 'Emails match',
        },
        {
          type: 'name_fuzzy' as const,
          field: 'first_name',
          similarity: 0.9,
          details: 'Names similar',
        },
      ];

      const confidence = (service as any).calculateMultiStrategyConfidence(matchReasons);

      // Should be very high with both email and name matches
      expect(confidence).toBeGreaterThan(0.9);
    });
  });

  describe('pair key generation', () => {
    it('should create consistent pair keys regardless of order', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const key1 = (service as any).createPairKey('contact-a', 'contact-b');
      const key2 = (service as any).createPairKey('contact-b', 'contact-a');

      expect(key1).toBe(key2);
      expect(key1).toBe('contact-a:contact-b');
    });
  });

  describe('email domain extraction', () => {
    it('should extract domain from email', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const domain = (service as any).extractDomain('user@example.com');
      expect(domain).toBe('example.com');
    });

    it('should handle subdomain emails', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const domain = (service as any).extractDomain('user@mail.company.com');
      expect(domain).toBe('mail.company.com');
    });

    it('should return null for invalid email', () => {
      const mockDb = { all: vi.fn(), get: vi.fn(), run: vi.fn() } as any;
      const mockRepo = {} as any;
      const mockSearch = {} as any;

      const service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);

      const domain = (service as any).extractDomain('invalid-email');
      expect(domain).toBeNull();
    });
  });
});
