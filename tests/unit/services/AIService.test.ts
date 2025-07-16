import * as AIServiceModule from '../../../src/services/AIService';
const AIService = AIServiceModule.default || AIServiceModule;

// Mock the transformers service
const mockTransformersService = {
  initialize: jest.fn(),
  shutdown: jest.fn(),
  generate: jest.fn(),
  getAvailableModels: jest.fn(),
  changeModel: jest.fn(),
  clearModelCache: jest.fn(),
};

// Mock external AI APIs
const mockFetch = jest.fn();
global.fetch = mockFetch;

// Mock the logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock settings service
const mockSettingsService = {
  get: jest.fn(),
  set: jest.fn(),
  has: jest.fn(),
};

describe('AIService', () => {
  let aiService: AIService;
  let mockTransformersService: any;
  let mockSettingsService: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Create mock services
    mockTransformersService = {
      initialize: jest.fn(),
      clearCache: jest.fn(),
    };
    
    mockSettingsService = {
      getAll: jest.fn(),
      get: jest.fn(),
      set: jest.fn(),
    };
    
    // Create AIService instance correctly
    aiService = new AIService(mockSettingsService, mockTransformersService);
    
    // Default mock implementations
    mockTransformersService.initialize.mockResolvedValue(undefined);
    mockTransformersService.clearCache.mockResolvedValue(undefined);
    mockSettingsService.getAll.mockResolvedValue({
      aiModel: 'local',
      mistralApiKey: null,
      openaiApiKey: null,
      anthropicApiKey: null,
    });
  });

  describe('Initialization', () => {
    it('should initialize successfully', async () => {
      await expect(aiService.initialize()).resolves.not.toThrow();
      expect(mockSettingsService.getAll).toHaveBeenCalled();
    });

    it('should handle initialization errors', async () => {
      mockSettingsService.getAll.mockRejectedValue(new Error('Settings error'));
      await expect(aiService.initialize()).rejects.toThrow('Settings error');
    });
  });

  describe('Model Cache Management', () => {
    it('should clear model cache', async () => {
      await expect(aiService.clearModelCache()).resolves.not.toThrow();
      expect(mockTransformersService.clearCache).toHaveBeenCalled();
    });

    it('should handle cache clear errors', async () => {
      mockTransformersService.clearCache.mockRejectedValue(new Error('Cache error'));
      await expect(aiService.clearModelCache()).rejects.toThrow('Cache error');
    });
  });

  describe('Outreach Template Generation', () => {
    const mockContact = {
      id: '1',
      user_id: 'user1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      company: 'Test Corp',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    it('should generate follow-up email template', async () => {
      const result = await aiService.generateOutreachTemplate(mockContact, 'follow-up');
      expect(result).toContain('follow-up');
      expect(result).toContain('John');
    });

    it('should generate introduction email template', async () => {
      const result = await aiService.generateOutreachTemplate(mockContact, 'introduction');
      expect(result).toContain('introduction');
      expect(result).toContain('John');
    });
  });

  describe('Contact Enhancement', () => {
    const mockContact = {
      id: 'contact-1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      company: 'Tech Corp',
      notes: 'Software engineer with 5 years experience',
    };

    test('should enhance contact with AI suggestions', async () => {
      const mockEnhancement = {
        suggested_tags: ['developer', 'tech'],
        industry_insights: 'Technology sector professional',
        communication_style: 'Professional and technical',
        follow_up_suggestions: ['Discuss latest project', 'Share industry news'],
      };

      mockTransformersService.generate.mockResolvedValue(JSON.stringify(mockEnhancement));

      const result = await aiService.enhanceContact(mockContact);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockEnhancement);
      expect(mockTransformersService.generate).toHaveBeenCalledWith(
        expect.stringContaining('John Doe'),
        expect.objectContaining({
          temperature: 0.7,
          max_tokens: 1000,
        })
      );
    });

    test('should handle contact enhancement with missing data', async () => {
      const incompleteContact = {
        id: 'contact-2',
        first_name: 'Jane',
        last_name: '',
        email: '',
      };

      mockTransformersService.generate.mockResolvedValue(JSON.stringify({
        suggested_tags: ['contact'],
        industry_insights: 'Limited information available',
      }));

      const result = await aiService.enhanceContact(incompleteContact);

      expect(result.success).toBe(true);
      expect(result.data.suggested_tags).toContain('contact');
    });

    test('should handle AI generation errors during enhancement', async () => {
      mockTransformersService.generate.mockRejectedValue(new Error('AI model error'));

      const result = await aiService.enhanceContact(mockContact);

      expect(result.success).toBe(false);
      expect(result.error).toContain('AI model error');
    });

    test('should handle invalid JSON response from AI', async () => {
      mockTransformersService.generate.mockResolvedValue('Invalid JSON response');

      const result = await aiService.enhanceContact(mockContact);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to parse AI response');
    });

    test('should use external AI API when configured', async () => {
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'ai.provider') return Promise.resolve('openai');
        if (key === 'ai.openai.apiKey') return Promise.resolve('test-api-key');
        return Promise.resolve(undefined);
      });

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({
          choices: [{
            message: {
              content: JSON.stringify({
                suggested_tags: ['professional'],
                industry_insights: 'Business professional',
              }),
            },
          }],
        }),
      });

      await aiService.initialize();
      const result = await aiService.enhanceContact(mockContact);

      expect(result.success).toBe(true);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.openai.com/v1/chat/completions',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-api-key',
          }),
        })
      );
    });
  });

  describe('Outreach Template Generation', () => {
    const mockContact = {
      id: 'contact-1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      company: 'Tech Corp',
      notes: 'Interested in our product demo',
    };

    test('should generate follow-up email template', async () => {
      const mockTemplate = 'Hi John,\n\nI hope this email finds you well. Following up on our previous conversation about the product demo...\n\nBest regards';

      mockTransformersService.generate.mockResolvedValue(mockTemplate);

      const result = await aiService.generateOutreachTemplate(mockContact, 'follow-up');

      expect(result.success).toBe(true);
      expect(result.data).toBe(mockTemplate);
      expect(mockTransformersService.generate).toHaveBeenCalledWith(
        expect.stringContaining('follow-up'),
        expect.any(Object)
      );
    });

    test('should generate introduction email template', async () => {
      const mockTemplate = 'Hi John,\n\nI hope this message finds you well. I wanted to reach out to introduce myself and our company...\n\nBest regards';

      mockTransformersService.generate.mockResolvedValue(mockTemplate);

      const result = await aiService.generateOutreachTemplate(mockContact, 'introduction');

      expect(result.success).toBe(true);
      expect(result.data).toBe(mockTemplate);
    });

    test('should generate thank you email template', async () => {
      const mockTemplate = 'Hi John,\n\nThank you for taking the time to meet with us yesterday...\n\nBest regards';

      mockTransformersService.generate.mockResolvedValue(mockTemplate);

      const result = await aiService.generateOutreachTemplate(mockContact, 'thank-you');

      expect(result.success).toBe(true);
      expect(result.data).toBe(mockTemplate);
    });

    test('should handle unknown template type', async () => {
      const result = await aiService.generateOutreachTemplate(mockContact, 'unknown-type' as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown template type');
    });

    test('should include contact context in template generation', async () => {
      mockTransformersService.generate.mockResolvedValue('Generated template');

      await aiService.generateOutreachTemplate(mockContact, 'follow-up');

      expect(mockTransformersService.generate).toHaveBeenCalledWith(
        expect.stringContaining('John Doe'),
        expect.any(Object)
      );
      expect(mockTransformersService.generate).toHaveBeenCalledWith(
        expect.stringContaining('Tech Corp'),
        expect.any(Object)
      );
    });

    test('should handle AI generation errors during template creation', async () => {
      mockTransformersService.generate.mockRejectedValue(new Error('Template generation failed'));

      const result = await aiService.generateOutreachTemplate(mockContact, 'follow-up');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Template generation failed');
    });
  });

  describe('Note Summarization', () => {
    const mockNotes = [
      'Had a great call with John about the new product features. He seems very interested.',
      'John mentioned he needs to discuss with his team before making a decision.',
      'Follow-up scheduled for next week to review the proposal.',
    ];

    test('should summarize contact notes', async () => {
      const mockSummary = 'John is interested in the product but needs team approval. Follow-up scheduled for next week.';

      mockTransformersService.generate.mockResolvedValue(mockSummary);

      const result = await aiService.summarizeNotes(mockNotes);

      expect(result.success).toBe(true);
      expect(result.data).toBe(mockSummary);
      expect(mockTransformersService.generate).toHaveBeenCalledWith(
        expect.stringContaining('summarize'),
        expect.any(Object)
      );
    });

    test('should handle empty notes array', async () => {
      const result = await aiService.summarizeNotes([]);

      expect(result.success).toBe(false);
      expect(result.error).toContain('No notes provided');
    });

    test('should handle single note', async () => {
      const singleNote = ['Single note about the contact'];
      mockTransformersService.generate.mockResolvedValue('Summary of single note');

      const result = await aiService.summarizeNotes(singleNote);

      expect(result.success).toBe(true);
      expect(result.data).toBe('Summary of single note');
    });

    test('should handle very long notes', async () => {
      const longNotes = Array(100).fill('This is a very long note that contains a lot of information about the contact and their interactions.');
      mockTransformersService.generate.mockResolvedValue('Summary of extensive notes');

      const result = await aiService.summarizeNotes(longNotes);

      expect(result.success).toBe(true);
      expect(result.data).toBe('Summary of extensive notes');
    });
  });

  describe('Interaction Analysis', () => {
    const mockInteractions = [
      {
        id: '1',
        type: 'email',
        content: 'Sent product demo invitation',
        timestamp: Date.now() - 86400000, // 1 day ago
      },
      {
        id: '2',
        type: 'call',
        content: 'Discussed pricing and features',
        timestamp: Date.now() - 43200000, // 12 hours ago
      },
    ];

    test('should analyze interaction patterns', async () => {
      const mockAnalysis = {
        sentiment: 'positive',
        engagement_level: 'high',
        next_action: 'Send follow-up proposal',
        communication_frequency: 'regular',
        insights: ['Contact is highly engaged', 'Pricing discussion indicates serious interest'],
      };

      mockTransformersService.generate.mockResolvedValue(JSON.stringify(mockAnalysis));

      const result = await aiService.analyzeInteractions(mockInteractions);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockAnalysis);
    });

    test('should handle empty interactions array', async () => {
      const result = await aiService.analyzeInteractions([]);

      expect(result.success).toBe(false);
      expect(result.error).toContain('No interactions provided');
    });

    test('should analyze single interaction', async () => {
      const singleInteraction = [mockInteractions[0]];
      const mockAnalysis = {
        sentiment: 'neutral',
        engagement_level: 'low',
        insights: ['Limited interaction data'],
      };

      mockTransformersService.generate.mockResolvedValue(JSON.stringify(mockAnalysis));

      const result = await aiService.analyzeInteractions(singleInteraction);

      expect(result.success).toBe(true);
      expect(result.data.sentiment).toBe('neutral');
    });
  });

  describe('Model Management', () => {
    test('should get available models', async () => {
      const mockModels = ['mistral-7b', 'llama-2-7b', 'gpt-3.5-turbo'];
      mockTransformersService.getAvailableModels.mockResolvedValue(mockModels);

      const models = await aiService.getAvailableModels();

      expect(models).toEqual(mockModels);
      expect(mockTransformersService.getAvailableModels).toHaveBeenCalled();
    });

    test('should change AI model', async () => {
      await aiService.changeModel('llama-2-7b');

      expect(mockTransformersService.changeModel).toHaveBeenCalledWith('llama-2-7b');
      expect(mockSettingsService.set).toHaveBeenCalledWith('ai.model', 'llama-2-7b');
    });

    test('should handle model change errors', async () => {
      mockTransformersService.changeModel.mockRejectedValue(new Error('Model not found'));

      await expect(aiService.changeModel('invalid-model')).rejects.toThrow('Model not found');
    });
  });

  describe('Configuration Management', () => {
    test('should update AI provider settings', async () => {
      await aiService.updateProvider('openai', { apiKey: 'new-api-key' });

      expect(mockSettingsService.set).toHaveBeenCalledWith('ai.provider', 'openai');
      expect(mockSettingsService.set).toHaveBeenCalledWith('ai.openai.apiKey', 'new-api-key');
    });

    test('should update temperature setting', async () => {
      await aiService.updateTemperature(0.9);

      expect(mockSettingsService.set).toHaveBeenCalledWith('ai.temperature', 0.9);
    });

    test('should validate temperature range', async () => {
      await expect(aiService.updateTemperature(1.5)).rejects.toThrow('Temperature must be between 0 and 1');
      await expect(aiService.updateTemperature(-0.1)).rejects.toThrow('Temperature must be between 0 and 1');
    });

    test('should update max tokens setting', async () => {
      await aiService.updateMaxTokens(2000);

      expect(mockSettingsService.set).toHaveBeenCalledWith('ai.maxTokens', 2000);
    });

    test('should validate max tokens range', async () => {
      await expect(aiService.updateMaxTokens(0)).rejects.toThrow('Max tokens must be greater than 0');
      await expect(aiService.updateMaxTokens(10000)).rejects.toThrow('Max tokens must be less than 8192');
    });
  });

  describe('Error Handling', () => {
    test('should handle network errors gracefully', async () => {
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'ai.provider') return Promise.resolve('openai');
        if (key === 'ai.openai.apiKey') return Promise.resolve('test-key');
        return Promise.resolve(undefined);
      });

      mockFetch.mockRejectedValue(new Error('Network error'));

      await aiService.initialize();
      const result = await aiService.enhanceContact({ id: '1', first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Network error');
    });

    test('should handle API rate limiting', async () => {
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'ai.provider') return Promise.resolve('openai');
        if (key === 'ai.openai.apiKey') return Promise.resolve('test-key');
        return Promise.resolve(undefined);
      });

      mockFetch.mockResolvedValue({
        ok: false,
        status: 429,
        json: () => Promise.resolve({ error: { message: 'Rate limit exceeded' } }),
      });

      await aiService.initialize();
      const result = await aiService.enhanceContact({ id: '1', first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Rate limit exceeded');
    });

    test('should handle missing API keys', async () => {
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'ai.provider') return Promise.resolve('openai');
        if (key === 'ai.openai.apiKey') return Promise.resolve(null);
        return Promise.resolve(undefined);
      });

      const result = await aiService.enhanceContact({ id: '1', first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('API key not configured');
    });
  });

  describe('Shutdown', () => {
    it('should shutdown gracefully', async () => {
      await expect(aiService.shutdown()).resolves.not.toThrow();
    });
  });
}); 