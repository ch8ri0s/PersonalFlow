/**
 * Service Mock Factory
 * 
 * Centralized factory for creating consistent service mocks across all tests
 * This solves the service initialization cascade failures identified in the test review
 */

import { vi } from 'vitest';
import type { ServiceResult } from '../../src/types/services';

/**
 * Mock ContactDeduplicationService with proper strategy implementation
 */
export class MockContactDeduplicationService {
  private strategies = new Map();

  constructor() {
    // Add default strategies with getName() method
    this.strategies.set('fuzzy', {
      getName: () => 'FuzzyMatching',
      getDisplayName: () => 'Fuzzy Matching',
      getPriority: () => 1,
      isAvailable: () => true,
      initialize: vi.fn().mockResolvedValue(undefined),
      checkForDuplicates: vi.fn().mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0,
        reasoning: 'No duplicates found',
      }),
    });

    this.strategies.set('vector', {
      getName: () => 'VectorEmbedding', 
      getDisplayName: () => 'Vector Embedding',
      getPriority: () => 2,
      isAvailable: () => true,
      initialize: vi.fn().mockResolvedValue(undefined),
      checkForDuplicates: vi.fn().mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0,
        reasoning: 'No duplicates found',
      }),
    });
  }

  // Core service methods
  initialize = vi.fn().mockResolvedValue(undefined);
  shutdown = vi.fn().mockResolvedValue(undefined);
  isConnected = vi.fn().mockReturnValue(true);

  // Deduplication methods
  checkForDuplicates = vi.fn().mockResolvedValue({
    success: true,
    data: {
      hasDuplicates: false,
      possibleDuplicates: [],
      confidence: 0,
      reasoning: 'No duplicates found',
    },
  });

  mergeDuplicate = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'merged-contact-123', merged: true },
  });

  // Strategy management
  getAvailableStrategies = vi.fn().mockReturnValue(Array.from(this.strategies.values()));
  getStrategy = vi.fn().mockImplementation((name: string) => this.strategies.get(name));
  setStrategy = vi.fn();

  reset() {
    vi.clearAllMocks();
    this.initialize.mockResolvedValue(undefined);
    this.checkForDuplicates.mockResolvedValue({
      success: true,
      data: {
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0,
        reasoning: 'No duplicates found',
      },
    });
  }
}

/**
 * Mock CompanyIntelligenceService
 */
export class MockCompanyIntelligenceService {
  initialize = vi.fn().mockResolvedValue(undefined);
  shutdown = vi.fn().mockResolvedValue(undefined);
  isConnected = vi.fn().mockReturnValue(true);

  extractFromContact = vi.fn().mockResolvedValue({
    success: true,
    data: {
      companyName: 'Test Company',
      domain: 'testcompany.com',
      confidence: 0.85,
    },
  });

  enrichCompanyData = vi.fn().mockResolvedValue({
    success: true,
    data: {
      industry: 'Technology',
      size: '50-100 employees',
      location: 'San Francisco, CA',
    },
  });

  reset() {
    vi.clearAllMocks();
  }
}

/**
 * Mock ContactService
 */
export class MockContactService {
  initialize = vi.fn().mockResolvedValue(undefined);
  shutdown = vi.fn().mockResolvedValue(undefined);
  isConnected = vi.fn().mockReturnValue(true);

  create = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-123', firstName: 'Test', lastName: 'User' },
  });

  getById = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-123', firstName: 'Test', lastName: 'User' },
  });

  getAll = vi.fn().mockResolvedValue({
    success: true,
    data: [],
  });

  update = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-123', updated: true },
  });

  delete = vi.fn().mockResolvedValue({
    success: true,
    data: { deleted: true },
  });

  search = vi.fn().mockResolvedValue({
    success: true,
    data: [],
  });

  reset() {
    vi.clearAllMocks();
  }
}

/**
 * Mock AIService
 */
export class MockAIService {
  initialize = vi.fn().mockResolvedValue(undefined);
  shutdown = vi.fn().mockResolvedValue(undefined);
  isConnected = vi.fn().mockReturnValue(true);

  generateText = vi.fn().mockResolvedValue({
    success: true,
    data: {
      text: 'Generated text response',
      usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
    },
  });

  summarize = vi.fn().mockResolvedValue({
    success: true,
    data: {
      summary: 'Text summary',
      keyPoints: ['Point 1', 'Point 2'],
      usage: { prompt_tokens: 15, completion_tokens: 10, total_tokens: 25 },
    },
  });

  enrichContact = vi.fn().mockResolvedValue({
    success: true,
    data: {
      enrichedData: {
        industry: 'Technology',
        title: 'Software Engineer',
        confidence: 0.85,
      },
    },
  });

  generateEmailTemplate = vi.fn().mockResolvedValue({
    success: true,
    data: {
      subject: 'Follow-up Email',
      body: 'Professional email template',
      tone: 'professional',
    },
  });

  reset() {
    vi.clearAllMocks();
  }
}

/**
 * Mock DatabaseService
 */
export class MockDatabaseService {
  initialize = vi.fn().mockResolvedValue(undefined);
  shutdown = vi.fn().mockResolvedValue(undefined);
  isConnected = vi.fn().mockReturnValue(true);

  dbRun = vi.fn().mockResolvedValue({ changes: 1, lastID: 'test-id' });
  dbGet = vi.fn().mockResolvedValue(null);
  dbAll = vi.fn().mockResolvedValue([]);

  beginTransaction = vi.fn().mockResolvedValue(undefined);
  commitTransaction = vi.fn().mockResolvedValue(undefined);
  rollbackTransaction = vi.fn().mockResolvedValue(undefined);

  encrypt = vi.fn().mockImplementation((data: any) => `encrypted:${data}`);
  decrypt = vi.fn().mockImplementation((data: any) => 
    typeof data === 'string' ? data.replace('encrypted:', '') : ''
  );

  prepare = vi.fn().mockReturnValue({
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  });

  reset() {
    vi.clearAllMocks();
  }
}

/**
 * Service Mock Factory - Main Factory Class
 */
export class ServiceMockFactory {
  /**
   * Create a mock ContactDeduplicationService
   */
  static createContactDeduplicationService(): MockContactDeduplicationService {
    return new MockContactDeduplicationService();
  }

  /**
   * Create a mock CompanyIntelligenceService
   */
  static createCompanyIntelligenceService(): MockCompanyIntelligenceService {
    return new MockCompanyIntelligenceService();
  }

  /**
   * Create a mock ContactService
   */
  static createContactService(): MockContactService {
    return new MockContactService();
  }

  /**
   * Create a mock AIService
   */
  static createAIService(): MockAIService {
    return new MockAIService();
  }

  /**
   * Create a mock DatabaseService
   */
  static createDatabaseService(): MockDatabaseService {
    return new MockDatabaseService();
  }

  /**
   * Create complete service registry mock
   */
  static createServiceRegistry() {
    return {
      contactService: this.createContactService(),
      contactDeduplicationService: this.createContactDeduplicationService(),
      companyIntelligenceService: this.createCompanyIntelligenceService(),
      aiService: this.createAIService(),
      databaseService: this.createDatabaseService(),
      
      // Additional common services
      userService: {
        initialize: vi.fn().mockResolvedValue(undefined),
        getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1', email: 'test@example.com' }),
      },
      settingsService: {
        initialize: vi.fn().mockResolvedValue(undefined),
        get: vi.fn().mockReturnValue(null),
        set: vi.fn().mockResolvedValue(undefined),
      },
    };
  }

  /**
   * Reset all mocks in a service registry
   */
  static resetServiceRegistry(services: any) {
    Object.values(services).forEach((service: any) => {
      if (service && typeof service.reset === 'function') {
        service.reset();
      }
    });
  }
}

export default ServiceMockFactory;