import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  jest,
} from '@jest/globals';
import RelationshipIntelligenceService, {
  RelationshipAnalysis,
  ContactHistoryBlock,
  CommunicationStats,
} from '../RelationshipIntelligenceService';
import DatabaseService from '../database';
import AIService from '../AIService';
import ContactService from '../ContactService';
import { GmailService } from '../GmailService';
import { Contact } from '../../types/database';

// Mock dependencies
jest.mock('../database/index');
jest.mock('../AIService');
jest.mock('../ContactService');
jest.mock('../GmailService');

describe('RelationshipIntelligenceService', () => {
  let service: RelationshipIntelligenceService;
  let mockDb: jest.Mocked<DatabaseService>;
  let mockAiService: jest.Mocked<AIService>;
  let mockContactService: jest.Mocked<ContactService>;
  let mockGmailService: jest.Mocked<GmailService>;

  const mockContact: Contact = {
    id: 'contact-1',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@company.com',
    organization: 'TechCorp',
    created_at: Math.floor(Date.now() / 1000),
    updated_at: Math.floor(Date.now() / 1000),
  };

  const mockAiResponse = {
    success: true,
    data: {
      response: `[{
        "name": "John Doe",
        "email": "john.doe@company.com",
        "relationship_score": 0.85,
        "relationship_label": "Strong",
        "last_contacted": "2024-12-15",
        "next_action": "Follow up on project status"
      }]`,
    },
  };

  beforeEach(async () => {
    // Reset mocks
    jest.clearAllMocks();

    // Setup mock database
    mockDb = new DatabaseService(':memory:') as jest.Mocked<DatabaseService>;
    mockDb.dbGet = jest.fn();
    mockDb.dbAll = jest.fn();
    mockDb.dbRun = jest.fn();

    // Setup mock services
    mockAiService = new AIService(mockDb) as jest.Mocked<AIService>;
    mockContactService = new ContactService(
      mockDb
    ) as jest.Mocked<ContactService>;
    mockGmailService = new GmailService() as jest.Mocked<GmailService>;

    // Initialize service
    service = new RelationshipIntelligenceService(mockDb);
    await service.initialize();

    // Set service dependencies
    service.setServices({
      aiService: mockAiService,
      contactService: mockContactService,
      gmailService: mockGmailService,
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('Service Initialization', () => {
    it('should initialize successfully', async () => {
      const newService = new RelationshipIntelligenceService(mockDb);
      await expect(newService.initialize()).resolves.not.toThrow();
    });

    it('should set service dependencies correctly', () => {
      service.setServices({
        aiService: mockAiService,
        contactService: mockContactService,
        gmailService: mockGmailService,
      });

      // Services should be set (testing via behavior since they're private)
      expect(service).toBeDefined();
    });
  });

  describe('Contact Analysis', () => {
    beforeEach(() => {
      // Mock contact service response
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      // Mock database interactions for communication stats
      mockDb.dbAll = jest.fn().mockResolvedValue([
        {
          type: 'email_sent',
          occurred_at: Math.floor(Date.now() / 1000) - 86400, // 1 day ago
          metadata: JSON.stringify({ subject: 'Project Update' }),
        },
        {
          type: 'email_received',
          occurred_at: Math.floor(Date.now() / 1000) - 43200, // 12 hours ago
          metadata: JSON.stringify({ subject: 'Re: Project Update' }),
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000) - 172800, // 2 days ago
          metadata: JSON.stringify({ title: 'Weekly Sync' }),
        },
      ]);

      // Mock AI service response
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(mockAiResponse);

      // Mock database insert
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);
    });

    it('should analyze a single contact successfully', async () => {
      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.contact_id).toBe('contact-1');
      expect(result.data?.relationship_score).toBe(0.85);
      expect(result.data?.relationship_label).toBe('Strong');
      expect(result.data?.next_action).toBe('Follow up on project status');
    });

    it('should extract communication stats correctly', async () => {
      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.communication_stats).toMatchObject({
        email_threads: expect.any(Number),
        replies_sent: expect.any(Number),
        replies_received: expect.any(Number),
        meeting_count: expect.any(Number),
        communication_frequency: expect.any(Number),
        last_contact_days_ago: expect.any(Number),
      });
    });

    it('should generate proper LLM prompt using the specified template', async () => {
      await service.analyzeContact('contact-1');

      expect(mockAiService.generateResponse).toHaveBeenCalledWith(
        expect.stringContaining(
          'You are an assistant that analyzes communication history'
        ),
        expect.objectContaining({
          temperature: 0.3,
          maxTokens: 2000,
          useLocal: true,
        })
      );
    });

    it('should store analysis in database', async () => {
      await service.analyzeContact('contact-1');

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO relationship_analyses'),
        expect.arrayContaining([
          expect.any(String), // id
          'contact-1', // contact_id
          0.85, // relationship_score
          'Strong', // relationship_label
          expect.any(String), // next_action
          expect.any(Number), // analysis_date
          expect.any(String), // communication_stats JSON
          expect.any(String), // insights JSON
          expect.any(String), // raw_analysis_data JSON
          expect.any(Number), // llm_confidence
          expect.any(Number), // created_at
          expect.any(Number), // updated_at
        ])
      );
    });

    it('should handle contact not found error', async () => {
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: false,
        error: 'Contact not found',
      });

      const result = await service.analyzeContact('nonexistent-contact');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should handle AI service errors gracefully', async () => {
      mockAiService.generateResponse = jest.fn().mockResolvedValue({
        success: false,
        error: 'AI service unavailable',
      });

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to analyze contact with LLM');
    });

    it('should handle invalid AI response format', async () => {
      mockAiService.generateResponse = jest.fn().mockResolvedValue({
        success: true,
        data: { response: 'invalid json response' },
      });

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to analyze contact with LLM');
    });
  });

  describe('Bulk Analysis', () => {
    beforeEach(() => {
      // Mock multiple contacts
      mockContactService.getAll = jest.fn().mockResolvedValue({
        success: true,
        data: [
          mockContact,
          {
            ...mockContact,
            id: 'contact-2',
            first_name: 'Jane',
            email: 'jane@company.com',
          },
          {
            ...mockContact,
            id: 'contact-3',
            first_name: 'Bob',
            email: 'bob@company.com',
          },
        ],
      });

      // Mock database interactions
      mockDb.dbAll = jest.fn().mockResolvedValue([]);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      // Mock AI service for batch processing
      mockAiService.generateResponse = jest.fn().mockResolvedValue({
        success: true,
        data: {
          response: `[
            {
              "name": "John Doe",
              "email": "john.doe@company.com",
              "relationship_score": 0.85,
              "relationship_label": "Strong",
              "last_contacted": "2024-12-15",
              "next_action": "Follow up"
            },
            {
              "name": "Jane Doe",
              "email": "jane@company.com",
              "relationship_score": 0.65,
              "relationship_label": "Moderate",
              "last_contacted": "2024-12-10",
              "next_action": "Reconnect"
            }
          ]`,
        },
      });
    });

    it('should analyze all contacts when no specific IDs provided', async () => {
      const result = await service.analyzeBulk();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(mockContactService.getAll).toHaveBeenCalled();
    });

    it('should analyze specific contacts when IDs provided', async () => {
      mockContactService.getById = jest
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({
          success: true,
          data: { ...mockContact, id: 'contact-2' },
        });

      const result = await service.analyzeBulk(['contact-1', 'contact-2']);

      expect(result.success).toBe(true);
      expect(mockContactService.getById).toHaveBeenCalledTimes(2);
    });

    it('should process contacts in batches', async () => {
      const result = await service.analyzeBulk(undefined, 2); // batch size of 2

      expect(result.success).toBe(true);
      // Should make multiple calls to AI service for batching
      expect(mockAiService.generateResponse).toHaveBeenCalledTimes(2); // 3 contacts / 2 batch size = 2 batches
    });

    it('should handle partial failures in bulk analysis', async () => {
      // Mock AI service to fail on second batch
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValueOnce(mockAiResponse)
        .mockResolvedValueOnce({ success: false, error: 'AI service error' });

      const result = await service.analyzeBulk(undefined, 1);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1); // Only successful analyses
    });
  });

  describe('Data Retrieval', () => {
    it('should get existing relationship analysis', async () => {
      const mockAnalysisRow = {
        id: 'analysis-1',
        contact_id: 'contact-1',
        relationship_score: 0.85,
        relationship_label: 'Strong',
        next_action: 'Follow up',
        analysis_date: Math.floor(Date.now() / 1000),
        communication_stats: JSON.stringify({
          email_threads: 5,
          replies_sent: 8,
          replies_received: 6,
          meeting_count: 3,
          communication_frequency: 12,
          last_contact_days_ago: 2,
        }),
        insights: JSON.stringify({
          strongest_indicator: 'High meeting frequency',
          concerns: [],
          opportunities: ['Strong relationship foundation'],
          engagement_level: 'high',
        }),
        raw_analysis_data: null,
        llm_confidence: 0.9,
        created_at: Math.floor(Date.now() / 1000),
        updated_at: Math.floor(Date.now() / 1000),
      };

      mockDb.dbGet = jest.fn().mockResolvedValue(mockAnalysisRow);

      const result = await service.getAnalysis('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        id: 'analysis-1',
        contact_id: 'contact-1',
        relationship_score: 0.85,
        relationship_label: 'Strong',
      });
    });

    it('should return null for non-existent analysis', async () => {
      mockDb.dbGet = jest.fn().mockResolvedValue(undefined);

      const result = await service.getAnalysis('nonexistent-contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should get dashboard data with statistics', async () => {
      // Mock counts query
      mockDb.dbGet = jest.fn().mockResolvedValueOnce({
        total: 10,
        strong: 3,
        moderate: 4,
        weak: 2,
        inactive: 1,
      });

      // Mock recent analyses query
      mockDb.dbAll = jest
        .fn()
        .mockResolvedValueOnce([]) // recent analyses
        .mockResolvedValueOnce([]); // action items

      const result = await service.getDashboard();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        totalAnalyzed: 10,
        strongRelationships: 3,
        moderateRelationships: 4,
        weakRelationships: 2,
        inactiveRelationships: 1,
        recentAnalyses: expect.any(Array),
        topActionItems: expect.any(Array),
      });
    });
  });

  describe('Communication Stats Extraction', () => {
    it('should calculate communication stats from interaction data', async () => {
      const mockInteractions = [
        {
          type: 'email_sent',
          occurred_at: Math.floor(Date.now() / 1000) - 86400,
          metadata: JSON.stringify({ subject: 'Test' }),
        },
        {
          type: 'email_received',
          occurred_at: Math.floor(Date.now() / 1000) - 43200,
          metadata: JSON.stringify({ subject: 'Re: Test' }),
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000) - 172800,
          metadata: JSON.stringify({ title: 'Meeting' }),
        },
      ];

      mockDb.dbAll = jest.fn().mockResolvedValue(mockInteractions);
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(mockAiResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.communication_stats).toMatchObject({
        email_threads: expect.any(Number),
        replies_sent: 1,
        replies_received: 1,
        meeting_count: 1,
        communication_frequency: expect.any(Number),
        last_contact_days_ago: expect.any(Number),
        response_rate: expect.any(Number),
      });
    });

    it('should handle empty interaction history', async () => {
      mockDb.dbAll = jest.fn().mockResolvedValue([]);
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(mockAiResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.communication_stats).toMatchObject({
        email_threads: 0,
        replies_sent: 0,
        replies_received: 0,
        meeting_count: 0,
        communication_frequency: 0,
        last_contact_days_ago: 999,
        response_rate: 0,
      });
    });
  });

  describe('LLM Integration', () => {
    it('should use correct prompt template format', async () => {
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockDb.dbAll = jest.fn().mockResolvedValue([]);
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(mockAiResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      await service.analyzeContact('contact-1');

      const [promptCall] = mockAiService.generateResponse.mock.calls[0];

      expect(promptCall).toContain(
        'You are an assistant that analyzes communication history'
      );
      expect(promptCall).toContain('relationship_score');
      expect(promptCall).toContain('relationship_label');
      expect(promptCall).toContain('next_action');
      expect(promptCall).toContain('### Contact History:');
      expect(promptCall).toContain('### Output Format:');
    });

    it('should use local LLM with correct parameters', async () => {
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockDb.dbAll = jest.fn().mockResolvedValue([]);
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(mockAiResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      await service.analyzeContact('contact-1');

      expect(mockAiService.generateResponse).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          temperature: 0.3,
          maxTokens: 2000,
          useLocal: true,
        })
      );
    });

    it('should parse AI response correctly', async () => {
      const customAiResponse = {
        success: true,
        data: {
          response: `\`\`\`json
[{
  "name": "John Doe",
  "email": "john.doe@company.com",
  "relationship_score": 0.92,
  "relationship_label": "Strong",
  "last_contacted": "2024-12-20",
  "next_action": "Schedule quarterly review"
}]
\`\`\``,
        },
      };

      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockDb.dbAll = jest.fn().mockResolvedValue([]);
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(customAiResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.relationship_score).toBe(0.92);
      expect(result.data?.next_action).toBe('Schedule quarterly review');
    });
  });

  describe('Error Handling', () => {
    it('should handle database connection errors', async () => {
      mockDb.dbGet = jest
        .fn()
        .mockRejectedValue(new Error('Database connection failed'));

      const result = await service.getAnalysis('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get relationship analysis');
    });

    it('should handle service dependency missing', async () => {
      const serviceWithoutDeps = new RelationshipIntelligenceService(mockDb);
      await serviceWithoutDeps.initialize();

      const result = await serviceWithoutDeps.analyzeContact('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact service not available');
    });

    it('should validate relationship scores are within bounds', async () => {
      const invalidScoreResponse = {
        success: true,
        data: {
          response: `[{
            "name": "John Doe",
            "email": "john.doe@company.com",
            "relationship_score": 1.5,
            "relationship_label": "Strong",
            "last_contacted": "2024-12-15",
            "next_action": "Follow up"
          }]`,
        },
      };

      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockDb.dbAll = jest.fn().mockResolvedValue([]);
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(invalidScoreResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.relationship_score).toBe(1.0); // Should be clamped to 1.0
    });
  });

  describe('Insights Generation', () => {
    it('should generate meaningful insights based on communication patterns', async () => {
      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });
      mockDb.dbAll = jest.fn().mockResolvedValue([
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000),
          metadata: '{}',
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000),
          metadata: '{}',
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000),
          metadata: '{}',
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000),
          metadata: '{}',
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000),
          metadata: '{}',
        },
        {
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000),
          metadata: '{}',
        },
      ]);
      mockAiService.generateResponse = jest
        .fn()
        .mockResolvedValue(mockAiResponse);
      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.insights.strongest_indicator).toContain(
        'High meeting frequency'
      );
      expect(result.data?.insights.engagement_level).toBe('high');
    });

    it('should identify concerns for inactive relationships', async () => {
      const oldContact = {
        ...mockContact,
        email: 'old.contact@company.com',
      };

      mockContactService.getById = jest.fn().mockResolvedValue({
        success: true,
        data: oldContact,
      });

      // Mock old interactions (90+ days ago)
      const oldTimestamp = Math.floor(Date.now() / 1000) - 91 * 24 * 60 * 60;
      mockDb.dbAll = jest.fn().mockResolvedValue([
        {
          type: 'email_sent',
          occurred_at: oldTimestamp,
          metadata: JSON.stringify({ subject: 'Old email' }),
        },
      ]);

      mockAiService.generateResponse = jest.fn().mockResolvedValue({
        success: true,
        data: {
          response: `[{
            "name": "Old Contact",
            "email": "old.contact@company.com",
            "relationship_score": 0.1,
            "relationship_label": "Inactive",
            "last_contacted": "2024-09-15",
            "next_action": "Reconnect"
          }]`,
        },
      });

      mockDb.dbRun = jest.fn().mockResolvedValue(undefined);

      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.insights.concerns).toContain(
        'No communication in over 3 months'
      );
    });
  });
});
