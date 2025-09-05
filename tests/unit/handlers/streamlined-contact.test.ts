import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerStreamlinedContactHandlers } from '../../../src/electron/handlers/streamlinedContactHandlers';
import type { Services } from '../../../src/types/services';

// Create a proper mock for the electron module
vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp') },
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn()
  },
  BrowserWindow: class {},
}));

vi.mock('../../../src/electron/serviceManager', () => ({
  getServices: () => mockServices
}));

let mockServices: Partial<Services>;

describe('Streamlined Contact Creation Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    
    mockServices = {
      contactService: {
        create: vi.fn(),
        createContact: vi.fn(),
        getById: vi.fn(),
        getAll: vi.fn(),
        validateContact: vi.fn(),
        update: vi.fn(),
        updateContact: vi.fn()
      } as any,
      companyService: {
        create: vi.fn(),
        findByName: vi.fn()
      } as any,
      knowledgeGraphService: {
        createEntity: vi.fn(),
        createRelation: vi.fn()
      } as any,
      contactDeduplicationService: {
        checkForDuplicates: vi.fn()
      } as any
    };
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('contact:streamlined:create', () => {
    it('creates a minimal contact successfully', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      // Mock successful contact creation
      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'contact-123',
          first_name: 'John',
          last_name: 'Doe',
          created_at: new Date().toISOString()
        }
      });

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'John',
        lastName: 'Doe'
      };

      const workflowOptions = {
        backgroundMode: true,
        skipDuplicateCheck: false
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('contact-123');
      expect(result.data.isNewContact).toBe(true);
    });

    it('creates a contact with email and phone', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'contact-456',
          first_name: 'Jane',
          last_name: 'Smith',
          created_at: new Date().toISOString()
        }
      });

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane.smith@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-123-4567', isPrimary: true, type: 'work' }]
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('contact-456');
    });

    it('creates a contact with company information', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'contact-789',
          first_name: 'Bob',
          last_name: 'Wilson',
          created_at: new Date().toISOString()
        }
      });

      mockServices.companyService!.findByName = vi.fn().mockResolvedValue({
        success: true,
        data: null // No existing company found
      });

      mockServices.companyService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'company-123',
          name: 'Tech Corp'
        }
      });

      mockServices.knowledgeGraphService!.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'relation-123'
        }
      });

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'Bob',
        lastName: 'Wilson',
        company: 'Tech Corp',
        jobTitle: 'Software Engineer',
        emails: [{ value: 'bob@techcorp.com', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { 
          backgroundMode: true,
          createMissingCompanies: true
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('contact-789');
      expect(result.data.companyId).toBe('company-123');
      expect(result.data.isNewCompany).toBe(true);
    });

    it('handles validation errors correctly', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      await registerStreamlinedContactHandlers();

      // Test missing first name
      const invalidData = {
        firstName: '',
        lastName: 'Test'
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: invalidData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
    });

    it('handles duplicate detection', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [{
          id: 'existing-123',
          name: 'John Doe',
          confidence: 90
        }]
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { 
          backgroundMode: false, // Interactive mode
          duplicateThreshold: 80
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.requiresConfirmation).toBe(true);
      expect(result.data.confirmationData.duplicates).toHaveLength(1);
    });

    it('handles invalid email format', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'Test',
        lastName: 'User',
        emails: [{ value: 'invalid-email-format', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
    });

    it('handles invalid phone format', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'Test',
        lastName: 'User',
        phones: [{ value: 'abc123', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid phone format');
    });
  });

  describe('contact:quick:create', () => {
    it('creates a contact with smart defaults', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'quick-contact-123',
          first_name: 'Quick',
          last_name: 'User',
          created_at: new Date().toISOString()
        }
      });

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const contactData = {
        firstName: 'Quick',
        lastName: 'User'
      };

      const result = await invoke('contact:quick:create', contactData);

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('quick-contact-123');
    });
  });

  describe('contact:batch:create', () => {
    it('processes multiple contacts in batches', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      let contactCounter = 0;
      mockServices.contactService!.create = vi.fn().mockImplementation(() => ({
        success: true,
        data: {
          id: `batch-contact-${++contactCounter}`,
          first_name: `User${contactCounter}`,
          last_name: 'Test',
          created_at: new Date().toISOString()
        }
      }));

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const contacts = [
        { firstName: 'User1', lastName: 'Test' },
        { firstName: 'User2', lastName: 'Test' },
        { firstName: 'User3', lastName: 'Test' }
      ];

      const result = await invoke('contact:batch:create', {
        contacts,
        options: { batchSize: 2 }
      });

      expect(result.success).toBe(true);
      expect(result.data.results).toHaveLength(3);
      expect(result.data.summary.total).toBe(3);
      expect(result.data.summary.successful).toBe(3);
      expect(result.data.summary.errors).toBe(0);
    });
  });

  describe('contact:streamlined:validate', () => {
    it('validates contact data correctly', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      await registerStreamlinedContactHandlers();

      // Valid data
      const validData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-123-4567', isPrimary: true }]
      };

      const validResult = await invoke('contact:streamlined:validate', validData);
      expect(validResult.success).toBe(true);
      expect(validResult.data.isValid).toBe(true);
      expect(Object.keys(validResult.data.errors)).toHaveLength(0);

      // Invalid data
      const invalidData = {
        firstName: '',
        lastName: 'Doe',
        emails: [{ value: 'invalid-email', isPrimary: true }],
        phones: [{ value: '123', isPrimary: true }]
      };

      const invalidResult = await invoke('contact:streamlined:validate', invalidData);
      expect(invalidResult.success).toBe(true);
      expect(invalidResult.data.isValid).toBe(false);
      expect(Object.keys(invalidResult.data.errors).length).toBeGreaterThan(0);
    });
  });

  describe('contact:streamlined:checkDuplicates', () => {
    it('checks for duplicates using deduplication service', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: true,
        confidence: 95,
        possibleDuplicates: [{
          id: 'dup-123',
          name: 'John Doe',
          confidence: 95
        }]
      });

      await registerStreamlinedContactHandlers();

      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:checkDuplicates', contactData);

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);
      expect(result.data.confidence).toBe(95);
      expect(result.data.possibleDuplicates).toHaveLength(1);
    });
  });

  describe('Edge Cases and Database Storage', () => {
    it('handles special characters in names', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'special-contact-123',
          first_name: 'José',
          last_name: "O'Connor",
          created_at: new Date().toISOString()
        }
      });

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'José',
        lastName: "O'Connor",
        emails: [{ value: 'josé.oconnor@éxample.com', isPrimary: true }],
        notes: 'Special chars test: àáâãäåæçèéêë'
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('special-contact-123');
    });

    it('handles contacts with no email or phone', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'minimal-contact-123',
          first_name: 'Minimal',
          last_name: 'Contact',
          created_at: new Date().toISOString()
        }
      });

      mockServices.contactDeduplicationService!.checkForDuplicates = vi.fn().mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'Minimal',
        lastName: 'Contact',
        notes: 'Contact with no email or phone'
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('minimal-contact-123');
    });

    it('handles service failures gracefully', async () => {
      const { ipcMain, invoke } = createFakeIpc();

      mockServices.contactService!.create = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database connection failed'
      });

      await registerStreamlinedContactHandlers();

      const streamlinedData = {
        firstName: 'Test',
        lastName: 'User'
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData,
        workflowOptions: { backgroundMode: true }
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });
  });
});