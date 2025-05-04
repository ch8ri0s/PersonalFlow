const { MockIpcMain, createMockServices, createMockEvent } = require('./setup');

const {
  registerContactHandlers,
} = require('../../src/electron/handlers/contactHandlers');

describe('Contact Handlers', () => {
  let ipcMain;
  let services;
  let mainWindow;

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();

    // Create fresh instances for each test
    ipcMain = new MockIpcMain();
    services = createMockServices();
    mainWindow = { webContents: { send: jest.fn() } };

    // Register handlers
    registerContactHandlers(ipcMain, services, mainWindow);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
  });

  describe('create-contact handler', () => {
    const mockContact = {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      phone: '123-456-7890',
      company: 'Test Co',
      jobTitle: 'Developer',
    };

    it('should create a contact successfully', async () => {
      // Setup mock
      services.contactService.createContact.mockResolvedValue({
        id: '123',
        ...mockContact,
      });

      // Trigger the handler
      const result = await ipcMain.emit(
        'create-contact',
        createMockEvent(),
        mockContact
      );

      // Verify service was called
      expect(services.contactService.createContact).toHaveBeenCalledWith(
        mockContact
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: {
          id: '123',
          ...mockContact,
        },
      });
    });

    it('should handle validation errors', async () => {
      // Setup mock for validation error
      const validationError = new Error('Email is required');
      services.contactService.createContact.mockRejectedValue(validationError);

      // Trigger the handler
      const result = await ipcMain.emit('create-contact', createMockEvent(), {
        firstName: 'John',
        lastName: 'Doe',
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: validationError.message,
      });
    });
  });

  describe('get-contact handler', () => {
    const mockContactId = '123';

    it('should retrieve a contact successfully', async () => {
      // Setup mock
      const mockContact = {
        id: mockContactId,
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      services.contactService.getContactById.mockResolvedValue(mockContact);

      // Trigger the handler
      const result = await ipcMain.emit('get-contact', createMockEvent(), {
        id: mockContactId,
      });

      // Verify service was called
      expect(services.contactService.getContactById).toHaveBeenCalledWith(
        mockContactId
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: mockContact,
      });
    });

    it('should handle non-existent contact', async () => {
      // Setup mock for not found
      services.contactService.getContactById.mockResolvedValue(null);

      // Trigger the handler
      const result = await ipcMain.emit('get-contact', createMockEvent(), {
        id: 'nonexistent',
      });

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'Contact not found',
      });
    });
  });

  describe('update-contact handler', () => {
    const mockContactId = '123';
    const mockUpdate = {
      firstName: 'John',
      lastName: 'Smith',
      email: 'john.smith@example.com',
    };

    it('should update a contact successfully', async () => {
      // Setup mock
      const updatedContact = {
        id: mockContactId,
        ...mockUpdate,
      };
      services.contactService.updateContact.mockResolvedValue(updatedContact);

      // Trigger the handler
      const result = await ipcMain.emit('update-contact', createMockEvent(), {
        id: mockContactId,
        ...mockUpdate,
      });

      // Verify service was called
      expect(services.contactService.updateContact).toHaveBeenCalledWith(
        mockContactId,
        mockUpdate
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: updatedContact,
      });
    });

    it('should handle non-existent contact', async () => {
      // Setup mock for not found
      services.contactService.updateContact.mockRejectedValue(
        new Error('Contact not found')
      );

      // Trigger the handler
      const result = await ipcMain.emit('update-contact', createMockEvent(), {
        id: 'nonexistent',
        ...mockUpdate,
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Contact not found',
      });
    });
  });

  describe('delete-contact handler', () => {
    const mockContactId = '123';

    it('should delete a contact successfully', async () => {
      // Setup mock
      services.contactService.deleteContact.mockResolvedValue(true);

      // Trigger the handler
      const result = await ipcMain.emit('delete-contact', createMockEvent(), {
        id: mockContactId,
      });

      // Verify service was called
      expect(services.contactService.deleteContact).toHaveBeenCalledWith(
        mockContactId
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: { id: mockContactId },
      });
    });

    it('should handle deletion failure', async () => {
      // Setup mock for failure
      services.contactService.deleteContact.mockRejectedValue(
        new Error('Failed to delete contact')
      );

      // Trigger the handler
      const result = await ipcMain.emit('delete-contact', createMockEvent(), {
        id: mockContactId,
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Failed to delete contact',
      });
    });
  });

  describe('search-contacts handler', () => {
    it('should search contacts successfully', async () => {
      // Setup mock
      const mockResults = [
        { id: '1', firstName: 'John', lastName: 'Doe' },
        { id: '2', firstName: 'Jane', lastName: 'Smith' },
      ];
      services.contactService.searchContacts.mockResolvedValue(mockResults);

      // Trigger the handler
      const result = await ipcMain.emit('search-contacts', createMockEvent(), {
        query: 'John',
        filters: { company: 'Test Co' },
      });

      // Verify service was called
      expect(services.contactService.searchContacts).toHaveBeenCalledWith(
        'John',
        { company: 'Test Co' }
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: mockResults,
      });
    });

    it('should handle empty search results', async () => {
      // Setup mock for no results
      services.contactService.searchContacts.mockResolvedValue([]);

      // Trigger the handler
      const result = await ipcMain.emit('search-contacts', createMockEvent(), {
        query: 'NonexistentPerson',
      });

      // Verify result
      expect(result).toEqual({
        success: true,
        data: [],
      });
    });

    it('should handle search errors', async () => {
      // Setup mock for search error
      services.contactService.searchContacts.mockRejectedValue(
        new Error('Search failed')
      );

      // Trigger the handler
      const result = await ipcMain.emit('search-contacts', createMockEvent(), {
        query: 'Test',
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Search failed',
      });
    });
  });
});
