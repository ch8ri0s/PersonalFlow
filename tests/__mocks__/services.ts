/**
 * Comprehensive Service Mocks for Testing
 *
 * Provides properly initialized service mocks that handle async initialization,
 * database connections, and service lifecycle management correctly.
 */

import { vi } from 'vitest';
import { v4 as uuidv4 } from 'uuid';

// Generate consistent UUIDs for test mocks
export const MOCK_CONTACT_ID = uuidv4();
export const MOCK_COMPANY_ID = uuidv4();
export const MOCK_USER_ID = uuidv4();
export const MOCK_EMPLOYMENT_OLD_ID = uuidv4();
export const MOCK_EMPLOYMENT_NEW_ID = uuidv4();

// Mock Database Service with proper initialization sequence
export const createMockDatabaseService = () => {
  let connected = false;
  let initialized = false;

  const service = {
    // Connection state
    isConnected: vi.fn(() => connected),
    isInitialized: vi.fn(() => initialized),

    // Lifecycle methods
    initialize: vi.fn().mockImplementation(async (config) => {
      // Initialize immediately - no artificial delays
      connected = true;
      initialized = true;
      return { success: true, data: undefined };
    }),
    shutdown: vi.fn().mockImplementation(async () => {
      connected = false;
      initialized = false;
    }),
    close: vi.fn().mockImplementation(async () => {
      connected = false;
      initialized = false;
    }),

    // Query methods
    query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    run: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
    get: vi.fn().mockResolvedValue(null),
    all: vi.fn().mockResolvedValue([]),

    // DatabaseService-specific methods (prefixed with db)
    dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
    dbGet: vi.fn().mockResolvedValue(null),
    dbAll: vi.fn().mockResolvedValue([]),
    all: vi.fn().mockResolvedValue([]),

    // Transaction methods
    beginTransaction: vi.fn().mockResolvedValue(undefined),
    commitTransaction: vi.fn().mockResolvedValue(undefined),
    rollbackTransaction: vi.fn().mockResolvedValue(undefined),
    transaction: vi.fn().mockImplementation(async (fn) => fn()),

    // Prepared statement methods
    prepare: vi.fn().mockReturnValue({
      run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
      get: vi.fn().mockReturnValue(null),
      all: vi.fn().mockReturnValue([]),
      finalize: vi.fn(),
    }),

    // Migration methods
    runMigrations: vi
      .fn()
      .mockResolvedValue({ success: true, migrationsRun: [] }),
    getMigrationStatus: vi
      .fn()
      .mockResolvedValue({ current: '001', available: [] }),

    // Encryption methods
    encrypt: vi
      .fn()
      .mockImplementation((data) => `encrypted:${JSON.stringify(data)}`),
    decrypt: vi.fn().mockImplementation((data) => {
      if (typeof data === 'string' && data.startsWith('encrypted:')) {
        try {
          return JSON.parse(data.replace('encrypted:', ''));
        } catch {
          return data.replace('encrypted:', '');
        }
      }
      return data;
    }),

    // Health check
    healthCheck: vi.fn().mockResolvedValue({ status: 'healthy', latency: 1 }),

    // Configuration
    getDatabasePath: vi.fn().mockReturnValue('/tmp/test.db'),

    // Mock state management for tests
    _setConnected: (value: boolean) => {
      connected = value;
    },
    _setInitialized: (value: boolean) => {
      initialized = value;
    },
  };

  return service;
};

// Mock Contact Service
export const createMockContactService = () => ({
  // CRUD operations
  create: vi.fn().mockImplementation(async (data) => ({
    success: true,
    data: {
      id: `mock-contact-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      firstName: data.firstName || 'Test',
      lastName: data.lastName || 'User',
      ...data,
    },
  })),
  getById: vi.fn().mockResolvedValue({ success: true, data: null }),
  getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
  update: vi
    .fn()
    .mockResolvedValue({ success: true, data: { id: MOCK_CONTACT_ID } }),
  delete: vi.fn().mockResolvedValue({ success: true, data: true }),
  bulkDelete: vi
    .fn()
    .mockResolvedValue({ success: true, data: { deletedCount: 0 } }),

  // Search operations
  search: vi.fn().mockResolvedValue({ success: true, data: [] }),
  findByEmail: vi.fn().mockResolvedValue({ success: true, data: null }),
  findByPhone: vi.fn().mockResolvedValue({ success: true, data: null }),

  // Deduplication
  checkDuplicates: vi.fn().mockResolvedValue({
    success: true,
    data: { hasDuplicates: false, possibleDuplicates: [], confidence: 0 },
  }),
  mergeDuplicates: vi
    .fn()
    .mockResolvedValue({ success: true, data: { mergedContactId: 'mock-id' } }),

  // Tag operations
  addTag: vi.fn().mockResolvedValue({ success: true, data: true }),
  removeTag: vi.fn().mockResolvedValue({ success: true, data: true }),
  getTags: vi.fn().mockResolvedValue({ success: true, data: [] }),

  // Lifecycle
  initialize: vi.fn().mockResolvedValue({ success: true }),
  shutdown: vi.fn().mockResolvedValue(undefined),

  // Health check
  isHealthy: vi.fn().mockReturnValue(true),
});

// Mock Company Service
export const createMockCompanyService = () => ({
  create: vi.fn().mockResolvedValue({
    success: true,
    data: { id: MOCK_COMPANY_ID, name: 'Test Company' },
  }),
  getById: vi.fn().mockResolvedValue({ success: true, data: null }),
  getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
  update: vi
    .fn()
    .mockResolvedValue({ success: true, data: { id: MOCK_COMPANY_ID } }),
  delete: vi.fn().mockResolvedValue({ success: true, data: true }),
  search: vi.fn().mockResolvedValue({ success: true, data: [] }),
  extractFromContact: vi.fn().mockResolvedValue({ success: true, data: null }),

  // Company extraction and intelligence methods
  extractFromEmail: vi.fn().mockImplementation(async (email: string) => {
    if (!email || !email.includes('@')) {
      return { success: true, data: null };
    }
    const domain = email.split('@')[1]?.toLowerCase();
    const personalDomains = [
      'gmail.com',
      'yahoo.com',
      'hotmail.com',
      'outlook.com',
    ];

    if (personalDomains.includes(domain)) {
      return { success: true, data: null };
    }

    const companyName = domain
      ?.split('.')[0]
      .split(/[-_]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join('');

    return {
      success: true,
      data: {
        id: `company-${domain}`,
        name: companyName,
        domain: domain,
        website: `https://${domain}`,
        confidence_score: 0.8,
      },
    };
  }),

  processAllContacts: vi.fn().mockImplementation(async () => {
    return {
      success: true,
      data: {
        processed: 4,
        companiesCreated: 2,
        employmentsCreated: 2,
        errors: [],
      },
    };
  }),

  deduplicateCompanies: vi.fn().mockResolvedValue({
    success: true,
    data: {
      duplicatesFound: 2,
      companiesMerged: 1,
      employmentsUpdated: 5,
    },
  }),

  getCompanyRelationships: vi
    .fn()
    .mockImplementation(async (companyId: string) => {
      return {
        parentCompany: 'parent-corp',
        relationshipType: 'subsidiary_of',
      };
    }),

  initialize: vi.fn().mockResolvedValue({ success: true }),
  shutdown: vi.fn().mockResolvedValue(undefined),
  isHealthy: vi.fn().mockReturnValue(true),
});

// Mock Configuration Service
export const createMockConfigurationService = () => ({
  get: vi
    .fn()
    .mockImplementation((key, defaultValue) => Promise.resolve(defaultValue)),
  set: vi.fn().mockResolvedValue(undefined),
  getAll: vi.fn().mockResolvedValue({}),
  has: vi.fn().mockResolvedValue(false),
  delete: vi.fn().mockResolvedValue(true),
  clear: vi.fn().mockResolvedValue(undefined),
  initialize: vi.fn().mockResolvedValue({ success: true }),
  shutdown: vi.fn().mockResolvedValue(undefined),
});

// Mock AI Service
export const createMockAIService = () => ({
  generateText: vi
    .fn()
    .mockResolvedValue({ success: true, data: 'Mock AI response' }),
  analyzeText: vi.fn().mockResolvedValue({
    success: true,
    data: { sentiment: 'neutral', entities: [] },
  }),
  embedText: vi
    .fn()
    .mockResolvedValue({ success: true, data: new Float32Array(128) }),
  isConfigured: vi.fn().mockReturnValue(true),
  initialize: vi.fn().mockResolvedValue({ success: true }),
  shutdown: vi.fn().mockResolvedValue(undefined),
});

// Mock Employment Service
export const createMockEmploymentService = () => ({
  linkContactToCompany: vi
    .fn()
    .mockImplementation(
      async (contactId: string, companyId: string, options: any) => {
        if (!contactId || !companyId) {
          throw new Error('Contact ID and Company ID are required');
        }

        // Check for foreign key constraint
        if (contactId === 'nonexistent-contact') {
          throw new Error('FOREIGN KEY constraint failed: contact_id');
        }

        const employment = {
          id: `employment-${Date.now()}`,
          contact_id: contactId,
          company_id: companyId,
          role: options.role || 'Employee',
          is_primary: options.isPrimary || false,
          start_date:
            options.startDate || new Date().toISOString().split('T')[0],
          end_date: options.endDate || null,
          detection_method: options.detectionMethod || 'manual',
        };

        return {
          employment,
          isNew: true,
        };
      }
    ),

  updateEmploymentHistory: vi
    .fn()
    .mockImplementation(async (contactId: string) => {
      // Mock employment history based on test scenarios
      if (contactId === 'contact-mobile-employee') {
        return [
          {
            id: MOCK_EMPLOYMENT_OLD_ID,
            contact_id: contactId,
            company_id: 'old-tech-company',
            is_primary: false,
            end_date: new Date().toISOString().split('T')[0],
          },
          {
            id: MOCK_EMPLOYMENT_NEW_ID,
            contact_id: contactId,
            company_id: 'new-startup',
            is_primary: true,
            end_date: null,
          },
        ];
      }
      if (contactId === 'contact-consultant') {
        return [];
      }
      return [];
    }),

  validateEmploymentData: vi.fn().mockImplementation(async (data: any) => {
    const errors = [];

    if (data.startDate && data.endDate) {
      const start = new Date(data.startDate);
      const end = new Date(data.endDate);
      if (end < start) {
        errors.push('end_date_before_start_date');
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }),

  fixPrimaryEmploymentViolations: vi
    .fn()
    .mockImplementation(async (contactId: string) => {
      return {
        violationsFound: 1,
        violationsFixed: 1,
      };
    }),

  initialize: vi.fn().mockResolvedValue({ success: true }),
  shutdown: vi.fn().mockResolvedValue(undefined),
});

// Mock Services Collection
export const createMockServices = () => ({
  DatabaseService: createMockDatabaseService(),
  ContactService: createMockContactService(),
  CompanyService: createMockCompanyService(),
  EmploymentService: createMockEmploymentService(),
  ConfigurationService: createMockConfigurationService(),
  AIService: createMockAIService(),
  analyticsService: {
    track: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    initialize: vi.fn().mockResolvedValue({ success: true }),
    shutdown: vi.fn().mockResolvedValue(undefined),
  },
  settingsService: {
    get: vi.fn().mockResolvedValue({}),
    set: vi.fn().mockResolvedValue(undefined),
    initialize: vi.fn().mockResolvedValue({ success: true }),
    shutdown: vi.fn().mockResolvedValue(undefined),
  },
  userService: {
    getCurrentUser: vi
      .fn()
      .mockResolvedValue({ success: true, data: { id: MOCK_USER_ID } }),
    initialize: vi.fn().mockResolvedValue({ success: true }),
    shutdown: vi.fn().mockResolvedValue(undefined),
  },
});

// Service Manager Mock
export const createMockServiceManager = (providedServices?: any) => {
  const services = providedServices || createMockServices();

  return {
    // Service access
    getServices: vi.fn().mockReturnValue(services),
    getService: vi.fn().mockImplementation((name: string) => services[name]),
    isServiceAvailable: vi.fn().mockReturnValue(true),

    // Lifecycle
    initialize: vi.fn().mockImplementation(async () => {
      // Simulate proper initialization sequence
      await new Promise((resolve) => setTimeout(resolve, 50));
      return {
        success: true,
        data: { servicesInitialized: Object.keys(services).length },
      };
    }),
    initializeServices: vi.fn().mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return services;
    }),
    shutdown: vi.fn().mockResolvedValue(undefined),

    // Health monitoring
    getHealthStatus: vi.fn().mockReturnValue({
      status: 'healthy',
      services: Object.keys(services).map((name) => ({
        name,
        status: 'healthy',
      })),
    }),
    triggerComprehensiveRefresh: vi.fn().mockImplementation(async () => {
      // Get the current database service state
      const dbService = services.DatabaseService;

      if (!dbService || !dbService.isConnected()) {
        throw new Error('Database service not initialized');
      }
      return { success: true, data: 'Refresh completed' };
    }),

    // Background operations
    startBackgroundTasks: vi.fn().mockResolvedValue(undefined),
    stopBackgroundTasks: vi.fn().mockResolvedValue(undefined),

    // Metrics
    getMetrics: vi.fn().mockReturnValue({
      uptime: Date.now(),
      servicesCount: Object.keys(services).length,
      healthyServices: Object.keys(services).length,
    }),

    // Internal services for test access
    _services: services,
  };
};

// DI Container Mock
export const createMockDIContainer = () => ({
  register: vi.fn(),
  resolve: vi.fn().mockImplementation((name: string) => {
    const services = createMockServices();
    return services[name] || null;
  }),
  has: vi.fn().mockReturnValue(true),
  isRegistered: vi.fn().mockReturnValue(true),
  shutdown: vi.fn().mockResolvedValue(undefined),
  getServices: vi.fn().mockReturnValue(createMockServices()),
  clear: vi.fn(),
});

// Test Utilities
export const setupMockServices = () => {
  const mockServices = createMockServices();
  const mockServiceManager = createMockServiceManager(mockServices);
  const mockDIContainer = createMockDIContainer();

  // Don't automatically initialize - let tests control the state
  // mockServices.DatabaseService.isConnected = vi.fn().mockReturnValue(true);
  // mockServices.DatabaseService.isInitialized = vi.fn().mockReturnValue(true);

  return {
    services: mockServices,
    serviceManager: mockServiceManager,
    diContainer: mockDIContainer,

    // Test helpers
    setDatabaseConnected: (connected: boolean) => {
      mockServices.DatabaseService._setConnected(connected);
    },
    simulateServiceInitialization: async () => {
      // Initialize database service properly
      await mockServices.DatabaseService.initialize();

      // Then initialize service manager which depends on database service
      await mockServiceManager.initialize();
    },
    simulateServiceFailure: (serviceName: string, error: string) => {
      if (mockServices[serviceName]) {
        const service = mockServices[serviceName];
        Object.keys(service).forEach((method) => {
          if (
            typeof service[method] === 'function' &&
            method !== 'initialize' &&
            method !== 'shutdown'
          ) {
            service[method] = vi.fn().mockRejectedValue(new Error(error));
          }
        });
      }
    },
  };
};
