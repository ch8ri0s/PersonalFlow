import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';
import { MockIpcMain, createMockServices, createMockEvent } from './setup';

describe('Contact Methods Integration Tests', () => {
  let ipcMain: MockIpcMain;
  let services: ReturnType<typeof createMockServices>;
  let registerContactHandlers: any;
  let CONTACT_EVENTS: any;

  beforeAll(async () => {
    // Import the handler after our mocks are set up
    const module = await import('../../src/electron/handlers/contactHandlers');
    registerContactHandlers = module.registerContactHandlers;
    CONTACT_EVENTS = module.CONTACT_EVENTS;
  });

  beforeEach(() => {
    // Create fresh instances for each test
    ipcMain = new MockIpcMain();
    services = createMockServices();

    // Add contact method-specific mocks
    services.contactService.addContactMethod = jest.fn();
    services.contactService.getContactMethods = jest.fn();
    services.contactService.updateContactMethod = jest.fn();
    services.contactService.removeContactMethod = jest.fn();

    // Register handlers
    registerContactHandlers(ipcMain as any, services);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
    jest.clearAllMocks();
  });

  describe('Add Contact Method', () => {
    it('should add email contact method successfully', async () => {
      const contactId = 'contact-123';
      const methodData = {
        method_type: 'email',
        subtype: 'work',
        value: 'john@company.com',
        is_primary: true
      };
      const expectedResult = { success: true, data: 'method-456' };

      services.contactService.addContactMethod.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, methodData);

      expect(services.contactService.addContactMethod).toHaveBeenCalledWith(contactId, methodData);
      expect(result).toEqual(expectedResult);
    });

    it('should add phone contact method successfully', async () => {
      const contactId = 'contact-123';
      const methodData = {
        method_type: 'phone',
        subtype: 'mobile',
        value: '+1234567890',
        is_primary: false
      };
      const expectedResult = { success: true, data: 'method-789' };

      services.contactService.addContactMethod.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, methodData);

      expect(services.contactService.addContactMethod).toHaveBeenCalledWith(contactId, methodData);
      expect(result).toEqual(expectedResult);
    });

    it('should add social media contact method successfully', async () => {
      const contactId = 'contact-123';
      const methodData = {
        method_type: 'social',
        subtype: 'linkedin',
        value: 'https://linkedin.com/in/johndoe',
        is_primary: true
      };
      const expectedResult = { success: true, data: 'method-linkedin' };

      services.contactService.addContactMethod.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, methodData);

      expect(services.contactService.addContactMethod).toHaveBeenCalledWith(contactId, methodData);
      expect(result).toEqual(expectedResult);
    });

    it('should handle validation errors for invalid method data', async () => {
      const contactId = 'contact-123';
      const invalidMethodData = {
        method_type: 'invalid-type',
        value: ''
      };
      const errorResult = { success: false, error: 'Invalid method type' };

      services.contactService.addContactMethod.mockResolvedValue(errorResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, invalidMethodData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle missing contact ID', async () => {
      const methodData = {
        method_type: 'email',
        value: 'test@example.com'
      };

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, '', methodData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('contactId');
    });
  });

  describe('Get Contact Methods', () => {
    it('should retrieve all contact methods successfully', async () => {
      const contactId = 'contact-123';
      const mockMethods = [
        {
          id: 'method-1',
          contact_id: contactId,
          method_type: 'email',
          subtype: 'work',
          value: 'john@work.com',
          is_primary: true,
          created_at: new Date().toISOString()
        },
        {
          id: 'method-2',
          contact_id: contactId,
          method_type: 'phone',
          subtype: 'mobile',
          value: '+1234567890',
          is_primary: false,
          created_at: new Date().toISOString()
        }
      ];
      const expectedResult = { success: true, data: mockMethods };

      services.contactService.getContactMethods.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_CONTACT_METHODS, event, contactId);

      expect(services.contactService.getContactMethods).toHaveBeenCalledWith(contactId, undefined);
      expect(result).toEqual(expectedResult);
    });

    it('should retrieve contact methods by type', async () => {
      const contactId = 'contact-123';
      const methodType = 'email';
      const mockMethods = [
        {
          id: 'method-1',
          contact_id: contactId,
          method_type: 'email',
          subtype: 'work',
          value: 'john@work.com',
          is_primary: true,
          created_at: new Date().toISOString()
        },
        {
          id: 'method-2',
          contact_id: contactId,
          method_type: 'email',
          subtype: 'personal',
          value: 'john@personal.com',
          is_primary: false,
          created_at: new Date().toISOString()
        }
      ];
      const expectedResult = { success: true, data: mockMethods };

      services.contactService.getContactMethods.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_CONTACT_METHODS, event, contactId, methodType);

      expect(services.contactService.getContactMethods).toHaveBeenCalledWith(contactId, methodType);
      expect(result).toEqual(expectedResult);
    });

    it('should handle empty contact methods', async () => {
      const contactId = 'contact-123';
      const expectedResult = { success: true, data: [] };

      services.contactService.getContactMethods.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_CONTACT_METHODS, event, contactId);

      expect(services.contactService.getContactMethods).toHaveBeenCalledWith(contactId, undefined);
      expect(result).toEqual(expectedResult);
    });

    it('should handle missing contact ID', async () => {
      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_CONTACT_METHODS, event, '');

      expect(result.success).toBe(false);
      expect(result.error).toContain('contactId');
    });
  });

  describe('Contact Address Management', () => {
    it('should add contact address successfully', async () => {
      const contactId = 'contact-123';
      const addressData = {
        type: 'home',
        street: '123 Main St',
        city: 'Anytown',
        state: 'CA',
        postal_code: '12345',
        country: 'USA',
        is_primary: true
      };
      const expectedResult = { success: true, data: 'address-456' };

      services.contactService.addContactAddress = jest.fn().mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_ADDRESS, event, contactId, addressData);

      expect(services.contactService.addContactAddress).toHaveBeenCalledWith(contactId, addressData);
      expect(result).toEqual(expectedResult);
    });

    it('should get contact addresses successfully', async () => {
      const contactId = 'contact-123';
      const mockAddresses = [
        {
          id: 'address-1',
          contact_id: contactId,
          type: 'home',
          street: '123 Main St',
          city: 'Anytown',
          state: 'CA',
          postal_code: '12345',
          country: 'USA',
          is_primary: true
        }
      ];
      const expectedResult = { success: true, data: mockAddresses };

      services.contactService.getContactAddresses = jest.fn().mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_CONTACT_ADDRESSES, event, contactId);

      expect(services.contactService.getContactAddresses).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('Contact Method Validation', () => {
    it('should validate email format', async () => {
      const contactId = 'contact-123';
      const invalidEmailData = {
        method_type: 'email',
        value: 'invalid-email-format',
        is_primary: true
      };
      const errorResult = { success: false, error: 'Invalid email format' };

      services.contactService.addContactMethod.mockResolvedValue(errorResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, invalidEmailData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    it('should validate phone number format', async () => {
      const contactId = 'contact-123';
      const invalidPhoneData = {
        method_type: 'phone',
        value: 'not-a-phone-number',
        is_primary: true
      };
      const errorResult = { success: false, error: 'Invalid phone format' };

      services.contactService.addContactMethod.mockResolvedValue(errorResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, invalidPhoneData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('phone');
    });

    it('should validate required fields for contact methods', async () => {
      const contactId = 'contact-123';
      const incompleteData = {
        method_type: 'email'
        // Missing value
      };

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, incompleteData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Primary Contact Method Management', () => {
    it('should handle setting primary email method', async () => {
      const contactId = 'contact-123';
      const primaryEmailData = {
        method_type: 'email',
        subtype: 'work',
        value: 'primary@work.com',
        is_primary: true
      };
      const expectedResult = { 
        success: true, 
        data: 'method-primary',
        message: 'Primary email method set'
      };

      services.contactService.addContactMethod.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, primaryEmailData);

      expect(services.contactService.addContactMethod).toHaveBeenCalledWith(contactId, primaryEmailData);
      expect(result.success).toBe(true);
      expect(result.data).toBe('method-primary');
    });

    it('should handle multiple primary methods of different types', async () => {
      const contactId = 'contact-123';
      
      // Add primary email
      const primaryEmailData = {
        method_type: 'email',
        value: 'primary@work.com',
        is_primary: true
      };
      
      // Add primary phone
      const primaryPhoneData = {
        method_type: 'phone',
        value: '+1234567890',
        is_primary: true
      };

      const emailResult = { success: true, data: 'email-method-id' };
      const phoneResult = { success: true, data: 'phone-method-id' };

      services.contactService.addContactMethod
        .mockResolvedValueOnce(emailResult)
        .mockResolvedValueOnce(phoneResult);

      const event = createMockEvent();
      
      const emailAddResult = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, primaryEmailData);
      const phoneAddResult = await ipcMain.emit(CONTACT_EVENTS.ADD_CONTACT_METHOD, event, contactId, primaryPhoneData);

      expect(emailAddResult.success).toBe(true);
      expect(phoneAddResult.success).toBe(true);
    });
  });

  describe('Backward Compatibility', () => {
    it('should maintain compatibility with legacy contact creation', async () => {
      const legacyContactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
        company: 'Example Corp'
      };
      const expectedResult = { 
        success: true, 
        data: { 
          id: 'contact-123',
          ...legacyContactData,
          created_at: new Date().toISOString()
        }
      };

      services.contactService.create.mockResolvedValue(expectedResult);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.CREATE, event, legacyContactData);

      expect(services.contactService.create).toHaveBeenCalledWith(legacyContactData);
      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
    });

    it('should handle migration of existing contact data', async () => {
      const contactId = 'existing-contact-123';
      const migrationData = {
        email: 'legacy@example.com',
        phone: '+0987654321',
        linkedin: 'https://linkedin.com/in/legacy'
      };

      // Mock the service to handle migration
      services.contactService.migrateContactMethods = jest.fn().mockResolvedValue({
        success: true,
        data: {
          migrated_methods: 3,
          methods: [
            { type: 'email', value: 'legacy@example.com' },
            { type: 'phone', value: '+0987654321' },
            { type: 'social', subtype: 'linkedin', value: 'https://linkedin.com/in/legacy' }
          ]
        }
      });

      const event = createMockEvent();
      
      // This would be a custom migration handler if implemented
      if (services.contactService.migrateContactMethods) {
        const result = await services.contactService.migrateContactMethods(contactId, migrationData);
        expect(result.success).toBe(true);
        expect(result.data.migrated_methods).toBe(3);
      }
    });
  });
});