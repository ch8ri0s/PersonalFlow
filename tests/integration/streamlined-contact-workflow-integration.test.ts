import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeIpc } from '../helpers/fakeIpc';
import { registerStreamlinedContactHandlers } from '../../src/electron/handlers/streamlinedContactHandlers';
import type { Services } from '../../src/types/services';

// Mock electron
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp'),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

// Mock service manager
vi.mock('../../src/electron/serviceManager', () => ({
  getServices: vi.fn()
}));

// Mock logger
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn()
  }
}));

describe('Streamlined Contact Workflow Integration', () => {
  let services: Services;
  let invoke: ReturnType<typeof createFakeIpc>['invoke'];

  beforeEach(async () => {
    const { ipcMain, invoke: fakeInvoke } = createFakeIpc();
    invoke = fakeInvoke;

    // Create comprehensive mock services
    services = {
      contactService: {
        create: vi.fn(),
        createContact: vi.fn(),
        getAll: vi.fn(),
        getById: vi.fn(),
        update: vi.fn(),
        delete: vi.fn()
      },
      companyService: {
        create: vi.fn(),
        getAll: vi.fn(),
        getById: vi.fn(),
        findByName: vi.fn(),
        update: vi.fn(),
        delete: vi.fn()
      },
      knowledgeGraphService: {
        createEntity: vi.fn(),
        createRelation: vi.fn(),
        updateEntity: vi.fn(),
        deleteEntity: vi.fn(),
        query: vi.fn()
      },
      contactDeduplicationService: {
        checkForDuplicates: vi.fn(),
        findSimilarContacts: vi.fn(),
        generateEmbedding: vi.fn()
      },
      // Add other required services as minimal mocks
      settingsService: {} as any,
      db: {} as any
    } as any;

    // Mock the getServices function
    const { getServices } = require('../../src/electron/serviceManager');
    getServices.mockReturnValue(services);

    // Register handlers
    await registerStreamlinedContactHandlers();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const rogerFedrerData = {
    firstName: 'Roger',
    lastName: 'Fedrer', // Typo
    emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
    jobTitle: 'Tennis Player',
    company: 'ATP'
  };

  describe('Full Roger Fedrer Workflow Integration', () => {
    it('should successfully create Roger Fedrer when no duplicates exist', async () => {
      // Setup: No existing duplicates
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Setup: Successful contact creation
      services.contactService.createContact.mockResolvedValue({
        id: 'roger-fedrer-new-123',
        first_name: 'Roger',
        last_name: 'Fedrer',
        job_title: 'Tennis Player',
        company: 'ATP'
      });

      // Setup: Company exists
      services.companyService.findByName.mockResolvedValue([{
        id: 'atp-company-123',
        name: 'ATP'
      }]);

      // Setup: Relationship creation
      services.knowledgeGraphService.createRelation.mockResolvedValue({
        id: 'employment-rel-123'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: false,
          skipDuplicateCheck: false,
          skipCompanyExtraction: false,
          createMissingCompanies: true
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('roger-fedrer-new-123');
      expect(result.data.isNewContact).toBe(true);

      // Verify deduplication was checked
      expect(services.contactDeduplicationService.checkForDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'Roger',
          lastName: 'Fedrer'
        })
      );

      // Verify contact was created
      expect(services.contactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'Roger',
          last_name: 'Fedrer',
          job_title: 'Tennis Player',
          company: 'ATP'
        })
      );
    });

    it('should detect Roger Fedrer vs Roger Federer duplicate and require confirmation', async () => {
      // Setup: Existing Roger Federer found as duplicate
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 97, // High confidence but below auto-merge threshold
        possibleDuplicates: [{
          id: 'roger-federer-existing-123',
          first_name: 'Roger',
          last_name: 'Federer',
          email: 'roger.federer@atp.com',
          job_title: 'Tennis Player',
          company: 'ATP',
          confidence: 97
        }]
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: false,
          skipDuplicateCheck: false,
          skipCompanyExtraction: false,
          createMissingCompanies: true
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.requiresConfirmation).toBe(true);
      expect(result.data.confirmationData.duplicates).toHaveLength(1);

      const duplicate = result.data.confirmationData.duplicates[0];
      expect(duplicate.name).toBe('Roger Federer');
      expect(duplicate.confidence).toBe(97);
      expect(duplicate.email).toBe('roger.federer@atp.com');

      // Contact should not be created yet
      expect(services.contactService.createContact).not.toHaveBeenCalled();
    });

    it('should auto-merge with extremely high confidence duplicates', async () => {
      // Setup: Very high confidence duplicate (>98%)
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 99,
        possibleDuplicates: [{
          id: 'roger-federer-exact-123',
          first_name: 'Roger',
          last_name: 'Federer',
          email: 'roger.fedrer@example.com', // Same email, different spelling
          confidence: 99
        }]
      });

      // Setup: Merge processor result
      services.contactService.getById.mockResolvedValue({
        success: true,
        data: {
          id: 'roger-federer-exact-123',
          first_name: 'Roger',
          last_name: 'Federer'
        }
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: false,
          skipDuplicateCheck: false,
          skipCompanyExtraction: false,
          createMissingCompanies: true
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicateAction).toBe('merged');
      expect(result.data.contactId).toBe('roger-federer-exact-123');
    });

    it('should handle proceeding after user confirmation', async () => {
      // First call - detect duplicates and require confirmation
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValueOnce({
        hasDuplicates: true,
        confidence: 97,
        possibleDuplicates: [{
          id: 'roger-federer-existing-123',
          confidence: 97
        }]
      });

      const firstResult = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: false,
          skipDuplicateCheck: false
        }
      });

      expect(firstResult.data.requiresConfirmation).toBe(true);

      // Second call - user confirmed, skip duplicate check
      services.contactService.createContact.mockResolvedValue({
        id: 'roger-fedrer-confirmed-123',
        first_name: 'Roger',
        last_name: 'Fedrer'
      });

      const confirmedResult = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: false,
          skipDuplicateCheck: true // User confirmed to proceed
        }
      });

      expect(confirmedResult.success).toBe(true);
      expect(confirmedResult.data.contactId).toBe('roger-fedrer-confirmed-123');

      // Deduplication should be skipped on second call
      expect(services.contactDeduplicationService.checkForDuplicates).toHaveBeenCalledTimes(1);
    });

    it('should handle background mode with lower thresholds', async () => {
      // Setup: Moderate confidence duplicate that would show confirmation in normal mode
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 88, // Above threshold but below auto-merge
        possibleDuplicates: [{
          id: 'similar-contact-123',
          confidence: 88
        }]
      });

      // Setup: Contact creation for background mode (should proceed)
      services.contactService.createContact.mockResolvedValue({
        id: 'roger-fedrer-background-123',
        first_name: 'Roger',
        last_name: 'Fedrer'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: true, // Should proceed without confirmation
          skipDuplicateCheck: false
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('roger-fedrer-background-123');
      expect(result.data.duplicateAction).toBe('skipped');
    });

    it('should auto-extract company from email when not provided', async () => {
      const dataWithoutCompany = {
        ...rogerFedrerData,
        company: undefined
      };

      // Setup: No duplicates
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Setup: Company extraction from email domain
      // This would be handled by CompanyResolver internally

      // Setup: Contact creation
      services.contactService.createContact.mockResolvedValue({
        id: 'roger-fedrer-extracted-123',
        first_name: 'Roger',
        last_name: 'Fedrer'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: dataWithoutCompany,
        workflowOptions: {
          backgroundMode: false,
          skipCompanyExtraction: false
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('roger-fedrer-extracted-123');
    });
  });

  describe('Error Handling Integration', () => {
    it('should handle missing required services gracefully', async () => {
      // Remove required service
      const { getServices } = require('../../src/electron/serviceManager');
      getServices.mockReturnValue({
        ...services,
        contactDeduplicationService: null
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Required services not available');
    });

    it('should handle deduplication service failures and continue', async () => {
      // Setup: Deduplication service throws error
      services.contactDeduplicationService.checkForDuplicates.mockRejectedValue(
        new Error('Vector embedding service unavailable')
      );

      // Setup: Contact creation still works
      services.contactService.createContact.mockResolvedValue({
        id: 'roger-fedrer-fallback-123',
        first_name: 'Roger',
        last_name: 'Fedrer'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {
          backgroundMode: false,
          skipDuplicateCheck: false
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('roger-fedrer-fallback-123');
    });

    it('should handle contact creation failures', async () => {
      // Setup: No duplicates
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Setup: Contact creation fails
      services.contactService.createContact.mockRejectedValue(
        new Error('Database connection failed')
      );

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: rogerFedrerData,
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact processing failed');
    });

    it('should handle validation failures', async () => {
      const invalidData = {
        firstName: '', // Empty required field
        lastName: '',
        emails: [{ value: 'invalid-email', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: invalidData,
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });
  });

  describe('Quick Create Handler Integration', () => {
    it('should handle quick contact creation with background processing', async () => {
      // Setup: No duplicates
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Setup: Contact creation
      services.contactService.createContact.mockResolvedValue({
        id: 'roger-fedrer-quick-123',
        first_name: 'Roger',
        last_name: 'Fedrer'
      });

      const result = await invoke('contact:quick:create', rogerFedrerData);

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('roger-fedrer-quick-123');
    });
  });

  describe('Batch Processing Integration', () => {
    it('should handle batch contact creation', async () => {
      const contacts = [
        rogerFedrerData,
        {
          firstName: 'Rafael',
          lastName: 'Nadal',
          emails: [{ value: 'rafa@atp.com', isPrimary: true }]
        },
        {
          firstName: 'Novak',
          lastName: 'Djokovic',
          emails: [{ value: 'novak@atp.com', isPrimary: true }]
        }
      ];

      // Setup: No duplicates for all contacts
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Setup: Successful creation for all contacts
      services.contactService.createContact
        .mockResolvedValueOnce({ id: 'contact-1', first_name: 'Roger', last_name: 'Fedrer' })
        .mockResolvedValueOnce({ id: 'contact-2', first_name: 'Rafael', last_name: 'Nadal' })
        .mockResolvedValueOnce({ id: 'contact-3', first_name: 'Novak', last_name: 'Djokovic' });

      const result = await invoke('contact:batch:create', {
        contacts,
        options: {
          batchSize: 2,
          duplicateThreshold: 85
        }
      });

      expect(result.success).toBe(true);
      expect(result.data.summary.total).toBe(3);
      expect(result.data.summary.successful).toBe(3);
      expect(result.data.summary.errors).toBe(0);
      expect(result.data.summary.successRate).toBe(100);
    });

    it('should handle mixed success/failure in batch processing', async () => {
      const contacts = [
        rogerFedrerData,
        {
          firstName: 'Invalid',
          lastName: '', // Will fail validation
          emails: []
        }
      ];

      // Setup: First contact succeeds
      services.contactDeduplicationService.checkForDuplicates
        .mockResolvedValueOnce({
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: []
        })
        .mockResolvedValueOnce({
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: []
        });

      services.contactService.createContact
        .mockResolvedValueOnce({ id: 'contact-1', first_name: 'Roger', last_name: 'Fedrer' })
        .mockRejectedValueOnce(new Error('Validation failed'));

      const result = await invoke('contact:batch:create', {
        contacts,
        options: { batchSize: 1 }
      });

      expect(result.success).toBe(true);
      expect(result.data.summary.total).toBe(2);
      expect(result.data.summary.successful).toBe(1);
      expect(result.data.summary.errors).toBe(1);
      expect(result.data.summary.successRate).toBe(50);
    });
  });

  describe('Validation Handler Integration', () => {
    it('should validate contact data structure', async () => {
      const validData = {
        firstName: 'Roger',
        lastName: 'Fedrer',
        emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
        phones: [{ value: '+41 79 123 45 67', isPrimary: true }]
      };

      const result = await invoke('contact:streamlined:validate', validData);

      expect(result.success).toBe(true);
      expect(result.data.isValid).toBe(true);
      expect(Object.keys(result.data.errors)).toHaveLength(0);
    });

    it('should detect validation errors', async () => {
      const invalidData = {
        firstName: '', // Required
        lastName: 'Test',
        emails: [{ value: 'invalid-email', isPrimary: true }], // Invalid format
        phones: [{ value: '123', isPrimary: true }] // Too short
      };

      const result = await invoke('contact:streamlined:validate', invalidData);

      expect(result.success).toBe(true);
      expect(result.data.isValid).toBe(false);
      expect(result.data.errors.firstName).toContain('required');
      expect(result.data.errors['email-0']).toContain('Invalid email format');
      expect(result.data.errors['phone-0']).toContain('too short');
    });
  });

  describe('Duplicate Check Handler Integration', () => {
    it('should check for duplicates without creating contact', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 95,
        possibleDuplicates: [{
          id: 'existing-roger',
          first_name: 'Roger',
          last_name: 'Federer',
          confidence: 95
        }]
      });

      const result = await invoke('contact:streamlined:checkDuplicates', rogerFedrerData);

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);
      expect(result.data.confidence).toBe(95);
      expect(result.data.possibleDuplicates).toHaveLength(1);

      // Should not create contact
      expect(services.contactService.createContact).not.toHaveBeenCalled();
    });

    it('should handle duplicate check service failures', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockRejectedValue(
        new Error('Service unavailable')
      );

      const result = await invoke('contact:streamlined:checkDuplicates', rogerFedrerData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Service unavailable');
    });
  });
});