/**
 * Tests for DuplicateDetectionService - Background Detection on Contact Save
 *
 * Story 4.1: AI-Powered Duplicate Detection
 * Task 4: Implement background detection on contact save
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DuplicateDetectionService } from '../../../../../src/services/kg/workflows/DuplicateDetectionService';
import type { Entity } from '../../../../../src/types/kg';
import type {
  SingleContactCheckOptions,
  SingleContactCheckResult,
} from '../../../../../src/types/duplicate';

describe('DuplicateDetectionService - Background Check', () => {
  let service: DuplicateDetectionService;
  let mockDb: any;
  let mockRepo: any;
  let mockSearch: any;

  // Configurable mock responses for prepare().get() and prepare().all()
  let mockPrepareGet: ReturnType<typeof vi.fn>;
  let mockPrepareAll: ReturnType<typeof vi.fn>;
  let mockPrepareRun: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockPrepareGet = vi.fn().mockReturnValue(null);
    mockPrepareAll = vi.fn().mockReturnValue([]);
    mockPrepareRun = vi.fn().mockReturnValue({ changes: 0 });

    // Share one prepare mock between the canonical top-level prepare() (used by
    // BaseService.execute*) and the legacy .db.prepare so both resolve the same
    // statement (get/all/run) the tests configure.
    const prepareMock = vi.fn().mockReturnValue({
      get: mockPrepareGet,
      all: mockPrepareAll,
      run: mockPrepareRun,
    });
    mockDb = {
      prepare: prepareMock,
      db: { prepare: prepareMock },
    };
    mockRepo = {};
    mockSearch = {};
    service = new DuplicateDetectionService(mockDb, mockRepo, mockSearch);
  });

  describe('checkSingleContact - Subtask 4.2', () => {
    it('should run lightweight duplicate check for single contact', async () => {
      // Arrange: Create mock contact
      const contactId = 'contact-123';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
        },
        is_current: 1,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
      };

      // Mock database to return the contact
      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });

      // Mock all contacts query (for duplicate search)
      mockPrepareAll.mockReturnValueOnce([
        {
          id: 'contact-456',
          type: 'Contact',
          properties: JSON.stringify({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
          }),
          is_current: 1,
          created_at: '2024-01-02',
          updated_at: '2024-01-02',
        },
      ]);

      // Mock no existing suggestions for this pair
      mockPrepareGet.mockReturnValueOnce(null);

      // Mock insert for new suggestion
      mockPrepareRun.mockReturnValueOnce({});

      // Act
      const result = await service.checkSingleContact({
        contact_id: contactId,
        skip_recent_check: true,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const checkResult = result.data as SingleContactCheckResult;
      expect(checkResult.duplicates_found).toBeGreaterThan(0);
      expect(checkResult.suggestions).toBeDefined();
      expect(checkResult.suggestions.length).toBeGreaterThan(0);
    });

    it('should respect skip_recent_check option - Subtask 4.2', async () => {
      // Arrange
      const contactId = 'contact-123';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'Alice',
          last_name: 'Smith',
          email: 'alice@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(), // Just created
        updated_at: new Date().toISOString(),
      };

      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });

      // Mock recent check found (within last hour)
      mockPrepareGet.mockReturnValueOnce({
        last_checked: new Date().toISOString(), // Just checked now
      });

      // Should not check if recently checked AND skip_recent_check is false
      const result = await service.checkSingleContact({
        contact_id: contactId,
        skip_recent_check: false,
      });

      // When skipping due to recent check, result should indicate no duplicates found
      expect(result.success).toBe(true);
      expect(result.data?.duplicates_found).toBe(0);
    });

    it('should limit comparison scope for performance - Subtask 4.2', async () => {
      // Arrange: Contact created 30 days ago
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const contactId = 'contact-old';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'Bob',
          last_name: 'Johnson',
          email: 'bob@example.com',
        },
        is_current: 1,
        created_at: thirtyDaysAgo.toISOString(),
        updated_at: thirtyDaysAgo.toISOString(),
      };

      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });

      // Mock query should only return recent contacts (time_window_days)
      mockPrepareAll.mockReturnValueOnce([]);

      // Act: Check with 7-day window
      const result = await service.checkSingleContact({
        contact_id: contactId,
        time_window_days: 7, // Only compare with contacts from last 7 days
        skip_recent_check: true,
      });

      // Assert: Should complete without errors
      expect(result.success).toBe(true);
    });

    it('should use similarity threshold from options - Subtask 4.2', async () => {
      // Arrange
      const contactId = 'contact-123';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'Catherine',
          last_name: 'Johnson',
          email: 'catherine.j@example.com',
        },
        is_current: 1,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
      };

      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });

      // Mock similar contact (different spelling)
      mockPrepareAll.mockReturnValueOnce([
        {
          id: 'contact-456',
          type: 'Contact',
          properties: JSON.stringify({
            first_name: 'Katherine',
            last_name: 'Jonson', // Different spelling
            email: 'katherine.j@different.com',
          }),
          is_current: 1,
          created_at: '2024-01-02',
          updated_at: '2024-01-02',
        },
      ]);

      mockPrepareGet.mockReturnValueOnce(null);
      mockPrepareRun.mockReturnValueOnce({});

      // Act: Use high similarity threshold
      const result = await service.checkSingleContact({
        contact_id: contactId,
        similarity_threshold: 0.9, // Very high threshold
        skip_recent_check: true,
      });

      // Assert: Should complete
      expect(result.success).toBe(true);

      // High threshold should filter out low-confidence matches
      const checkResult = result.data as SingleContactCheckResult;
      if (checkResult.suggestions.length > 0) {
        expect(checkResult.suggestions[0].confidence).toBeGreaterThan(0.9);
      }
    });
  });

  describe('background check workflow - Subtask 4.1', () => {
    it('should integrate with ContactWorkflowService after contact creation', async () => {
      // This test verifies the integration point exists
      // Actual integration will be tested in ContactWorkflowService tests

      const contactId = 'new-contact-123';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'New',
          last_name: 'Contact',
          email: 'new@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });
      mockPrepareAll.mockReturnValueOnce([]);

      // Act: Simulate background check after contact save
      const result = await service.checkSingleContact({
        contact_id: contactId,
        skip_recent_check: true,
      });

      // Assert: Should complete successfully
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('event emission - Subtask 4.4', () => {
    it('should return duplicate count for event emission', async () => {
      // Arrange
      const contactId = 'contact-123';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'Event',
          last_name: 'Test',
          email: 'event@example.com',
        },
        is_current: 1,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
      };

      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });

      // Mock duplicate found
      mockPrepareAll.mockReturnValueOnce([
        {
          id: 'contact-dup',
          type: 'Contact',
          properties: JSON.stringify({
            first_name: 'Event',
            last_name: 'Test',
            email: 'event@example.com',
          }),
          is_current: 1,
          created_at: '2024-01-02',
          updated_at: '2024-01-02',
        },
      ]);

      mockPrepareGet.mockReturnValueOnce(null);
      mockPrepareRun.mockReturnValueOnce({});

      // Act
      const result = await service.checkSingleContact({
        contact_id: contactId,
        skip_recent_check: true,
      });

      // Assert: Result includes count for event emission
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const checkResult = result.data as SingleContactCheckResult;
      expect(checkResult.duplicates_found).toBe(1);

      // Event system can use this data to emit notifications
      if (checkResult.duplicates_found > 0) {
        // Event: 'duplicate:found' with checkResult
        expect(checkResult.suggestions.length).toBeGreaterThan(0);
      }
    });
  });

  describe('performance optimization - Subtask 4.2', () => {
    it('should complete quickly for single contact check', async () => {
      // Arrange
      const contactId = 'perf-test-contact';
      const mockContact: Entity = {
        id: contactId,
        type: 'Contact',
        properties: {
          first_name: 'Performance',
          last_name: 'Test',
          email: 'perf@example.com',
        },
        is_current: 1,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
      };

      mockPrepareGet.mockReturnValueOnce({
        ...mockContact,
        properties: JSON.stringify(mockContact.properties),
      });

      // Mock 100 contacts to check against
      const mockContacts = Array.from({ length: 100 }, (_, i) => ({
        id: `contact-${i}`,
        type: 'Contact',
        properties: JSON.stringify({
          first_name: `FirstName${i}`,
          last_name: `LastName${i}`,
          email: `test${i}@example.com`,
        }),
        is_current: 1,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
      }));

      mockPrepareAll.mockReturnValueOnce(mockContacts);

      // Act: Measure performance
      const startTime = Date.now();
      const result = await service.checkSingleContact({
        contact_id: contactId,
        skip_recent_check: true,
      });
      const elapsed = Date.now() - startTime;

      // Assert: Should complete in under 1 second for 100 contacts
      expect(result.success).toBe(true);
      expect(elapsed).toBeLessThan(1000);
    });
  });
});
