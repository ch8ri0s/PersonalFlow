const path = require('path');
const {
  mockDialog,
  mockApp,
  MockIpcMain,
  createMockServices,
  createMockEvent,
} = require('./setup');

// Mock electron
jest.mock('electron', () => ({
  dialog: mockDialog,
  app: mockApp,
}));

const {
  registerExportHandlers,
} = require('../../src/electron/handlers/exportHandlers');

describe('Export Handlers', () => {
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
    registerExportHandlers(ipcMain, services, mainWindow);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
  });

  describe('export-contacts handler', () => {
    it('should handle successful CSV export', async () => {
      // Setup mocks
      const mockFilePath = '/mock/documents/contacts.csv';
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: mockFilePath,
      });

      services.contactService.exportContacts.mockResolvedValue({
        success: true,
        count: 10,
      });

      // Trigger the handler
      const result = await ipcMain.emit('export-contacts', createMockEvent(), {
        format: 'csv',
      });

      // Verify dialog was shown with correct options
      expect(mockDialog.showSaveDialog).toHaveBeenCalledWith(mainWindow, {
        title: 'Export Contacts',
        defaultPath: path.join('/mock/documents', 'contacts.csv'),
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });

      // Verify export was called
      expect(services.contactService.exportContacts).toHaveBeenCalledWith(
        mockFilePath,
        'csv'
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: { filePath: mockFilePath },
      });
    });

    it('should handle export cancellation', async () => {
      // Setup mock to simulate cancelled dialog
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: true,
        filePath: undefined,
      });

      // Trigger the handler
      const result = await ipcMain.emit('export-contacts', createMockEvent(), {
        format: 'csv',
      });

      // Verify export was not called
      expect(services.contactService.exportContacts).not.toHaveBeenCalled();

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'Export canceled by user',
      });
    });

    it('should handle export errors', async () => {
      // Setup mocks
      const mockFilePath = '/mock/documents/contacts.csv';
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: mockFilePath,
      });

      const mockError = new Error('Failed to export contacts');
      services.contactService.exportContacts.mockRejectedValue(mockError);

      // Trigger the handler
      const result = await ipcMain.emit('export-contacts', createMockEvent(), {
        format: 'csv',
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: mockError.message,
      });
    });
  });

  describe('export-contact-details handler', () => {
    const mockContactId = '123';

    it('should handle successful PDF export', async () => {
      // Setup mocks
      const mockFilePath = '/mock/documents/contact_123.pdf';
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: mockFilePath,
      });

      services.contactService.exportContactDetails.mockResolvedValue({
        success: true,
      });

      // Trigger the handler
      const result = await ipcMain.emit(
        'export-contact-details',
        createMockEvent(),
        {
          contactId: mockContactId,
          format: 'pdf',
        }
      );

      // Verify dialog was shown with correct options
      expect(mockDialog.showSaveDialog).toHaveBeenCalledWith(mainWindow, {
        title: 'Export Contact Details',
        defaultPath: path.join(
          '/mock/documents',
          `contact_${mockContactId}.pdf`
        ),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });

      // Verify export was called
      expect(services.contactService.exportContactDetails).toHaveBeenCalledWith(
        mockContactId,
        mockFilePath,
        'pdf'
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: { filePath: mockFilePath },
      });
    });

    it('should require contact ID', async () => {
      // Trigger the handler without contactId
      const result = await ipcMain.emit(
        'export-contact-details',
        createMockEvent(),
        {
          format: 'pdf',
        }
      );

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Contact ID is required',
      });

      // Verify export was not called
      expect(
        services.contactService.exportContactDetails
      ).not.toHaveBeenCalled();
    });

    it('should handle export cancellation', async () => {
      // Setup mock to simulate cancelled dialog
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: true,
        filePath: undefined,
      });

      // Trigger the handler
      const result = await ipcMain.emit(
        'export-contact-details',
        createMockEvent(),
        {
          contactId: mockContactId,
          format: 'pdf',
        }
      );

      // Verify export was not called
      expect(
        services.contactService.exportContactDetails
      ).not.toHaveBeenCalled();

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'Export canceled by user',
      });
    });

    it('should handle export errors', async () => {
      // Setup mocks
      const mockFilePath = '/mock/documents/contact_123.pdf';
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: mockFilePath,
      });

      const mockError = new Error('Failed to export contact details');
      services.contactService.exportContactDetails.mockRejectedValue(mockError);

      // Trigger the handler
      const result = await ipcMain.emit(
        'export-contact-details',
        createMockEvent(),
        {
          contactId: mockContactId,
          format: 'pdf',
        }
      );

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: mockError.message,
      });
    });
  });
});
