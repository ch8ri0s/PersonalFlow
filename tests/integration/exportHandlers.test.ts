import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';
import { MockIpcMain, createMockServices, createMockEvent, mockDialog, path } from './setup';

describe('Export Handlers', () => {
  let ipcMain: MockIpcMain;
  let services: ReturnType<typeof createMockServices>;
  let mainWindow: { webContents: { send: jest.MockedFunction<any> } };
  let registerExportHandlers: any;

  beforeAll(async () => {
    // Import the handler after our mocks are set up
    const module = await import('../../src/electron/handlers/exportHandlers');
    registerExportHandlers = module.registerExportHandlers;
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
    registerExportHandlers(ipcMain as any, services, mainWindow as any);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
    jest.clearAllMocks();
  });

  describe('export-contacts handler', () => {
    it('should handle successful CSV export', async () => {
      // Setup mocks
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/mock/documents/contacts.csv',
      });
      services.contactService.exportContacts.mockResolvedValue(undefined);

      // Trigger the handler
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contacts', event, { format: 'csv' });

      // Verify dialog was shown with correct options
      expect(mockDialog.showSaveDialog).toHaveBeenCalledWith(mainWindow, {
        title: 'Export Contacts',
        defaultPath: path.join('/mock/documents', 'contacts.csv'),
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });

      // Verify service was called
      expect(services.contactService.exportContacts).toHaveBeenCalledWith(
        '/mock/documents/contacts.csv',
        'csv'
      );

      // Verify successful result
      expect(result).toEqual({
        success: true,
        data: { filePath: '/mock/documents/contacts.csv' },
      });
    });

    it('should handle export cancellation', async () => {
      // Setup mocks
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: true,
        filePath: undefined,
      });

      // Trigger the handler
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contacts', event, { format: 'csv' });

      // Verify dialog was shown
      expect(mockDialog.showSaveDialog).toHaveBeenCalled();

      // Verify export service was NOT called
      expect(services.contactService.exportContacts).not.toHaveBeenCalled();

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'Export canceled by user',
      });
    });

    it('should handle export errors', async () => {
      // Setup mocks
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/mock/documents/contacts.csv',
      });
      const mockError = new Error('Failed to export contacts');
      services.contactService.exportContacts.mockRejectedValue(mockError);

      // Trigger the handler
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contacts', event, { format: 'csv' });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: mockError.message,
      });
    });
  });

  describe('export-contact-details handler', () => {
    it('should handle successful PDF export', async () => {
      // Setup mocks
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/mock/documents/contact_123.pdf',
      });
      services.contactService.exportContactDetails.mockResolvedValue(undefined);

      // Trigger the handler
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contact-details', event, {
        contactId: '123',
        format: 'pdf',
      });

      // Verify dialog was shown with correct options
      expect(mockDialog.showSaveDialog).toHaveBeenCalledWith(mainWindow, {
        title: 'Export Contact Details',
        defaultPath: path.join(
          '/mock/documents',
          'contact_123.pdf'
        ),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });

      // Verify service was called
      expect(services.contactService.exportContactDetails).toHaveBeenCalledWith(
        '123',
        '/mock/documents/contact_123.pdf',
        'pdf'
      );

      // Verify successful result
      expect(result).toEqual({
        success: true,
        data: { filePath: '/mock/documents/contact_123.pdf' },
      });
    });

    it('should require contact ID', async () => {
      // Trigger the handler without contactId
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contact-details', event, {});

      // Verify error
      expect(result).toEqual({
        success: false,
        message: 'Contact ID is required',
      });

      // Verify dialog and service were NOT called
      expect(mockDialog.showSaveDialog).not.toHaveBeenCalled();
      expect(services.contactService.exportContactDetails).not.toHaveBeenCalled();
    });

    it('should handle export cancellation', async () => {
      // Setup mocks
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: true,
        filePath: undefined,
      });

      // Trigger the handler
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contact-details', event, {
        contactId: '123',
        format: 'pdf',
      });

      // Verify dialog was shown
      expect(mockDialog.showSaveDialog).toHaveBeenCalled();

      // Verify service was NOT called
      expect(services.contactService.exportContactDetails).not.toHaveBeenCalled();

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'Export canceled by user',
      });
    });

    it('should handle export errors', async () => {
      // Setup mocks
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/mock/documents/contact_123.pdf',
      });
      const mockError = new Error('Failed to export contact details');
      services.contactService.exportContactDetails.mockRejectedValue(mockError);

      // Trigger the handler
      const event = createMockEvent();
      const result = await ipcMain.emit('export-contact-details', event, {
        contactId: '123',
        format: 'pdf',
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: mockError.message,
      });
    });
  });
});
