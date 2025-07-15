/**
 * LLMContactAnalyzer Service Tests
 * Tests LLM-powered contact relevance analysis
 */

import LLMContactAnalyzer, {
  EnhancedContactData,
  EmailContext,
  CalendarEventContext,
  ContactRelevanceAnalysis,
  EmailClassification,
  ContactEnrichment
} from '../LLMContactAnalyzer';
import PromptManager from '../PromptManager';
import { AIService } from '../AIService';
import { logger } from '../../utils/logger';

// Mock dependencies
jest.mock('../PromptManager');
jest.mock('../AIService');
jest.mock('../../utils/logger');

describe('LLMContactAnalyzer', () => {
  let analyzer: LLMContactAnalyzer;
  let mockPromptManager: jest.Mocked<PromptManager>;
  let mockAIService: jest.Mocked<AIService>;

  beforeEach(() => {
    // Create mocked instances
    mockPromptManager = new PromptManager() as jest.Mocked<PromptManager>;
    mockAIService = new AIService() as jest.Mocked<AIService>;
    
    // Setup mock implementations
    mockPromptManager.isInitialized.mockReturnValue(true);
    mockPromptManager.getPrompt.mockResolvedValue('mocked prompt');
    mockPromptManager.getPromptSettings.mockReturnValue({
      temperature: 0.1,
      max_tokens: 600,
      timeout_ms: 10000
    });

    mockAIService.isInitialized.mockReturnValue(true);
    mockAIService.generateResponse.mockResolvedValue('{"relationship_strength": 0.8}');

    analyzer = new LLMContactAnalyzer(mockPromptManager, mockAIService);
  });

  describe('initialization', () => {
    it('should initialize successfully with available dependencies', async () => {
      await analyzer.initialize();
      
      expect(analyzer.isInitialized()).toBe(true);
      expect(mockPromptManager.initialize).toHaveBeenCalled();
    });

    it('should handle missing prompt manager gracefully', async () => {
      mockPromptManager.isInitialized.mockReturnValue(false);
      
      await analyzer.initialize();
      
      expect(mockPromptManager.initialize).toHaveBeenCalled();
    });

    it('should warn when AI service is not available', async () => {
      mockAIService.isInitialized.mockReturnValue(false);
      
      await analyzer.initialize();
      
      expect(logger.warn).toHaveBeenCalledWith(
        'AIService not initialized, LLM analysis will use fallback'
      );
    });
  });

  describe('analyzeContactRelevance', () => {
    const mockContactData: EnhancedContactData = {
      email: 'john.doe@example.com',
      name: 'John Doe',
      frequency: 5,
      lastContact: new Date('2024-01-15'),
      daysSinceLastContact: 10,
      emailContexts: [
        {
          subject: 'Project Update',
          snippet: 'Here is the latest update on our project',
          direction: 'received',
          emailType: 'business_project',
          urgencyLevel: 'medium',
          sentimentTone: 'positive',
          requiresResponse: true,
          hasAttachments: false,
          fromDomain: 'example.com'
        }
      ],
      calendarEvents: [
        {
          summary: 'Weekly Standup',
          attendeeCount: 5,
          date: '2024-01-10T09:00:00Z'
        }
      ],
      relationshipSignals: {
        responseRate: 85,
        initiationRate: 40,
        meetingFrequency: 2,
        projectCollaboration: true,
        personalConnection: false,
        avgResponseTime: 4,
        avgThreadDepth: 3,
        businessHoursPercent: 90,
        weekendCommunication: 5
      }
    };

    it('should analyze contact relevance using LLM', async () => {
      const mockAnalysis: ContactRelevanceAnalysis = {
        relationship_strength: 0.8,
        business_relevance: 0.9,
        engagement_quality: 0.85,
        relationship_type: 'colleague',
        priority_score: 0.88,
        key_indicators: ['High response rate', 'Regular meetings', 'Project collaboration'],
        suggested_action: 'high_priority_add',
        confidence: 0.9
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(mockAnalysis));
      
      await analyzer.initialize();
      const result = await analyzer.analyzeContactRelevance(mockContactData);

      expect(result).toEqual(mockAnalysis);
      expect(mockPromptManager.getPrompt).toHaveBeenCalledWith(
        'gmail-contact-analysis',
        'relationship_analysis',
        expect.objectContaining({
          name: 'John Doe',
          email: 'john.doe@example.com',
          frequency: 5
        })
      );
      expect(mockAIService.generateResponse).toHaveBeenCalledWith(
        'mocked prompt',
        expect.objectContaining({
          temperature: 0.1,
          maxTokens: 600
        })
      );
    });

    it('should cache analysis results', async () => {
      const mockAnalysis: ContactRelevanceAnalysis = {
        relationship_strength: 0.7,
        business_relevance: 0.8,
        engagement_quality: 0.75,
        relationship_type: 'client',
        priority_score: 0.78,
        key_indicators: ['Regular communication'],
        suggested_action: 'add_to_contacts',
        confidence: 0.8
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(mockAnalysis));
      
      await analyzer.initialize();
      
      // First call
      const result1 = await analyzer.analyzeContactRelevance(mockContactData);
      
      // Second call should use cache
      const result2 = await analyzer.analyzeContactRelevance(mockContactData);

      expect(result1).toEqual(result2);
      expect(mockAIService.generateResponse).toHaveBeenCalledTimes(1);
    });

    it('should provide fallback analysis when LLM fails', async () => {
      mockAIService.generateResponse.mockRejectedValue(new Error('LLM failed'));
      
      await analyzer.initialize();
      const result = await analyzer.analyzeContactRelevance(mockContactData);

      expect(result.relationship_type).toBe('colleague');
      expect(result.suggested_action).toMatch(/add_to_contacts|monitor/);
      expect(result.confidence).toBe(0.5);
      expect(result.key_indicators).toContain('Fallback analysis - LLM unavailable');
    });

    it('should handle invalid LLM responses', async () => {
      mockAIService.generateResponse.mockResolvedValue('invalid json');
      
      await analyzer.initialize();
      const result = await analyzer.analyzeContactRelevance(mockContactData);

      // Should fall back to rule-based analysis
      expect(result.confidence).toBe(0.5);
      expect(logger.error).toHaveBeenCalledWith(
        'LLM contact analysis failed, using fallback',
        expect.any(Object)
      );
    });

    it('should validate analysis results', async () => {
      const invalidAnalysis = {
        relationship_strength: 1.5, // Invalid: > 1.0
        business_relevance: 0.8,
        engagement_quality: 0.7,
        relationship_type: 'colleague',
        priority_score: 0.8,
        key_indicators: [],
        suggested_action: 'add_to_contacts',
        confidence: 0.9
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(invalidAnalysis));
      
      await analyzer.initialize();
      const result = await analyzer.analyzeContactRelevance(mockContactData);

      // Should fall back due to validation failure
      expect(result.confidence).toBe(0.5);
    });
  });

  describe('classifyEmail', () => {
    it('should classify emails using LLM', async () => {
      const mockClassification: EmailClassification = {
        email_type: 'business_meeting',
        urgency_level: 'high',
        sentiment_tone: 'positive',
        requires_response: true,
        confidence: 0.9
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(mockClassification));
      
      await analyzer.initialize();
      const result = await analyzer.classifyEmail(
        'Urgent: Team Meeting Tomorrow',
        'Please confirm your attendance for tomorrow\'s meeting',
        'company.com',
        false
      );

      expect(result).toEqual(mockClassification);
      expect(mockPromptManager.getPrompt).toHaveBeenCalledWith(
        'gmail-contact-analysis',
        'email_classification',
        expect.objectContaining({
          subject: 'Urgent: Team Meeting Tomorrow',
          fromDomain: 'company.com'
        })
      );
    });

    it('should cache email classifications', async () => {
      const mockClassification: EmailClassification = {
        email_type: 'business_casual',
        urgency_level: 'medium',
        sentiment_tone: 'neutral',
        requires_response: false,
        confidence: 0.8
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(mockClassification));
      
      await analyzer.initialize();
      
      // First call
      const result1 = await analyzer.classifyEmail('Test Subject', 'Test content', 'test.com');
      
      // Second call should use cache
      const result2 = await analyzer.classifyEmail('Test Subject', 'Test content', 'test.com');

      expect(result1).toEqual(result2);
      expect(mockAIService.generateResponse).toHaveBeenCalledTimes(1);
    });

    it('should provide fallback classification when LLM fails', async () => {
      mockAIService.generateResponse.mockRejectedValue(new Error('Classification failed'));
      
      await analyzer.initialize();
      const result = await analyzer.classifyEmail(
        'Project Update',
        'Here is the update',
        'company.com'
      );

      expect(result.email_type).toBe('business_project');
      expect(result.confidence).toBe(0.6);
      expect(logger.warn).toHaveBeenCalledWith(
        'Email classification failed, using fallback',
        expect.any(Object)
      );
    });
  });

  describe('enrichContactData', () => {
    it('should enrich contact data using LLM', async () => {
      const mockEnrichment: ContactEnrichment = {
        full_name: 'John Michael Doe',
        job_title: 'Senior Software Engineer',
        company_name: 'Tech Corp',
        phone_number: '+1-555-0123',
        location: 'San Francisco, CA',
        department: 'Engineering',
        professional_interests: ['Machine Learning', 'Cloud Computing'],
        relationship_context: 'Project collaborator',
        confidence_level: 0.85
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(mockEnrichment));
      
      await analyzer.initialize();
      const result = await analyzer.enrichContactData(
        'john.doe@techcorp.com',
        'John Doe',
        ['John Doe\nSenior Software Engineer\nTech Corp\n+1-555-0123'],
        ['Project Alpha Discussion', 'ML Model Review']
      );

      expect(result).toEqual(mockEnrichment);
      expect(mockPromptManager.getPrompt).toHaveBeenCalledWith(
        'gmail-contact-analysis',
        'contact_enrichment',
        expect.objectContaining({
          email: 'john.doe@techcorp.com',
          knownName: 'John Doe'
        })
      );
    });

    it('should handle enrichment failures gracefully', async () => {
      mockAIService.generateResponse.mockRejectedValue(new Error('Enrichment failed'));
      
      await analyzer.initialize();
      const result = await analyzer.enrichContactData(
        'test@example.com',
        'Test User',
        [],
        []
      );

      expect(result.full_name).toBeNull();
      expect(result.confidence_level).toBe(0.0);
    });
  });

  describe('calculateRelationshipSignals', () => {
    const mockEmailContexts: EmailContext[] = [
      {
        subject: 'Project Update',
        snippet: 'Update on our current project',
        direction: 'received',
        emailType: 'business_project',
        urgencyLevel: 'medium',
        sentimentTone: 'positive',
        requiresResponse: true,
        hasAttachments: false,
        fromDomain: 'company.com'
      },
      {
        subject: 'Re: Project Update',
        snippet: 'Thanks for the update',
        direction: 'sent',
        emailType: 'business_project',
        urgencyLevel: 'low',
        sentimentTone: 'positive',
        requiresResponse: false,
        hasAttachments: false,
        fromDomain: 'mycompany.com'
      }
    ];

    it('should calculate relationship signals from email contexts', () => {
      const signals = analyzer.calculateRelationshipSignals(mockEmailContexts, 'me@mycompany.com');

      expect(signals.responseRate).toBeGreaterThanOrEqual(0);
      expect(signals.initiationRate).toBeGreaterThanOrEqual(0);
      expect(signals.projectCollaboration).toBe(true); // Business project emails
      expect(signals.avgThreadDepth).toBeGreaterThan(0);
    });

    it('should handle empty email contexts', () => {
      const signals = analyzer.calculateRelationshipSignals([], 'me@company.com');

      expect(signals.responseRate).toBe(0);
      expect(signals.initiationRate).toBe(0);
      expect(signals.meetingFrequency).toBe(0);
      expect(signals.projectCollaboration).toBe(false);
    });
  });

  describe('cache management', () => {
    it('should clear all caches', async () => {
      const mockAnalysis: ContactRelevanceAnalysis = {
        relationship_strength: 0.8,
        business_relevance: 0.9,
        engagement_quality: 0.85,
        relationship_type: 'colleague',
        priority_score: 0.88,
        key_indicators: ['Test'],
        suggested_action: 'add_to_contacts',
        confidence: 0.9
      };

      mockAIService.generateResponse.mockResolvedValue(JSON.stringify(mockAnalysis));
      
      await analyzer.initialize();
      
      const mockContactData: EnhancedContactData = {
        email: 'test@example.com',
        name: 'Test User',
        frequency: 3,
        lastContact: new Date(),
        daysSinceLastContact: 5,
        emailContexts: [],
        calendarEvents: [],
        relationshipSignals: {
          responseRate: 50,
          initiationRate: 30,
          meetingFrequency: 1,
          projectCollaboration: false,
          personalConnection: false,
          avgResponseTime: 24,
          avgThreadDepth: 2,
          businessHoursPercent: 75,
          weekendCommunication: 10
        }
      };

      // Create cache entries
      await analyzer.analyzeContactRelevance(mockContactData);
      await analyzer.classifyEmail('Test', 'Test', 'test.com');

      // Clear cache
      analyzer.clearCache();

      // Next calls should not use cache
      await analyzer.analyzeContactRelevance(mockContactData);
      
      expect(mockAIService.generateResponse).toHaveBeenCalledTimes(3); // 2 initial + 1 after clear
    });
  });
});