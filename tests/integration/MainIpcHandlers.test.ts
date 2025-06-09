import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';

// Mock electron before importing anything that uses it
jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    removeHandler: jest.fn(),
  },
}), { virtual: true });

// Mock logger
jest.mock('../../src/utils/logger.ts', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('Main IPC Handlers Integration', () => {
  let mockIpcMain: any;
  let services: any;
  let mainWindow: any;
  let registerAllHandlers: any;
  let channels: any;

  beforeAll(async () => {
    // Create mock IpcMain
    mockIpcMain = {
      handlers: new Map(),
      handle: jest.fn((channel: string, handler: Function) => {
        mockIpcMain.handlers.set(channel, handler);
      }),
      removeHandler: jest.fn((channel: string) => {
        mockIpcMain.handlers.delete(channel);
      }),
      removeAllListeners: jest.fn(() => {
        mockIpcMain.handlers.clear();
      }),
      emit: async function(channel: string, event: any, ...args: any[]) {
        const handler = this.handlers.get(channel);
        if (handler) {
          return await handler(event, ...args);
        }
        throw new Error(`No handler registered for channel: ${channel}`);
      }
    };

    // Replace the mocked electron with our mock
    const electron = await import('electron');
    Object.assign(electron.ipcMain, mockIpcMain);

    // Import the handlers and channels after mocking
    const handlersModule = await import('../../src/main/ipc/handlers');
    const channelsModule = await import('../../src/main/ipc/channels');
    
    registerAllHandlers = handlersModule.registerAllHandlers;
    channels = channelsModule;
  });

  beforeEach(() => {
    // Create mock services
    services = {
      settingsService: {
        getSetting: jest.fn(),
        saveSetting: jest.fn(),
      },
      organizationService: {
        createOrganization: jest.fn(),
        getAllOrganizations: jest.fn(),
        getOrganizationById: jest.fn(),
        updateOrganization: jest.fn(),
        deleteOrganization: jest.fn(),
        getByUser: jest.fn(),
        search: jest.fn(),
      },
      contactService: {
        createContact: jest.fn(),
        getAllContacts: jest.fn(),
        getContactById: jest.fn(),
        updateContact: jest.fn(),
        deleteContact: jest.fn(),
        getByUser: jest.fn(),
        getByOrg: jest.fn(),
        search: jest.fn(),
        addTag: jest.fn(),
        removeTag: jest.fn(),
        getTags: jest.fn(),
        updateLastContacted: jest.fn(),
      },
      companyTrackingService: {
        processAllContacts: jest.fn(),
        batchClusterSectors: jest.fn(),
        db: {
          dbGet: jest.fn(),
          dbAll: jest.fn(),
        },
      },
    };

    mainWindow = {
      webContents: {
        send: jest.fn(),
      },
    };

    // Clear handlers
    mockIpcMain.removeAllListeners();
    jest.clearAllMocks();
  });

  afterEach(() => {
    mockIpcMain.removeAllListeners();
    jest.clearAllMocks();
  });

  describe('Handler Registration', () => {
    it('should register all handlers successfully', async () => {
      const result = await registerAllHandlers(services, mainWindow);
      
      expect(result).toBe(true);
      
      // Verify that handlers are registered for key channels
      expect(mockIpcMain.handlers.has(channels.GET_SETTINGS)).toBe(true);
      expect(mockIpcMain.handlers.has(channels.SAVE_SETTINGS)).toBe(true);
      expect(mockIpcMain.handlers.has(channels.ORG_CREATE)).toBe(true);
      expect(mockIpcMain.handlers.has(channels.ORG_GET_ALL)).toBe(true);
      expect(mockIpcMain.handlers.has(channels.CONTACT_CREATE)).toBe(true);
      expect(mockIpcMain.handlers.has(channels.CONTACT_GET_ALL)).toBe(true);
    });

    it('should handle missing services gracefully', async () => {
      const incompleteServices = {
        settingsService: services.settingsService,
        // Missing organizationService and contactService
      };
      
      const result = await registerAllHandlers(incompleteServices, mainWindow);
      
      expect(result).toBe(true);
      expect(mockIpcMain.handlers.has(channels.GET_SETTINGS)).toBe(true);
      expect(mockIpcMain.handlers.has(channels.SAVE_SETTINGS)).toBe(true);
    });
  });

  describe('Settings Handlers', () => {
    beforeEach(async () => {
      await registerAllHandlers(services, mainWindow);
    });

    it('should handle GET_SETTINGS successfully', async () => {
      const mockSettings = { theme: 'dark', language: 'en' };
      services.settingsService.getSetting.mockResolvedValue(mockSettings);

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.GET_SETTINGS, event, 'ui');

      expect(services.settingsService.getSetting).toHaveBeenCalledWith('ui');
      expect(result).toEqual(mockSettings);
    });

    it('should handle GET_SETTINGS errors', async () => {
      services.settingsService.getSetting.mockRejectedValue(new Error('Database error'));

      const event = { reply: jest.fn() };
      
      await expect(
        mockIpcMain.emit(channels.GET_SETTINGS, event, 'ui')
      ).rejects.toThrow('Database error');
    });

    it('should handle SAVE_SETTINGS successfully', async () => {
      const mockResult = { success: true };
      services.settingsService.saveSetting.mockResolvedValue(mockResult);

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.SAVE_SETTINGS, event, 'theme', 'dark');

      expect(services.settingsService.saveSetting).toHaveBeenCalledWith('theme', 'dark');
      expect(result).toEqual(mockResult);
    });

    it('should handle SAVE_SETTINGS with missing service', async () => {
      const servicesWithoutSettings = { ...services };
      delete servicesWithoutSettings.settingsService;
      
      mockIpcMain.removeAllListeners();
      await registerAllHandlers(servicesWithoutSettings, mainWindow);

      const event = { reply: jest.fn() };
      
      await expect(
        mockIpcMain.emit(channels.SAVE_SETTINGS, event, 'theme', 'dark')
      ).rejects.toThrow('Settings service not available');
    });
  });

  describe('Organization Handlers', () => {
    beforeEach(async () => {
      await registerAllHandlers(services, mainWindow);
    });

    it('should handle ORG_CREATE successfully', async () => {
      const mockOrg = {
        id: '123',
        name: 'Test Company',
        domain: 'test.com',
        user_id: 'user123',
      };
      services.organizationService.createOrganization.mockResolvedValue(mockOrg);

      const orgData = {
        name: 'Test Company',
        domain: 'test.com',
        user_id: 'user123',
      };

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.ORG_CREATE, event, orgData);

      expect(services.organizationService.createOrganization).toHaveBeenCalledWith(orgData);
      expect(result).toEqual(mockOrg);
    });

    it('should handle ORG_GET_ALL successfully', async () => {
      const mockOrgs = [
        { id: '1', name: 'Company A', domain: 'a.com' },
        { id: '2', name: 'Company B', domain: 'b.com' },
      ];
      services.organizationService.getAllOrganizations.mockResolvedValue(mockOrgs);

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.ORG_GET_ALL, event);

      expect(services.organizationService.getAllOrganizations).toHaveBeenCalled();
      expect(result).toEqual(mockOrgs);
    });

    it('should handle organization creation errors', async () => {
      services.organizationService.createOrganization.mockRejectedValue(
        new Error('Duplicate organization name')
      );

      const event = { reply: jest.fn() };
      
      await expect(
        mockIpcMain.emit(channels.ORG_CREATE, event, { name: 'Duplicate' })
      ).rejects.toThrow('Duplicate organization name');
    });
  });

  describe('Contact Handlers', () => {
    beforeEach(async () => {
      await registerAllHandlers(services, mainWindow);
    });

    it('should handle CONTACT_CREATE successfully', async () => {
      const mockContact = {
        id: '456',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      services.contactService.createContact.mockResolvedValue(mockContact);

      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.CONTACT_CREATE, event, contactData);

      expect(services.contactService.createContact).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(mockContact);
    });

    it('should handle CONTACT_GET_ALL successfully', async () => {
      const mockContacts = [
        { id: '1', firstName: 'John', lastName: 'Doe' },
        { id: '2', firstName: 'Jane', lastName: 'Smith' },
      ];
      services.contactService.getAllContacts.mockResolvedValue(mockContacts);

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.CONTACT_GET_ALL, event);

      expect(services.contactService.getAllContacts).toHaveBeenCalled();
      expect(result).toEqual(mockContacts);
    });

    it('should handle contact creation errors', async () => {
      services.contactService.createContact.mockRejectedValue(
        new Error('Invalid email format')
      );

      const event = { reply: jest.fn() };
      
      await expect(
        mockIpcMain.emit(channels.CONTACT_CREATE, event, { email: 'invalid' })
      ).rejects.toThrow('Invalid email format');
    });
  });

  describe('Company Tracking Handlers', () => {
    beforeEach(async () => {
      await registerAllHandlers(services, mainWindow);
    });

    it('should handle COMPANY_PROCESS_ALL_CONTACTS successfully', async () => {
      const mockResult = { processed: 25, updated: 15 };
      services.companyTrackingService.processAllContacts.mockResolvedValue(mockResult);

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.COMPANY_PROCESS_ALL_CONTACTS, event);

      expect(services.companyTrackingService.processAllContacts).toHaveBeenCalled();
      expect(result).toEqual(mockResult);
    });

    it('should handle COMPANY_GET_STATS successfully', async () => {
      const mockStats = {
        totalCompanies: 150,
        totalEmployments: 200,
        sectorBreakdown: [
          { industry: 'Technology', sector: 'Software', count: 50 },
          { industry: 'Finance', sector: 'Banking', count: 30 },
        ],
      };

      services.companyTrackingService.db.dbGet
        .mockResolvedValueOnce({ count: 150 }) // totalCompanies
        .mockResolvedValueOnce({ count: 200 }); // totalEmployments

      services.companyTrackingService.db.dbAll.mockResolvedValue(mockStats.sectorBreakdown);

      const event = { reply: jest.fn() };
      const result = await mockIpcMain.emit(channels.COMPANY_GET_STATS, event);

      expect(services.companyTrackingService.db.dbGet).toHaveBeenCalledTimes(2);
      expect(services.companyTrackingService.db.dbAll).toHaveBeenCalledTimes(1);
      expect(result).toEqual(mockStats);
    });
  });

  describe('Security and Error Handling', () => {
    beforeEach(async () => {
      await registerAllHandlers(services, mainWindow);
    });

    it('should handle invalid channel names', async () => {
      const event = { reply: jest.fn() };
      
      await expect(
        mockIpcMain.emit('non-existent-channel', event, {})
      ).rejects.toThrow('No handler registered for channel: non-existent-channel');
    });

    it('should handle concurrent requests properly', async () => {
      const mockContacts = [{ id: '1', name: 'Test' }];
      services.contactService.getAllContacts.mockResolvedValue(mockContacts);

      const event1 = { reply: jest.fn() };
      const event2 = { reply: jest.fn() };

      const [result1, result2] = await Promise.all([
        mockIpcMain.emit(channels.CONTACT_GET_ALL, event1),
        mockIpcMain.emit(channels.CONTACT_GET_ALL, event2),
      ]);

      expect(result1).toEqual(mockContacts);
      expect(result2).toEqual(mockContacts);
      expect(services.contactService.getAllContacts).toHaveBeenCalledTimes(2);
    });

    it('should preserve error details', async () => {
      const customError = new Error('Custom error message');
      customError.name = 'ValidationError';
      
      services.contactService.createContact.mockRejectedValue(customError);

      const event = { reply: jest.fn() };
      
      try {
        await mockIpcMain.emit(channels.CONTACT_CREATE, event, {});
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.message).toBe('Custom error message');
        expect(error.name).toBe('ValidationError');
      }
    });

    it('should handle service unavailability', async () => {
      const event = { reply: jest.fn() };
      
      // Test with services but missing settingsService
      mockIpcMain.removeAllListeners();
      await registerAllHandlers({}, mainWindow);

      await expect(
        mockIpcMain.emit(channels.GET_SETTINGS, event, 'theme')
      ).rejects.toThrow('Settings service not available');
    });
  });

  it('should pass initial test', () => {
    expect(true).toBe(true);
  });
}); 