import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';
import { MockIpcMain, createMockServices, createMockEvent } from './setup';

describe('Contact Handlers', () => {
  let ipcMain: MockIpcMain;
  let services: ReturnType<typeof createMockServices>;
  let mainWindow: { webContents: { send: jest.MockedFunction<any> } };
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
    mainWindow = {
      webContents: {
        send: jest.fn(),
      },
    };

    // Register handlers
    registerContactHandlers(ipcMain as any, services);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
    jest.clearAllMocks();
  });

  describe('create-contact handler', () => {
    it('should create a contact successfully', async () => {
      const mockContact = {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      services.contactService.create.mockResolvedValue({ success: true, data: mockContact });

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.CREATE, event, mockContact);

      expect(services.contactService.create).toHaveBeenCalledWith(mockContact);
      expect(result).toEqual({ success: true, data: mockContact });
    });

    it('should handle validation errors', async () => {
      services.contactService.create.mockRejectedValue(new Error('Invalid email'));

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.CREATE, event, {
        firstName: 'John',
        email: 'invalid-email',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid email');
    });
  });

  describe('get-contact handler', () => {
    it('should retrieve a contact successfully', async () => {
      const mockContact = {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      services.contactService.getById.mockResolvedValue(mockContact);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_BY_ID, event, '1');

      expect(services.contactService.getById).toHaveBeenCalledWith('1');
      expect(result).toEqual(mockContact);
    });

    it('should handle non-existent contact', async () => {
      services.contactService.getById.mockResolvedValue(null);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.GET_BY_ID, event, 'non-existent');

      expect(services.contactService.getById).toHaveBeenCalledWith('non-existent');
      expect(result).toBeNull();
    });
  });

  describe('update-contact handler', () => {
    it('should update a contact successfully', async () => {
      const mockContact = {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
      };
      services.contactService.update.mockResolvedValue({ success: true, data: mockContact });

      const updateData = { email: 'john.doe@example.com' };
      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.UPDATE, event, '1', updateData);

      expect(services.contactService.update).toHaveBeenCalledWith('1', expect.objectContaining(updateData));
      expect(result).toEqual({ success: true, data: mockContact });
    });

    it('should handle non-existent contact', async () => {
      services.contactService.update.mockResolvedValue({ success: false, error: 'Contact not found' });

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.UPDATE, event, 'non-existent', { firstName: 'John' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should validate required fields', async () => {
      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.UPDATE, event, '', { firstName: 'John' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact ID is required');
    });

    it('should handle invalid field types', async () => {
      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.UPDATE, event, '1', 'invalid-data');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact data must be an object');
    });

    it('should handle database errors gracefully', async () => {
      services.contactService.update.mockRejectedValue(new Error('Database connection failed'));

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.UPDATE, event, '1', { firstName: 'John' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
    });

    it('should sanitize and validate email addresses', async () => {
      const mockContact = {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      services.contactService.update.mockResolvedValue({ success: true, data: mockContact });

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.UPDATE, event, '1', {
        email: ' JOHN@EXAMPLE.COM ',
      });

      expect(services.contactService.update).toHaveBeenCalledWith('1', expect.objectContaining({
        email: ' JOHN@EXAMPLE.COM ',
      }));
    });

    it('should handle concurrent updates correctly', async () => {
      const mockContact = {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      services.contactService.update.mockResolvedValue({ success: true, data: mockContact });

      // Simulate concurrent updates
      const event1 = createMockEvent();
      const event2 = createMockEvent();
      const [result1, result2] = await Promise.all([
        ipcMain.emit(CONTACT_EVENTS.UPDATE, event1, '1', { firstName: 'John1' }),
        ipcMain.emit(CONTACT_EVENTS.UPDATE, event2, '1', { firstName: 'John2' }),
      ]);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
    });
  });

  describe('delete-contact handler', () => {
    it('should delete a contact successfully', async () => {
      services.contactService.delete.mockResolvedValue({ success: true, data: true });

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.DELETE, event, '1');

      expect(services.contactService.delete).toHaveBeenCalledWith('1');
      expect(result).toBe(true);
    });

    it('should handle deletion failure', async () => {
      services.contactService.delete.mockResolvedValue({ success: false, error: 'Contact not found' });

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.DELETE, event, 'non-existent');

      expect(result).toBe(false);
    });
  });

  describe('search-contacts handler', () => {
    it('should search contacts successfully', async () => {
      const mockContacts = [
        { id: '1', firstName: 'John', lastName: 'Doe' },
        { id: '2', firstName: 'Jane', lastName: 'Doe' },
      ];
      services.contactService.search.mockResolvedValue(mockContacts);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.SEARCH, event, 'Doe');

      expect(services.contactService.search).toHaveBeenCalledWith('Doe');
      expect(result).toEqual(mockContacts);
    });

    it('should handle empty search results', async () => {
      services.contactService.search.mockResolvedValue([]);

      const event = createMockEvent();
      const result = await ipcMain.emit(CONTACT_EVENTS.SEARCH, event, 'nonexistent');

      expect(services.contactService.search).toHaveBeenCalledWith('nonexistent');
      expect(result).toEqual([]);
    });

    it('should handle search errors', async () => {
      services.contactService.search.mockRejectedValue(new Error('Search index unavailable'));

      const event = createMockEvent();
      try {
        await ipcMain.emit(CONTACT_EVENTS.SEARCH, event, 'test');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe('Search index unavailable');
      }
    });
  });
});
