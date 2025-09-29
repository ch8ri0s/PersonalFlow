/**
 * Centralized Knowledge Graph Service Mocks
 *
 * This file provides consistent mocks for all KG services to ensure
 * tests are reliable and maintainable.
 */

import { vi } from 'vitest';

// Mock database that provides better-sqlite3 interface
export const createMockKGDatabase = () => {
  const mockPreparedStatement = {
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
    bind: vi.fn(),
  };

  const mockDatabase = {
    db: {
      prepare: vi.fn(() => mockPreparedStatement),
      exec: vi.fn(),
      close: vi.fn(),
      pragma: vi.fn().mockReturnValue([]),
      transaction: vi.fn().mockImplementation((fn: Function) => fn),
    },
    prepare: vi.fn(() => mockPreparedStatement),
    exec: vi.fn(),
    close: vi.fn(),
    pragma: vi.fn().mockReturnValue([]),
    transaction: vi.fn().mockImplementation((fn: Function) => fn),
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
  };

  return mockDatabase;
};

// Mock TransformersService for AI operations
export const createMockTransformersService = () => ({
  initialize: vi.fn().mockResolvedValue(true),
  generateEmbedding: vi.fn().mockResolvedValue(new Float32Array([0.1, 0.2, 0.3])),
  isAvailable: vi.fn().mockReturnValue(true),
  shutdown: vi.fn().mockResolvedValue(undefined),
  extractEntitiesWithLLM: vi.fn().mockResolvedValue([
    {
      type: 'Contact',
      data: { first_name: 'John', last_name: 'Doe' },
      confidence: 0.9
    }
  ]),
  analyzeForDuplication: vi.fn().mockResolvedValue({
    isDuplicate: false,
    confidence: 0.2,
    reasoning: 'Different entities'
  }),
});

// Mock HTMLParserService
export const createMockHTMLParserService = () => ({
  initialize: vi.fn().mockResolvedValue(true),
  parseLinkedInProfile: vi.fn().mockResolvedValue({
    name: 'John Doe',
    headline: 'Software Engineer',
    location: 'San Francisco',
  }),
  parseCompanyData: vi.fn().mockResolvedValue({
    name: 'Acme Corp',
    industry: 'Technology',
    size: '100-500 employees',
  }),
  cleanForLLM: vi.fn().mockResolvedValue('Clean text content'),
  shutdown: vi.fn().mockResolvedValue(undefined),
});

// Sample entities for testing
export const sampleEntities = {
  contact: {
    id: 'contact-1',
    type: 'Contact',
    name: 'John Doe',
    properties: JSON.stringify({
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
    }),
    confidence: 1.0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  company: {
    id: 'company-1',
    type: 'Company',
    name: 'Acme Corp',
    properties: JSON.stringify({
      domain: 'acme.com',
      industry: 'Technology',
      size: '100-500',
    }),
    confidence: 1.0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  email: {
    id: 'email-1',
    type: 'Email',
    name: 'john@example.com',
    properties: JSON.stringify({
      address: 'john@example.com',
      type: 'work',
    }),
    confidence: 1.0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
};

// Sample relationships
export const sampleRelations = {
  contactEmail: {
    id: 'rel-1',
    from_entity_id: 'contact-1',
    to_entity_id: 'email-1',
    relation_type: 'has_email',
    properties: JSON.stringify({ is_primary: true }),
    confidence: 1.0,
    created_at: new Date().toISOString(),
  },
  contactCompany: {
    id: 'rel-2',
    from_entity_id: 'contact-1',
    to_entity_id: 'company-1',
    relation_type: 'works_at',
    properties: JSON.stringify({ position: 'Software Engineer' }),
    confidence: 1.0,
    created_at: new Date().toISOString(),
  },
};

// Mock service dependencies
export const createMockServiceDependencies = () => ({
  database: createMockKGDatabase(),
  transformersService: createMockTransformersService(),
  htmlParserService: createMockHTMLParserService(),
});

// Helper to setup service with mocked dependencies
export const setupServiceWithMocks = async (ServiceClass: any, overrides: any = {}) => {
  const mockDeps = createMockServiceDependencies();
  const mergedDeps = { ...mockDeps, ...overrides };

  const service = new ServiceClass(mergedDeps.database);

  // Inject other dependencies if needed
  if (service.setTransformersService) {
    service.setTransformersService(mergedDeps.transformersService);
  }
  if (service.setHtmlParserService) {
    service.setHtmlParserService(mergedDeps.htmlParserService);
  }

  await service.initialize();

  return { service, mocks: mergedDeps };
};