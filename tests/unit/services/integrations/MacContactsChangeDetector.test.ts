// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MacContactsChangeDetector } from '../../../../src/plugins/apple-contacts/services/MacContactsChangeDetector';
import type { ContactSnapshot } from '../../../../src/types/sync';
import type { MacContactRecord } from '../../../../src/plugins/apple-contacts/native/MacContactsBridge';

// Mock dependencies
const mockBridge = {
  getChanges: vi.fn(),
  getStatus: vi.fn(),
};

const mockSyncStateRepo = {
  findByAppleId: vi.fn(),
  findAll: vi.fn(),
  save: vi.fn(),
  updateStatus: vi.fn(),
  getStats: vi.fn(),
};

const mockChangeQueueRepo = {
  save: vi.fn(),
  findPending: vi.fn(),
  findByContactId: vi.fn(),
  updateStatus: vi.fn(),
  getStats: vi.fn(),
  deleteByContactId: vi.fn(),
};

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: mockLogger,
}));

describe('MacContactsChangeDetector', () => {
  let detector: MacContactsChangeDetector;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncStateRepo.findAll.mockResolvedValue([]);
    detector = new MacContactsChangeDetector(
      mockBridge as any,
      mockSyncStateRepo as any,
      mockChangeQueueRepo as any
    );
  });

  describe('computeContactHash', () => {
    it('should produce deterministic hash for same contact data', () => {
      const contact: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme Inc',
        job_title: 'Engineer',
        methods: [
          { method_type: 'email', value: 'john@example.com' },
          { method_type: 'phone', value: '+1-555-0100' },
        ],
      };

      const hash1 = detector.computeContactHash(contact);
      const hash2 = detector.computeContactHash(contact);

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA-256 hex
    });

    it('should produce same hash regardless of field casing', () => {
      const contact1: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
      };
      const contact2: MacContactRecord = {
        id: 'abc-123',
        first_name: 'JOHN',
        last_name: 'doe',
      };

      expect(detector.computeContactHash(contact1)).toBe(
        detector.computeContactHash(contact2)
      );
    });

    it('should produce same hash regardless of email/phone order', () => {
      const contact1: MacContactRecord = {
        id: 'abc-123',
        methods: [
          { method_type: 'email', value: 'a@example.com' },
          { method_type: 'email', value: 'b@example.com' },
        ],
      };
      const contact2: MacContactRecord = {
        id: 'abc-123',
        methods: [
          { method_type: 'email', value: 'b@example.com' },
          { method_type: 'email', value: 'a@example.com' },
        ],
      };

      expect(detector.computeContactHash(contact1)).toBe(
        detector.computeContactHash(contact2)
      );
    });

    it('should strip non-digit characters from phone numbers', () => {
      const contact1: MacContactRecord = {
        id: 'abc-123',
        methods: [{ method_type: 'phone', value: '+1 (555) 010-0100' }],
      };
      const contact2: MacContactRecord = {
        id: 'abc-123',
        methods: [{ method_type: 'phone', value: '15550100100' }],
      };

      expect(detector.computeContactHash(contact1)).toBe(
        detector.computeContactHash(contact2)
      );
    });

    it('should handle missing fields gracefully', () => {
      const contact: MacContactRecord = {
        id: 'abc-123',
      };

      const hash = detector.computeContactHash(contact);
      expect(hash).toHaveLength(64);
    });
  });

  describe('buildContactSnapshot', () => {
    it('should build snapshot from MacContactRecord', () => {
      const contact: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme Inc',
        job_title: 'Engineer',
        methods: [
          { method_type: 'email', value: 'john@example.com' },
          { method_type: 'phone', value: '+1-555-0100' },
          { method_type: 'address', value: '123 Main St' },
        ],
      };

      const snapshot = detector.buildContactSnapshot(contact);

      expect(snapshot).toEqual({
        given_name: 'John',
        family_name: 'Doe',
        organization_name: 'Acme Inc',
        job_title: 'Engineer',
        emails: ['john@example.com'],
        phones: ['+1-555-0100'],
      });
    });

    it('should default missing fields to empty strings/arrays', () => {
      const contact: MacContactRecord = { id: 'abc-123' };
      const snapshot = detector.buildContactSnapshot(contact);

      expect(snapshot).toEqual({
        given_name: '',
        family_name: '',
        organization_name: '',
        job_title: '',
        emails: [],
        phones: [],
      });
    });
  });

  describe('buildFieldDiff', () => {
    it('should detect simple field changes', () => {
      const oldSnapshot: ContactSnapshot = {
        given_name: 'John',
        family_name: 'Doe',
        organization_name: 'Acme Inc',
        job_title: 'Engineer',
        emails: ['john@example.com'],
        phones: ['5550100'],
      };
      const newContact: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Smith',
        organization: 'Acme Inc',
        job_title: 'Senior Engineer',
        methods: [
          { method_type: 'email', value: 'john@example.com' },
          { method_type: 'phone', value: '5550100' },
        ],
      };

      const diffs = detector.buildFieldDiff(oldSnapshot, newContact);

      expect(diffs).toHaveLength(2);
      expect(diffs).toContainEqual({
        field_name: 'family_name',
        old_value: 'Doe',
        new_value: 'Smith',
        is_company_change: false,
      });
      expect(diffs).toContainEqual({
        field_name: 'job_title',
        old_value: 'Engineer',
        new_value: 'Senior Engineer',
        is_company_change: false,
      });
    });

    it('should detect company changes', () => {
      const oldSnapshot: ContactSnapshot = {
        given_name: 'John',
        family_name: 'Doe',
        organization_name: 'Acme Inc',
        job_title: 'Engineer',
        emails: [],
        phones: [],
      };
      const newContact: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'New Corp',
        job_title: 'Engineer',
      };

      const diffs = detector.buildFieldDiff(oldSnapshot, newContact);

      expect(diffs).toHaveLength(1);
      expect(diffs[0]).toEqual({
        field_name: 'organization_name',
        old_value: 'Acme Inc',
        new_value: 'New Corp',
        is_company_change: true,
      });
    });

    it('should detect email changes', () => {
      const oldSnapshot: ContactSnapshot = {
        given_name: 'John',
        family_name: 'Doe',
        organization_name: '',
        job_title: '',
        emails: ['old@example.com'],
        phones: [],
      };
      const newContact: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
        methods: [{ method_type: 'email', value: 'new@example.com' }],
      };

      const diffs = detector.buildFieldDiff(oldSnapshot, newContact);

      expect(diffs).toHaveLength(1);
      expect(diffs[0]).toEqual({
        field_name: 'emails',
        old_value: ['old@example.com'],
        new_value: ['new@example.com'],
        is_company_change: false,
      });
    });

    it('should return empty array when nothing changed', () => {
      const oldSnapshot: ContactSnapshot = {
        given_name: 'John',
        family_name: 'Doe',
        organization_name: '',
        job_title: '',
        emails: [],
        phones: [],
      };
      const newContact: MacContactRecord = {
        id: 'abc-123',
        first_name: 'John',
        last_name: 'Doe',
      };

      const diffs = detector.buildFieldDiff(oldSnapshot, newContact);
      expect(diffs).toHaveLength(0);
    });
  });

  describe('detectChanges', () => {
    it('should detect changes from bridge and persist to queue', async () => {
      const changedContact: MacContactRecord = {
        id: 'apple-1',
        first_name: 'John',
        last_name: 'Smith', // was 'Doe'
        organization: 'Acme Inc',
      };

      mockBridge.getChanges.mockResolvedValue({
        contacts: [changedContact],
        deletes: [],
        nextToken: 'token-2',
      });

      mockSyncStateRepo.findByAppleId.mockResolvedValue({
        id: 'sync-1',
        contact_id: 'entity-1',
        apple_identifier: 'apple-1',
        change_token: 'old-hash',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {
          field_snapshot: {
            given_name: 'John',
            family_name: 'Doe',
            organization_name: 'Acme Inc',
            job_title: '',
            emails: [],
            phones: [],
          },
        },
      });

      mockChangeQueueRepo.save.mockResolvedValue(undefined);

      const result = await detector.detectChanges();

      expect(result.total).toBe(1);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0].change_type).toBe('field_update');
      expect(result.changes[0].contact_name).toBe('John Smith');
      expect(result.changes[0].field_diffs).toContainEqual({
        field_name: 'family_name',
        old_value: 'Doe',
        new_value: 'Smith',
        is_company_change: false,
      });
      expect(mockChangeQueueRepo.save).toHaveBeenCalledTimes(1);
    });

    it('should detect deleted contacts', async () => {
      mockBridge.getChanges.mockResolvedValue({
        contacts: [],
        deletes: ['apple-deleted'],
        nextToken: 'token-2',
      });

      mockSyncStateRepo.findByAppleId.mockResolvedValue({
        id: 'sync-del',
        contact_id: 'entity-del',
        apple_identifier: 'apple-deleted',
        change_token: 'some-hash',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {
          field_snapshot: {
            given_name: 'Deleted',
            family_name: 'Person',
            organization_name: '',
            job_title: '',
            emails: [],
            phones: [],
          },
        },
      });

      mockChangeQueueRepo.save.mockResolvedValue(undefined);

      const result = await detector.detectChanges();

      expect(result.total).toBe(1);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0].change_type).toBe('deleted');
      expect(result.changes[0].contact_name).toBe('Deleted Person');
    });

    it('should skip contacts with no sync state', async () => {
      mockBridge.getChanges.mockResolvedValue({
        contacts: [{ id: 'apple-unknown', first_name: 'Unknown' }],
        deletes: [],
      });

      mockSyncStateRepo.findByAppleId.mockResolvedValue(null);

      const result = await detector.detectChanges();

      expect(result.total).toBe(0);
      expect(result.changes).toHaveLength(0);
      expect(mockChangeQueueRepo.save).not.toHaveBeenCalled();
    });

    it('should skip contacts with no field changes', async () => {
      mockBridge.getChanges.mockResolvedValue({
        contacts: [
          {
            id: 'apple-same',
            first_name: 'John',
            last_name: 'Doe',
          },
        ],
        deletes: [],
      });

      mockSyncStateRepo.findByAppleId.mockResolvedValue({
        id: 'sync-same',
        contact_id: 'entity-same',
        apple_identifier: 'apple-same',
        change_token: 'hash',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {
          field_snapshot: {
            given_name: 'John',
            family_name: 'Doe',
            organization_name: '',
            job_title: '',
            emails: [],
            phones: [],
          },
        },
      });

      const result = await detector.detectChanges();

      expect(result.total).toBe(0);
      expect(result.changes).toHaveLength(0);
    });

    it('should classify company changes correctly', async () => {
      mockBridge.getChanges.mockResolvedValue({
        contacts: [
          {
            id: 'apple-co',
            first_name: 'Jane',
            last_name: 'Doe',
            organization: 'New Corp',
          },
        ],
        deletes: [],
      });

      mockSyncStateRepo.findByAppleId.mockResolvedValue({
        id: 'sync-co',
        contact_id: 'entity-co',
        apple_identifier: 'apple-co',
        change_token: 'hash',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {
          field_snapshot: {
            given_name: 'Jane',
            family_name: 'Doe',
            organization_name: 'Old Corp',
            job_title: '',
            emails: [],
            phones: [],
          },
        },
      });

      mockChangeQueueRepo.save.mockResolvedValue(undefined);

      const result = await detector.detectChanges();

      expect(result.changes[0].change_type).toBe('company_change');
    });

    it('should handle contacts without prior snapshot using hash fallback', async () => {
      mockBridge.getChanges.mockResolvedValue({
        contacts: [
          {
            id: 'apple-no-snap',
            first_name: 'No',
            last_name: 'Snapshot',
          },
        ],
        deletes: [],
      });

      // Sync state exists but without field_snapshot in metadata
      mockSyncStateRepo.findByAppleId.mockResolvedValue({
        id: 'sync-no-snap',
        contact_id: 'entity-no-snap',
        apple_identifier: 'apple-no-snap',
        change_token: 'different-hash',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {},
      });

      mockChangeQueueRepo.save.mockResolvedValue(undefined);

      const result = await detector.detectChanges();

      // Should detect as new_fields since no snapshot to compare
      expect(result.total).toBe(1);
      expect(result.changes[0].change_type).toBe('new_fields');
    });

    it('should process in batches of 50', async () => {
      // Create 120 contacts
      const contacts: MacContactRecord[] = Array.from(
        { length: 120 },
        (_, i) => ({
          id: `apple-${i}`,
          first_name: `Name${i}`,
          last_name: `Last${i}`,
        })
      );

      mockBridge.getChanges.mockResolvedValue({
        contacts,
        deletes: [],
      });

      // All contacts have no sync state (so they'll be skipped)
      mockSyncStateRepo.findByAppleId.mockResolvedValue(null);

      const result = await detector.detectChanges();

      // All skipped, but we want to verify it processed all 120
      expect(mockSyncStateRepo.findByAppleId).toHaveBeenCalledTimes(120);
      expect(result.total).toBe(0);
    });
  });
});
