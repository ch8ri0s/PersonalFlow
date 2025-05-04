const { MockIpcMain, createMockServices, createMockEvent } = require('./setup');

const {
  registerAIHandlers,
} = require('../../src/electron/handlers/aiHandlers');

describe('AI Handlers', () => {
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
    registerAIHandlers(ipcMain, services, mainWindow);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
  });

  describe('generate-outreach-template handler', () => {
    const mockContactId = '123';
    const mockContact = {
      id: mockContactId,
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      company: 'Test Co',
      jobTitle: 'Developer',
      notes: 'Met at tech conference',
    };

    it('should generate an outreach template successfully', async () => {
      // Setup mocks
      services.contactService.getContactById.mockResolvedValue(mockContact);
      services.aiService.generateOutreachTemplate.mockResolvedValue({
        template:
          "Hi John, Hope you're doing well since the tech conference...",
        tone: 'professional',
        context: 'follow-up',
      });

      // Trigger the handler
      const result = await ipcMain.emit(
        'generate-outreach-template',
        createMockEvent(),
        {
          contactId: mockContactId,
          type: 'follow-up',
        }
      );

      // Verify services were called
      expect(services.contactService.getContactById).toHaveBeenCalledWith(
        mockContactId
      );
      expect(services.aiService.generateOutreachTemplate).toHaveBeenCalledWith(
        mockContact,
        'follow-up'
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: {
          template:
            "Hi John, Hope you're doing well since the tech conference...",
          tone: 'professional',
          context: 'follow-up',
        },
      });
    });

    it('should handle non-existent contact', async () => {
      // Setup mock for not found
      services.contactService.getContactById.mockResolvedValue(null);

      // Trigger the handler
      const result = await ipcMain.emit(
        'generate-outreach-template',
        createMockEvent(),
        {
          contactId: 'nonexistent',
          type: 'follow-up',
        }
      );

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Contact not found',
      });

      // Verify AI service was not called
      expect(
        services.aiService.generateOutreachTemplate
      ).not.toHaveBeenCalled();
    });

    it('should handle AI service errors', async () => {
      // Setup mocks
      services.contactService.getContactById.mockResolvedValue(mockContact);
      services.aiService.generateOutreachTemplate.mockRejectedValue(
        new Error('Failed to generate template')
      );

      // Trigger the handler
      const result = await ipcMain.emit(
        'generate-outreach-template',
        createMockEvent(),
        {
          contactId: mockContactId,
          type: 'follow-up',
        }
      );

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Failed to generate template',
      });
    });
  });

  describe('summarize-notes handler', () => {
    const mockContactId = '123';
    const mockNotes = [
      { id: '1', content: 'First meeting discussion', date: '2024-03-24' },
      { id: '2', content: 'Follow-up call about project', date: '2024-03-25' },
    ];

    it('should summarize notes successfully', async () => {
      // Setup mocks
      services.contactService.getContactNotes.mockResolvedValue(mockNotes);
      services.aiService.summarizeNotes.mockResolvedValue({
        summary: 'Initial meeting followed by project discussion',
        keyPoints: ['Project interest', 'Follow-up scheduled'],
        sentiment: 'positive',
      });

      // Trigger the handler
      const result = await ipcMain.emit('summarize-notes', createMockEvent(), {
        contactId: mockContactId,
      });

      // Verify services were called
      expect(services.contactService.getContactNotes).toHaveBeenCalledWith(
        mockContactId
      );
      expect(services.aiService.summarizeNotes).toHaveBeenCalledWith(mockNotes);

      // Verify result
      expect(result).toEqual({
        success: true,
        data: {
          summary: 'Initial meeting followed by project discussion',
          keyPoints: ['Project interest', 'Follow-up scheduled'],
          sentiment: 'positive',
        },
      });
    });

    it('should handle empty notes', async () => {
      // Setup mock for empty notes
      services.contactService.getContactNotes.mockResolvedValue([]);

      // Trigger the handler
      const result = await ipcMain.emit('summarize-notes', createMockEvent(), {
        contactId: mockContactId,
      });

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'No notes available for summarization',
      });

      // Verify AI service was not called
      expect(services.aiService.summarizeNotes).not.toHaveBeenCalled();
    });

    it('should handle AI service errors', async () => {
      // Setup mocks
      services.contactService.getContactNotes.mockResolvedValue(mockNotes);
      services.aiService.summarizeNotes.mockRejectedValue(
        new Error('Failed to summarize notes')
      );

      // Trigger the handler
      const result = await ipcMain.emit('summarize-notes', createMockEvent(), {
        contactId: mockContactId,
      });

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Failed to summarize notes',
      });
    });
  });

  describe('analyze-interactions handler', () => {
    const mockContactId = '123';
    const mockInteractions = [
      { type: 'email', date: '2024-03-24', sentiment: 'positive' },
      { type: 'meeting', date: '2024-03-25', sentiment: 'neutral' },
    ];

    it('should analyze interactions successfully', async () => {
      // Setup mocks
      services.contactService.getContactInteractions.mockResolvedValue(
        mockInteractions
      );
      services.aiService.analyzeInteractions.mockResolvedValue({
        summary: 'Regular engagement with positive trend',
        recommendations: ['Schedule follow-up', 'Share relevant content'],
        engagementScore: 0.85,
      });

      // Trigger the handler
      const result = await ipcMain.emit(
        'analyze-interactions',
        createMockEvent(),
        {
          contactId: mockContactId,
        }
      );

      // Verify services were called
      expect(
        services.contactService.getContactInteractions
      ).toHaveBeenCalledWith(mockContactId);
      expect(services.aiService.analyzeInteractions).toHaveBeenCalledWith(
        mockInteractions
      );

      // Verify result
      expect(result).toEqual({
        success: true,
        data: {
          summary: 'Regular engagement with positive trend',
          recommendations: ['Schedule follow-up', 'Share relevant content'],
          engagementScore: 0.85,
        },
      });
    });

    it('should handle no interactions', async () => {
      // Setup mock for no interactions
      services.contactService.getContactInteractions.mockResolvedValue([]);

      // Trigger the handler
      const result = await ipcMain.emit(
        'analyze-interactions',
        createMockEvent(),
        {
          contactId: mockContactId,
        }
      );

      // Verify result
      expect(result).toEqual({
        success: false,
        message: 'No interactions available for analysis',
      });

      // Verify AI service was not called
      expect(services.aiService.analyzeInteractions).not.toHaveBeenCalled();
    });

    it('should handle AI service errors', async () => {
      // Setup mocks
      services.contactService.getContactInteractions.mockResolvedValue(
        mockInteractions
      );
      services.aiService.analyzeInteractions.mockRejectedValue(
        new Error('Failed to analyze interactions')
      );

      // Trigger the handler
      const result = await ipcMain.emit(
        'analyze-interactions',
        createMockEvent(),
        {
          contactId: mockContactId,
        }
      );

      // Verify error handling
      expect(result).toEqual({
        success: false,
        message: 'Failed to analyze interactions',
      });
    });
  });
});
