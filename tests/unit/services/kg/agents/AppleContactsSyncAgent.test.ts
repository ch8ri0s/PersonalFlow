/**
 * Comprehensive Apple Contacts Sync Agent Tests
 * Tests all 4 agents + orchestrator with edge cases
 * Target: >90% code coverage for agent system
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ContactValidationAgent,
  DuplicateDetectionAgent,
  FieldMappingAgent,
  ConflictResolutionAgent,
  AppleContactsSyncAgentOrchestrator,
} from '../../../../../src/services/kg/agents/AppleContactsSyncAgent';
import type { AppleContact } from '../../../../../src/services/kg/integrations/AppleContactsSyncService';
import type { Entity } from '../../../../../src/services/kg/EntityServiceFacade';

describe('ContactValidationAgent', () => {
  let agent: ContactValidationAgent;

  beforeEach(() => {
    agent = new ContactValidationAgent();
  });

  describe('canEnhance', () => {
    it('should return true for valid contact with identifier and name', () => {
      const contact: AppleContact = {
        identifier: 'apple-123',
        givenName: 'John',
        familyName: 'Doe',
      };

      expect(agent.canEnhance(contact)).toBe(true);
    });

    it('should return true for contact with identifier and email only', () => {
      const contact: AppleContact = {
        identifier: 'apple-456',
        emailAddresses: [{ label: 'work', value: 'john@example.com' }],
      };

      expect(agent.canEnhance(contact)).toBe(true);
    });

    it('should return false for contact without identifier', () => {
      const contact: any = {
        givenName: 'John',
        familyName: 'Doe',
      };

      expect(agent.canEnhance(contact)).toBe(false);
    });

    it('should return false for contact with identifier but no name or email', () => {
      const contact: AppleContact = {
        identifier: 'apple-789',
      };

      expect(agent.canEnhance(contact)).toBe(false);
    });

    it('should return true for contact with only givenName', () => {
      const contact: AppleContact = {
        identifier: 'apple-101',
        givenName: 'Madonna',
      };

      expect(agent.canEnhance(contact)).toBe(true);
    });

    it('should return true for contact with only familyName', () => {
      const contact: AppleContact = {
        identifier: 'apple-102',
        familyName: 'Cher',
      };

      expect(agent.canEnhance(contact)).toBe(true);
    });
  });

  describe('enhance', () => {
    it('should validate contact with full data and return high confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-200',
        givenName: 'John',
        familyName: 'Doe',
        organizationName: 'Acme Corp',
        emailAddresses: [{ label: 'work', value: 'john@acme.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+1234567890' }],
      };

      const result = await agent.enhance(contact);

      expect(result.confidence).toBe(1.0);
      expect(result.warnings).toHaveLength(0);
      expect(result.suggestions).toHaveLength(0);
    });

    it('should warn about missing name and reduce confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-201',
        emailAddresses: [{ label: 'work', value: 'noname@example.com' }],
      };

      const result = await agent.enhance(contact);

      expect(result.confidence).toBeLessThan(1.0);
      expect(result.warnings).toContain('Contact has no name - using email or phone as identifier');
    });

    it('should warn about missing contact methods and reduce confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-202',
        givenName: 'John',
        familyName: 'Doe',
      };

      const result = await agent.enhance(contact);

      expect(result.confidence).toBeLessThan(1.0);
      expect(result.warnings).toContain('Contact has no contact methods');
    });

    it('should detect invalid email format', async () => {
      const contact: AppleContact = {
        identifier: 'apple-203',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [
          { label: 'work', value: 'invalid-email' },
          { label: 'home', value: 'john@example.com' },
        ],
      };

      const result = await agent.enhance(contact);

      expect(result.confidence).toBeLessThan(1.0);
      expect(result.warnings.some(w => w.includes('Invalid email format'))).toBe(true);
    });

    it('should suggest company extraction from email domain', async () => {
      const contact: AppleContact = {
        identifier: 'apple-204',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ label: 'work', value: 'john@acme.com' }],
      };

      const result = await agent.enhance(contact);

      expect(result.suggestions).toContain('Company can be extracted from email domain');
    });

    it('should handle multiple invalid emails', async () => {
      const contact: AppleContact = {
        identifier: 'apple-205',
        givenName: 'Test',
        familyName: 'User',
        emailAddresses: [
          { label: 'work', value: 'not-an-email' },
          { label: 'home', value: '@nodomain' },
          { label: 'other', value: 'spaces in email@test.com' },
        ],
      };

      const result = await agent.enhance(contact);

      expect(result.warnings.length).toBeGreaterThanOrEqual(3);
      expect(result.confidence).toBeLessThan(0.8);
    });

    it('should compound confidence penalties for multiple issues', async () => {
      const contact: AppleContact = {
        identifier: 'apple-206',
        emailAddresses: [{ label: 'work', value: 'invalid-email' }],
      };

      const result = await agent.enhance(contact);

      // Should have penalties for: no name (0.7), no contact methods (0.8), invalid email (0.9)
      expect(result.confidence).toBeLessThan(0.6);
    });
  });

  describe('getConfidence', () => {
    it('should return base confidence score', () => {
      expect(agent.getConfidence()).toBe(0.95);
    });
  });
});

describe('DuplicateDetectionAgent', () => {
  let agent: DuplicateDetectionAgent;
  let mockSearchService: any;

  beforeEach(() => {
    mockSearchService = {
      findByEmail: vi.fn(),
      findDuplicateContacts: vi.fn(),
      findByPhone: vi.fn(),
    };

    agent = new DuplicateDetectionAgent(mockSearchService);
  });

  describe('canEnhance', () => {
    it('should return true for contact with name', () => {
      const contact: AppleContact = {
        identifier: 'apple-300',
        givenName: 'John',
        familyName: 'Doe',
      };

      expect(agent.canEnhance(contact)).toBe(true);
    });

    it('should return true for contact with email only', () => {
      const contact: AppleContact = {
        identifier: 'apple-301',
        emailAddresses: [{ label: 'work', value: 'john@example.com' }],
      };

      expect(agent.canEnhance(contact)).toBe(true);
    });

    it('should return false for contact without identifiable information', () => {
      const contact: AppleContact = {
        identifier: 'apple-302',
        note: 'Some notes',
      };

      expect(agent.canEnhance(contact)).toBe(false);
    });
  });

  describe('enhance - Email Matching Strategy', () => {
    it('should detect exact email match with high confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-400',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ label: 'work', value: 'john@example.com' }],
      };

      const mockEntity: Entity = {
        id: 'entity-1',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(true);
      expect(result.confidence).toBe(0.95);
      expect(result.duplicate_entities).toHaveLength(1);
      expect(result.merge_recommendation).toBe('auto_merge');
      expect(result.reasoning).toContain('Exact email match');
    });

    it('should check only primary email for duplicates', async () => {
      const contact: AppleContact = {
        identifier: 'apple-401',
        givenName: 'Jane',
        familyName: 'Smith',
        emailAddresses: [
          { label: 'work', value: 'jane@work.com' },
          { label: 'home', value: 'jane@home.com' },
        ],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: false,
        data: [],
      });

      await agent.enhance(contact);

      // Should only check first email
      expect(mockSearchService.findByEmail).toHaveBeenCalledTimes(1);
      expect(mockSearchService.findByEmail).toHaveBeenCalledWith('jane@work.com');
    });

    it('should handle empty email search results', async () => {
      const contact: AppleContact = {
        identifier: 'apple-402',
        givenName: 'New',
        familyName: 'User',
        emailAddresses: [{ label: 'work', value: 'new@example.com' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(false);
      expect(result.confidence).toBe(0.9);
      expect(result.reasoning).toBe('No duplicates detected');
    });
  });

  describe('enhance - Name Matching Strategy', () => {
    it('should detect name match with medium confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-500',
        givenName: 'Alice',
        familyName: 'Johnson',
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const mockEntity: Entity = {
        id: 'entity-2',
        type: 'Contact',
        name: 'Alice Johnson',
        properties: { first_name: 'Alice', last_name: 'Johnson' },
        confidence: 0.85,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(true);
      expect(result.confidence).toBe(0.75);
      expect(result.duplicate_entities).toHaveLength(1);
      expect(result.merge_recommendation).toBe('manual_review');
      expect(result.reasoning).toContain('Name match found');
    });

    it('should filter out low confidence name matches', async () => {
      const contact: AppleContact = {
        identifier: 'apple-501',
        givenName: 'Bob',
        familyName: 'Smith',
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const lowConfidenceEntity: Entity = {
        id: 'entity-3',
        type: 'Contact',
        name: 'Bob Smith',
        properties: { first_name: 'Bob', last_name: 'Smith' },
        confidence: 0.5,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: [lowConfidenceEntity],
      });

      mockSearchService.findByPhone.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(false);
      expect(result.duplicate_entities).toHaveLength(0);
    });

    it('should recommend skip for multiple name matches', async () => {
      const contact: AppleContact = {
        identifier: 'apple-502',
        givenName: 'John',
        familyName: 'Smith', // Common name
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const multipleMatches: Entity[] = [
        {
          id: 'entity-4',
          type: 'Contact',
          name: 'John Smith',
          properties: { first_name: 'John', last_name: 'Smith' },
          confidence: 0.9,
          is_current: 1,
          created_at: new Date(),
          updated_at: new Date(),
        },
        {
          id: 'entity-5',
          type: 'Contact',
          name: 'John Smith Jr',
          properties: { first_name: 'John', last_name: 'Smith' },
          confidence: 0.8,
          is_current: 1,
          created_at: new Date(),
          updated_at: new Date(),
        },
      ];

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: multipleMatches,
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(true);
      expect(result.merge_recommendation).toBe('skip');
      expect(result.duplicate_entities).toHaveLength(2);
    });

    it('should skip name matching if no name provided', async () => {
      const contact: AppleContact = {
        identifier: 'apple-503',
        emailAddresses: [{ label: 'work', value: 'test@example.com' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.findByPhone.mockResolvedValue({
        success: true,
        data: [],
      });

      await agent.enhance(contact);

      expect(mockSearchService.findDuplicateContacts).not.toHaveBeenCalled();
    });
  });

  describe('enhance - Phone Matching Strategy', () => {
    it('should detect phone match with medium-low confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-600',
        givenName: 'Charlie',
        familyName: 'Brown',
        phoneNumbers: [{ label: 'mobile', value: '+1234567890' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: [],
      });

      const mockEntity: Entity = {
        id: 'entity-6',
        type: 'Contact',
        name: 'Charlie Brown',
        properties: { first_name: 'Charlie', last_name: 'Brown' },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      mockSearchService.findByPhone.mockResolvedValue({
        success: true,
        data: [mockEntity],
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(true);
      expect(result.confidence).toBe(0.65);
      expect(result.duplicate_entities).toHaveLength(1);
      expect(result.merge_recommendation).toBe('manual_review');
      expect(result.reasoning).toContain('Phone number match');
    });

    it('should check only primary phone number', async () => {
      const contact: AppleContact = {
        identifier: 'apple-601',
        givenName: 'Test',
        familyName: 'User',
        phoneNumbers: [
          { label: 'mobile', value: '+1111111111' },
          { label: 'work', value: '+2222222222' },
        ],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: [],
      });

      mockSearchService.findByPhone.mockResolvedValue({
        success: true,
        data: [],
      });

      await agent.enhance(contact);

      expect(mockSearchService.findByPhone).toHaveBeenCalledTimes(1);
      expect(mockSearchService.findByPhone).toHaveBeenCalledWith('+1111111111');
    });
  });

  describe('enhance - Error Handling', () => {
    it('should handle search service errors gracefully', async () => {
      const contact: AppleContact = {
        identifier: 'apple-700',
        givenName: 'Error',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'error@test.com' }],
      };

      mockSearchService.findByEmail.mockRejectedValue(new Error('Database error'));

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(false);
      expect(result.confidence).toBe(0.0);
      expect(result.reasoning).toContain('Detection failed');
    });

    it('should handle failed search results', async () => {
      const contact: AppleContact = {
        identifier: 'apple-701',
        givenName: 'Fail',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'fail@test.com' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: false,
        error: 'Search failed',
      });

      mockSearchService.findDuplicateContacts.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await agent.enhance(contact);

      expect(result.is_duplicate).toBe(false);
    });
  });

  describe('getConfidence', () => {
    it('should return base confidence score', () => {
      expect(agent.getConfidence()).toBe(0.85);
    });
  });
});

describe('FieldMappingAgent', () => {
  let agent: FieldMappingAgent;

  beforeEach(() => {
    agent = new FieldMappingAgent();
  });

  describe('canEnhance', () => {
    it('should always return true', () => {
      expect(agent.canEnhance({})).toBe(true);
      expect(agent.canEnhance({ identifier: 'test' })).toBe(true);
    });
  });

  describe('enhance', () => {
    it('should map all name fields correctly', async () => {
      const contact: AppleContact = {
        identifier: 'apple-800',
        givenName: 'First',
        middleName: 'Middle',
        familyName: 'Last',
      };

      const result = await agent.enhance(contact);

      expect(result.confidence).toBe(1.0);
      expect(result.field_mappings).toHaveLength(3);

      const givenNameMapping = result.field_mappings.find(
        (m) => m.source_field === 'givenName'
      );
      expect(givenNameMapping?.target_field).toBe('first_name');
      expect(givenNameMapping?.value).toBe('First');
      expect(givenNameMapping?.confidence).toBe(1.0);

      const middleNameMapping = result.field_mappings.find(
        (m) => m.source_field === 'middleName'
      );
      expect(middleNameMapping?.target_field).toBe('middle_name');
      expect(middleNameMapping?.value).toBe('Middle');

      const familyNameMapping = result.field_mappings.find(
        (m) => m.source_field === 'familyName'
      );
      expect(familyNameMapping?.target_field).toBe('last_name');
      expect(familyNameMapping?.value).toBe('Last');
    });

    it('should map organization fields with correct confidence', async () => {
      const contact: AppleContact = {
        identifier: 'apple-801',
        organizationName: 'Acme Corp',
        jobTitle: 'Software Engineer',
        departmentName: 'Engineering',
      };

      const result = await agent.enhance(contact);

      const orgMapping = result.field_mappings.find(
        (m) => m.source_field === 'organizationName'
      );
      expect(orgMapping?.target_field).toBe('company');
      expect(orgMapping?.value).toBe('Acme Corp');
      expect(orgMapping?.confidence).toBe(0.95);

      const titleMapping = result.field_mappings.find(
        (m) => m.source_field === 'jobTitle'
      );
      expect(titleMapping?.target_field).toBe('title');
      expect(titleMapping?.confidence).toBe(0.95);

      const deptMapping = result.field_mappings.find(
        (m) => m.source_field === 'departmentName'
      );
      expect(deptMapping?.target_field).toBe('department');
      expect(deptMapping?.confidence).toBe(0.9);
    });

    it('should map notes field', async () => {
      const contact: AppleContact = {
        identifier: 'apple-802',
        note: 'Important client',
      };

      const result = await agent.enhance(contact);

      const noteMapping = result.field_mappings.find((m) => m.source_field === 'note');
      expect(noteMapping?.target_field).toBe('notes');
      expect(noteMapping?.value).toBe('Important client');
      expect(noteMapping?.confidence).toBe(1.0);
    });

    it('should build enriched_data from field mappings', async () => {
      const contact: AppleContact = {
        identifier: 'apple-803',
        givenName: 'John',
        familyName: 'Doe',
        organizationName: 'Test Corp',
      };

      const result = await agent.enhance(contact);

      expect(result.enriched_data.first_name).toBe('John');
      expect(result.enriched_data.last_name).toBe('Doe');
      expect(result.enriched_data.company).toBe('Test Corp');
    });

    it('should handle contact with no mappable fields', async () => {
      const contact: AppleContact = {
        identifier: 'apple-804',
        imageData: Buffer.from('test'),
      };

      const result = await agent.enhance(contact);

      expect(result.field_mappings).toHaveLength(0);
      expect(result.confidence).toBe(1.0);
    });

    it('should handle partial field data', async () => {
      const contact: AppleContact = {
        identifier: 'apple-805',
        givenName: 'OnlyFirst',
      };

      const result = await agent.enhance(contact);

      expect(result.field_mappings).toHaveLength(1);
      expect(result.enriched_data.first_name).toBe('OnlyFirst');
      expect(result.enriched_data.last_name).toBeUndefined();
    });
  });

  describe('getConfidence', () => {
    it('should return base confidence score', () => {
      expect(agent.getConfidence()).toBe(0.9);
    });
  });
});

describe('ConflictResolutionAgent', () => {
  let agent: ConflictResolutionAgent;

  beforeEach(() => {
    agent = new ConflictResolutionAgent();
  });

  describe('canEnhance', () => {
    it('should return true when both local and apple data provided', () => {
      const data = {
        local: {} as Entity,
        apple: {} as AppleContact,
      };

      expect(agent.canEnhance(data)).toBe(true);
    });

    it('should return false when local data missing', () => {
      const data = {
        local: null,
        apple: {} as AppleContact,
      };

      expect(agent.canEnhance(data as any)).toBe(false);
    });

    it('should return false when apple data missing', () => {
      const data = {
        local: {} as Entity,
        apple: null,
      };

      expect(agent.canEnhance(data as any)).toBe(false);
    });
  });

  describe('enhance - No Conflicts', () => {
    it('should detect no conflicts when data matches', async () => {
      const local: Entity = {
        id: 'entity-900',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corp',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-900',
        givenName: 'John',
        familyName: 'Doe',
        organizationName: 'Acme Corp',
      };

      const result = await agent.enhance({ local, apple });

      expect(result.resolution).toBe('keep_local');
      expect(result.confidence).toBe(1.0);
      expect(result.reasoning).toBe('No conflicts detected');
    });
  });

  describe('enhance - Conflict Detection', () => {
    it('should detect first name conflict', async () => {
      const local: Entity = {
        id: 'entity-901',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-901',
        givenName: 'Jonathan', // Different
        familyName: 'Doe',
      };

      const result = await agent.enhance({ local, apple, strategy: 'manual' });

      expect(result.resolution).toBe('merge');
      expect(result.reasoning).toContain('first_name');
    });

    it('should detect multiple field conflicts', async () => {
      const local: Entity = {
        id: 'entity-902',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'OldCorp',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-902',
        givenName: 'Jon',
        familyName: 'Doe',
        organizationName: 'NewCorp',
      };

      const result = await agent.enhance({ local, apple, strategy: 'manual' });

      expect(result.resolution).toBe('merge');
      expect(result.reasoning).toContain('first_name');
      expect(result.reasoning).toContain('company');
    });
  });

  describe('enhance - Strategy: prefer_local', () => {
    it('should keep local data on conflict', async () => {
      const local: Entity = {
        id: 'entity-1000',
        type: 'Contact',
        name: 'Alice Smith',
        properties: {
          first_name: 'Alice',
          last_name: 'Smith',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-1000',
        givenName: 'Alicia',
        familyName: 'Smith',
      };

      const result = await agent.enhance({ local, apple, strategy: 'prefer_local' });

      expect(result.resolution).toBe('keep_local');
      expect(result.confidence).toBe(0.9);
      expect(result.reasoning).toContain('Keeping local data');
    });
  });

  describe('enhance - Strategy: prefer_apple', () => {
    it('should keep Apple data on conflict', async () => {
      const local: Entity = {
        id: 'entity-1100',
        type: 'Contact',
        name: 'Bob Jones',
        properties: {
          first_name: 'Bob',
          last_name: 'Jones',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-1100',
        givenName: 'Robert',
        familyName: 'Jones',
      };

      const result = await agent.enhance({ local, apple, strategy: 'prefer_apple' });

      expect(result.resolution).toBe('keep_apple');
      expect(result.confidence).toBe(0.9);
      expect(result.reasoning).toContain('Keeping Apple data');
    });
  });

  describe('enhance - Strategy: newest', () => {
    it('should prefer Apple data when it is newer', async () => {
      const oldDate = new Date('2024-01-01T00:00:00Z');
      const newDate = new Date('2024-06-01T00:00:00Z');

      const local: Entity = {
        id: 'entity-1200',
        type: 'Contact',
        name: 'Charlie Brown',
        properties: {
          first_name: 'Charlie',
          last_name: 'Brown',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: oldDate,
        updated_at: oldDate,
      };

      const apple: AppleContact = {
        identifier: 'apple-1200',
        givenName: 'Charles',
        familyName: 'Brown',
        modificationDate: newDate,
      };

      const result = await agent.enhance({ local, apple, strategy: 'newest' });

      expect(result.resolution).toBe('keep_apple');
      expect(result.confidence).toBe(0.85);
      expect(result.reasoning).toContain('Apple data is newer');
    });

    it('should prefer local data when it is newer', async () => {
      const newDate = new Date('2024-06-01T00:00:00Z');
      const oldDate = new Date('2024-01-01T00:00:00Z');

      const local: Entity = {
        id: 'entity-1201',
        type: 'Contact',
        name: 'Diana Prince',
        properties: {
          first_name: 'Diana',
          last_name: 'Prince',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: newDate,
        updated_at: newDate,
      };

      const apple: AppleContact = {
        identifier: 'apple-1201',
        givenName: 'Di',
        familyName: 'Prince',
        modificationDate: oldDate,
      };

      const result = await agent.enhance({ local, apple, strategy: 'newest' });

      expect(result.resolution).toBe('keep_local');
      expect(result.confidence).toBe(0.85);
      expect(result.reasoning).toContain('Local data is newer');
    });

    it('should handle missing modification dates', async () => {
      const local: Entity = {
        id: 'entity-1202',
        type: 'Contact',
        name: 'Test User',
        properties: {
          first_name: 'Test',
          last_name: 'User',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: undefined,
      };

      const apple: AppleContact = {
        identifier: 'apple-1202',
        givenName: 'Testing',
        familyName: 'User',
      };

      const result = await agent.enhance({ local, apple, strategy: 'newest' });

      expect(result.resolution).toMatch(/keep_apple|keep_local/);
    });
  });

  describe('enhance - Strategy: manual', () => {
    it('should request manual review with merged data', async () => {
      const local: Entity = {
        id: 'entity-1300',
        type: 'Contact',
        name: 'Eve Adams',
        properties: {
          first_name: 'Eve',
          last_name: 'Adams',
          company: 'TechCorp',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-1300',
        givenName: 'Eva',
        familyName: 'Adams',
        organizationName: 'TechCorp Inc',
      };

      const result = await agent.enhance({ local, apple, strategy: 'manual' });

      expect(result.resolution).toBe('merge');
      expect(result.confidence).toBe(0.5);
      expect(result.merged_data).toBeDefined();
      expect(result.merged_data._apple_conflicts).toBeDefined();
      expect(result.merged_data._apple_data).toEqual(apple);
      expect(result.reasoning).toContain('Manual review required');
    });
  });

  describe('getConfidence', () => {
    it('should return base confidence score', () => {
      expect(agent.getConfidence()).toBe(0.8);
    });
  });
});

describe('AppleContactsSyncAgentOrchestrator', () => {
  let orchestrator: AppleContactsSyncAgentOrchestrator;
  let mockSearchService: any;

  beforeEach(() => {
    mockSearchService = {
      findByEmail: vi.fn(),
      findDuplicateContacts: vi.fn(),
      findByPhone: vi.fn(),
    };

    orchestrator = new AppleContactsSyncAgentOrchestrator(mockSearchService);
  });

  describe('processAppleContact', () => {
    it('should process contact through all agents', async () => {
      const contact: AppleContact = {
        identifier: 'apple-orch-1',
        givenName: 'Orchestrator',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'orch@test.com' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await orchestrator.processAppleContact(contact);

      expect(result.validation).toBeDefined();
      expect(result.duplicates).toBeDefined();
      expect(result.mapping).toBeDefined();
    });

    it('should validate contact data', async () => {
      const contact: AppleContact = {
        identifier: 'apple-orch-2',
        givenName: 'Valid',
        familyName: 'Contact',
        emailAddresses: [{ label: 'work', value: 'valid@test.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+1234567890' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await orchestrator.processAppleContact(contact);

      expect(result.validation.confidence).toBe(1.0);
      expect(result.validation.warnings).toHaveLength(0);
    });

    it('should check for duplicates when enabled', async () => {
      const contact: AppleContact = {
        identifier: 'apple-orch-3',
        givenName: 'Duplicate',
        familyName: 'Check',
        emailAddresses: [{ label: 'work', value: 'dupe@test.com' }],
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await orchestrator.processAppleContact(contact, {
        check_duplicates: true,
      });

      expect(result.duplicates).toBeDefined();
      expect(mockSearchService.findByEmail).toHaveBeenCalled();
    });

    it('should skip duplicate check when disabled', async () => {
      const contact: AppleContact = {
        identifier: 'apple-orch-4',
        givenName: 'No',
        familyName: 'Dupes',
      };

      const result = await orchestrator.processAppleContact(contact, {
        check_duplicates: false,
      });

      expect(result.duplicates).toBeUndefined();
      expect(mockSearchService.findByEmail).not.toHaveBeenCalled();
    });

    it('should map all fields', async () => {
      const contact: AppleContact = {
        identifier: 'apple-orch-5',
        givenName: 'Field',
        familyName: 'Mapper',
        organizationName: 'MapCorp',
        jobTitle: 'Developer',
      };

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await orchestrator.processAppleContact(contact);

      expect(result.mapping.field_mappings.length).toBeGreaterThan(0);
      expect(result.mapping.enriched_data.first_name).toBe('Field');
      expect(result.mapping.enriched_data.company).toBe('MapCorp');
    });
  });

  describe('resolveConflict', () => {
    it('should resolve conflict between local and Apple data', async () => {
      const local: Entity = {
        id: 'entity-orch-1',
        type: 'Contact',
        name: 'Conflict Test',
        properties: {
          first_name: 'Conflict',
          last_name: 'Test',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-orch-conflict',
        givenName: 'Conflicted',
        familyName: 'Test',
      };

      const result = await orchestrator.resolveConflict(local, apple);

      expect(result).toBeDefined();
      expect(result.resolution).toMatch(/keep_local|keep_apple|merge/);
    });

    it('should respect specified resolution strategy', async () => {
      const local: Entity = {
        id: 'entity-orch-2',
        type: 'Contact',
        name: 'Strategy Test',
        properties: {
          first_name: 'Strategy',
          last_name: 'Test',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const apple: AppleContact = {
        identifier: 'apple-orch-strategy',
        givenName: 'Strat',
        familyName: 'Test',
      };

      const result = await orchestrator.resolveConflict(local, apple, 'prefer_local');

      expect(result.resolution).toBe('keep_local');
    });
  });
});
