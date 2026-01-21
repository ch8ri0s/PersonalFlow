import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IpcMain } from 'electron';
import { logger } from '../../../src/utils/logger';
import DatabaseService from '../../../src/services/database';
import { CompanyService } from '../../../src/services/company';
import { CompanyExtractionService } from '../../../src/services/company/CompanyExtractionService';
import { CompanyDeduplicationService } from '../../../src/services/company/CompanyDeduplicationService';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../../src/utils/ipcErrorHandler';

// Mock dependencies
vi.mock('../../../src/utils/logger');
vi.mock('../../../src/services/database');
vi.mock('../../../src/services/company');
vi.mock('../../../src/services/company/CompanyExtractionService');
vi.mock('../../../src/services/company/CompanyDeduplicationService');
vi.mock('../../../src/utils/ipcErrorHandler');

// Mock the serviceManager module
const mockServiceManager = {
  getServices: vi.fn(),
};

vi.mock('../../../src/electron/serviceManager', () => mockServiceManager);

describe('Company Extraction Review IPC Handlers', () => {
  let mockIpcMain: Partial<IpcMain>;
  let mockDb: Partial<DatabaseService>;
  let mockCompanyService: Partial<CompanyService>;
  let mockExtractionService: Partial<CompanyExtractionService>;
  let mockDeduplicationService: Partial<CompanyDeduplicationService>;
  let handlerMap: Map<string, Function>;

  beforeEach(() => {
    vi.clearAllMocks();

    handlerMap = new Map();

    mockIpcMain = {
      handle: vi.fn((channel: string, handler: Function) => {
        handlerMap.set(channel, handler);
      }),
      removeHandler: vi.fn(),
      removeAllListeners: vi.fn(),
    };

    mockDb = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
    };

    mockCompanyService = {
      db: mockDb as DatabaseService,
      create: vi.fn(),
      linkContactToCompany: vi.fn(),
    };

    mockExtractionService = {
      extractCompaniesForReview: vi.fn(),
      extractFromEmail: vi.fn(),
    };

    mockDeduplicationService = {
      findDuplicatesWithDecision: vi.fn(),
    };

    mockServiceManager.getServices.mockReturnValue({
      companyExtractionService: mockExtractionService,
      companyDeduplicationService: mockDeduplicationService,
    });

    // Mock createSuccessResult and createErrorResult
    (createSuccessResult as any).mockImplementation(
      (data: any, message?: string) => ({
        success: true,
        data,
        message,
      })
    );

    (createErrorResult as any).mockImplementation(
      (error: any, code?: IpcErrorCode, context?: string) => ({
        success: false,
        error,
        code,
        context,
      })
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('company:extractCompaniesForReview', () => {
    it('should successfully extract companies for review', async () => {
      const mockPotentialCompanies = [
        {
          id: 'comp-1',
          name: 'Test Company',
          domain: 'test.com',
          website: 'https://test.com',
          confidence_score: 0.85,
          source: 'john@test.com',
          sourceContact: {
            id: 'contact-1',
            name: 'John Doe',
            email: 'john@test.com',
          },
          isNew: true,
        },
      ];

      const mockSummary = {
        processed: 5,
        extracted: 1,
        errors: [],
      };

      mockExtractionService.extractCompaniesForReview!.mockResolvedValue({
        success: true,
        data: {
          potentialCompanies: mockPotentialCompanies,
          summary: mockSummary,
        },
      });

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:extractCompaniesForReview');
      expect(handler).toBeDefined();

      const result = await handler!({}, {});

      expect(
        mockExtractionService.extractCompaniesForReview
      ).toHaveBeenCalled();
      expect(createSuccessResult).toHaveBeenCalledWith({
        extractedCompanies: mockPotentialCompanies,
        summary: mockSummary,
      });
    });

    it('should handle extraction service not available', async () => {
      mockServiceManager.getServices.mockReturnValue({
        companyExtractionService: null,
        companyDeduplicationService: mockDeduplicationService,
      });

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:extractCompaniesForReview');
      const result = await handler!({}, {});

      expect(createErrorResult).toHaveBeenCalledWith(
        'Company extraction service not available',
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'Company Extraction'
      );
    });

    it('should handle extraction service failure', async () => {
      mockExtractionService.extractCompaniesForReview!.mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:extractCompaniesForReview');
      const result = await handler!({}, {});

      expect(createErrorResult).toHaveBeenCalledWith(
        'Failed to extract companies for review',
        IpcErrorCode.INTERNAL_ERROR,
        'Company Extraction'
      );
    });

    it('should handle unexpected errors', async () => {
      mockExtractionService.extractCompaniesForReview!.mockRejectedValue(
        new Error('Unexpected error')
      );

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:extractCompaniesForReview');
      const result = await handler!({}, {});

      expect(createErrorResult).toHaveBeenCalledWith(
        'Company extraction failed: Unexpected error',
        IpcErrorCode.INTERNAL_ERROR,
        'Company Extraction'
      );
    });
  });

  describe('company:batchCreateCompanies', () => {
    const mockCompaniesToCreate = [
      {
        name: 'Test Company 1',
        domain: 'test1.com',
        website: 'https://test1.com',
        confidence_score: 0.85,
        sourceContact: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'john@test1.com',
          title: 'CEO',
        },
      },
      {
        name: 'Test Company 2',
        domain: 'test2.com',
        website: 'https://test2.com',
        confidence_score: 0.75,
        sourceContact: {
          id: 'contact-2',
          name: 'Jane Smith',
          email: 'jane@test2.com',
          title: 'CTO',
        },
      },
    ];

    it('should successfully create companies in batch', async () => {
      const mockCreatedCompanies = [
        { id: 'comp-1', name: 'Test Company 1', domain: 'test1.com' },
        { id: 'comp-2', name: 'Test Company 2', domain: 'test2.com' },
      ];

      mockCompanyService
        .create!.mockResolvedValueOnce({
          success: true,
          data: mockCreatedCompanies[0],
        })
        .mockResolvedValueOnce({
          success: true,
          data: mockCreatedCompanies[1],
        });

      mockCompanyService.linkContactToCompany!.mockResolvedValue({
        success: true,
        data: { id: 'emp-1' },
      });

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, mockCompaniesToCreate);

      expect(mockCompanyService.create).toHaveBeenCalledTimes(2);
      expect(mockCompanyService.linkContactToCompany).toHaveBeenCalledTimes(2);

      expect(createSuccessResult).toHaveBeenCalledWith({
        created: 2,
        errors: [],
        createdCompanies: mockCreatedCompanies,
      });
    });

    it('should handle validation error for empty array', async () => {
      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, []);

      expect(createErrorResult).toHaveBeenCalledWith(
        'No companies provided for creation',
        IpcErrorCode.VALIDATION_ERROR,
        'Batch Company Creation'
      );
    });

    it('should handle validation error for invalid input', async () => {
      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, null);

      expect(createErrorResult).toHaveBeenCalledWith(
        'No companies provided for creation',
        IpcErrorCode.VALIDATION_ERROR,
        'Batch Company Creation'
      );
    });

    it('should handle partial failures gracefully', async () => {
      const mockCreatedCompany = {
        id: 'comp-1',
        name: 'Test Company 1',
        domain: 'test1.com',
      };

      mockCompanyService
        .create!.mockResolvedValueOnce({
          success: true,
          data: mockCreatedCompany,
        })
        .mockResolvedValueOnce({ success: false, error: 'Creation failed' });

      mockCompanyService.linkContactToCompany!.mockResolvedValue({
        success: true,
        data: { id: 'emp-1' },
      });

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, mockCompaniesToCreate);

      expect(createSuccessResult).toHaveBeenCalledWith({
        created: 1,
        errors: ['Failed to create Test Company 2: Creation failed'],
        createdCompanies: [mockCreatedCompany],
      });
    });

    it('should handle linking failures gracefully', async () => {
      const mockCreatedCompany = {
        id: 'comp-1',
        name: 'Test Company 1',
        domain: 'test1.com',
      };

      mockCompanyService.create!.mockResolvedValue({
        success: true,
        data: mockCreatedCompany,
      });

      mockCompanyService.linkContactToCompany!.mockRejectedValue(
        new Error('Linking failed')
      );

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, [mockCompaniesToCreate[0]]);

      expect(mockCompanyService.create).toHaveBeenCalledTimes(1);
      expect(mockCompanyService.linkContactToCompany).toHaveBeenCalledTimes(1);

      // Should still succeed with company creation, just log the linking error
      expect(createSuccessResult).toHaveBeenCalledWith({
        created: 1,
        errors: [],
        createdCompanies: [mockCreatedCompany],
      });
    });

    it('should handle unexpected errors', async () => {
      mockCompanyService.create!.mockRejectedValue(
        new Error('Unexpected error')
      );

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, mockCompaniesToCreate);

      expect(createErrorResult).toHaveBeenCalledWith(
        'Batch company creation failed: Unexpected error',
        IpcErrorCode.INTERNAL_ERROR,
        'Batch Company Creation'
      );
    });

    it('should process companies without source contacts', async () => {
      const companiesWithoutContacts = [
        {
          name: 'Test Company',
          domain: 'test.com',
          website: 'https://test.com',
          confidence_score: 0.85,
        },
      ];

      const mockCreatedCompany = {
        id: 'comp-1',
        name: 'Test Company',
        domain: 'test.com',
      };

      mockCompanyService.create!.mockResolvedValue({
        success: true,
        data: mockCreatedCompany,
      });

      // Import and register handlers
      const { registerCompanyServiceHandlers } = await import(
        '../../../src/electron/handlers/companyServiceHandlers'
      );
      registerCompanyServiceHandlers(
        mockIpcMain as IpcMain,
        mockDb as DatabaseService,
        mockCompanyService as CompanyService
      );

      // Get and call the handler
      const handler = handlerMap.get('company:batchCreateCompanies');
      const result = await handler!({}, companiesWithoutContacts);

      expect(mockCompanyService.create).toHaveBeenCalledTimes(1);
      expect(mockCompanyService.linkContactToCompany).not.toHaveBeenCalled();

      expect(createSuccessResult).toHaveBeenCalledWith({
        created: 1,
        errors: [],
        createdCompanies: [mockCreatedCompany],
      });
    });
  });
});
