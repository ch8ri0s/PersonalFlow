import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useCompanyIntelligence } from '../../../src/renderer/src/hooks/domain/useCompanyIntelligence';

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.kg API (not window.api - the hook uses window.kg)
const mockKgApi = {
  entity: {
    getByType: vi.fn(),
  },
  invoke: vi.fn(),
  on: vi.fn(),
};

describe('useCompanyIntelligence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mock functions
    mockKgApi.entity.getByType.mockClear();
    mockKgApi.invoke.mockClear();
    mockKgApi.on.mockClear();

    // Mock window.kg (this is what the hook actually uses)
    Object.defineProperty(window, 'kg', {
      value: mockKgApi,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.clearAllMocks();
    // Clean up window.kg
    delete (window as any).kg;
  });

  it('initializes with default state', async () => {
    // Mock the API calls to resolve immediately
    mockKgApi.entity.getByType.mockResolvedValue({ success: true, data: [] });

    const { result } = renderHook(() => useCompanyIntelligence());

    // Initial state before any loading starts
    expect(result.current.companies).toEqual([]);
    expect(result.current.analyses).toEqual([]);
    expect(result.current.duplicates).toEqual([]);
    expect(result.current.isAnalyzing).toBe(false);
    expect(result.current.analysisProgress).toBe(0);

    // Wait for the initial loading to complete
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('loads companies successfully', async () => {
    const mockCompanies = [
      { id: 'comp-1', name: 'Acme Corp' },
      { id: 'comp-2', name: 'Tech Inc' },
    ];

    mockKgApi.entity.getByType.mockResolvedValueOnce({
      success: true,
      data: mockCompanies,
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual(mockCompanies);
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockKgApi.entity.getByType).toHaveBeenCalledWith({
      type: 'Company',
    });
  });

  it('handles nested data structure when loading companies', async () => {
    const mockCompanies = [{ id: 'comp-1', name: 'Acme Corp' }];

    mockKgApi.entity.getByType.mockResolvedValueOnce({
      success: true,
      data: { data: mockCompanies },
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual(mockCompanies);
    });
  });

  it('handles company loading errors', async () => {
    mockKgApi.entity.getByType.mockRejectedValueOnce(new Error('API Error'));

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual([]);
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('updates companies through updateCompanies function', async () => {
    const mockCompanies = [
      { id: 'comp-1', name: 'Company comp-1' },
      { id: 'comp-2', name: 'Company comp-2' },
    ];
    const mockJobId = 'job-123';

    // Mock responses in order:
    // 1. Initial load from useEffect (companies)
    // 2. updateCompanies internal load (companies)
    mockKgApi.entity.getByType
      .mockResolvedValueOnce({ success: true, data: mockCompanies }) // Initial useEffect load
      .mockResolvedValueOnce({ success: true, data: mockCompanies }); // updateCompanies internal load

    // 3. Bulk enrichment job
    // 4. Job progress polling (immediate completion)
    mockKgApi.invoke
      .mockResolvedValueOnce({ success: true, data: mockJobId }) // Bulk enrichment job
      .mockResolvedValue({
        success: true,
        data: { status: 'completed', percentage: 100 },
      }); // Job progress

    // Mock the progress event listener to return immediately
    const mockCleanup = vi.fn();
    mockKgApi.on.mockImplementation((_channel: string, handler: Function) => {
      // Immediately trigger completion for faster test
      setTimeout(() => {
        handler({ jobId: mockJobId, status: 'completed', percentage: 100 });
      }, 10);
      return mockCleanup;
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.updateCompanies();
    });

    // Verify the bulk enrichment call
    expect(mockKgApi.invoke).toHaveBeenCalledWith(
      'company:enqueueBulkEnrichment',
      {
        companyIds: ['comp-1', 'comp-2'],
        options: {
          priority: 3,
          batchSize: 5,
          includeDeduplication: true,
          callbackChannel: 'company-intelligence-progress',
        },
      }
    );
  }, 10000); // Increase timeout to 10 seconds

  it('handles updateCompanies when no companies exist', async () => {
    mockKgApi.entity.getByType.mockResolvedValueOnce({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete first
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Ensure result.current is not null before accessing methods
    expect(result.current).toBeTruthy();

    await act(async () => {
      await result.current.updateCompanies();
    });

    expect(result.current.isAnalyzing).toBe(false);
    expect(result.current.analysisProgress).toBe(0);
  });

  it('triggers deduplication scan', async () => {
    const mockJobId = 'dedup-job-123';

    // Mock initial loading call (from useEffect)
    mockKgApi.entity.getByType.mockResolvedValueOnce({
      success: true,
      data: [],
    }); // Initial companies load

    // Mock invoke calls
    mockKgApi.invoke
      .mockResolvedValueOnce({ success: true, data: mockJobId }) // Deduplication job
      .mockResolvedValue({
        success: true,
        data: { status: 'completed', percentage: 100 },
      }); // Job progress

    // Mock progress handler with immediate callback
    const mockCleanup = vi.fn();
    mockKgApi.on.mockImplementation((_channel: string, handler: Function) => {
      // Immediately trigger completion for faster test
      setTimeout(() => {
        handler({ jobId: mockJobId, status: 'completed', percentage: 100 });
      }, 10);
      return mockCleanup;
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete
    await waitFor(() => {
      expect(result.current).toBeTruthy();
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.triggerDeduplicationScan();
    });

    expect(mockKgApi.invoke).toHaveBeenCalledWith(
      'company:enqueueDeduplicationScan',
      {
        options: {
          priority: 4,
          confidenceThreshold: 0.8,
          callbackChannel: 'company-intelligence-progress',
        },
      }
    );
  }, 10000); // Increase timeout

  it('extracts companies from contacts', async () => {
    const mockContacts = [{ id: 'contact-1' }, { id: 'contact-2' }];
    const mockJobId = 'extract-job-123';

    // Mock initial loading call (from useEffect)
    mockKgApi.entity.getByType
      .mockResolvedValueOnce({ success: true, data: [] }) // Initial companies load
      .mockResolvedValueOnce({ success: true, data: mockContacts }); // Contacts fetch

    // Mock invoke calls
    mockKgApi.invoke
      .mockResolvedValueOnce({ success: true, data: mockJobId }) // Company extraction job
      .mockResolvedValue({
        success: true,
        data: { status: 'completed', percentage: 100 },
      }); // Job progress

    const mockCleanup = vi.fn();
    mockKgApi.on.mockImplementation((_channel: string, handler: Function) => {
      // Immediately trigger completion for faster test
      setTimeout(() => {
        handler({ jobId: mockJobId, status: 'completed', percentage: 100 });
      }, 10);
      return mockCleanup;
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete
    await waitFor(() => {
      expect(result.current).toBeTruthy();
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.extractCompaniesFromContacts();
    });

    expect(mockKgApi.invoke).toHaveBeenCalledWith(
      'company:enqueueCompanyExtraction',
      {
        contactIds: ['contact-1', 'contact-2'],
        options: {
          priority: 2,
          batchSize: 10,
          callbackChannel: 'company-intelligence-progress',
        },
      }
    );
  }, 10000); // Increase timeout

  it('analyzes specific company', async () => {
    const mockCompany = { id: 'comp-1', name: 'Test Corp' };

    // Mock initial loading call (from useEffect)
    mockKgApi.entity.getByType.mockResolvedValue({
      success: true,
      data: [],
    }); // Initial and subsequent companies load

    // Mock invoke calls
    mockKgApi.invoke.mockResolvedValueOnce({
      success: true,
      data: { enhanced: true },
    }); // enhanceWithAI call

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete
    await waitFor(() => {
      expect(result.current).toBeTruthy();
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.analyzeSpecificCompany(mockCompany);
    });

    expect(mockKgApi.invoke).toHaveBeenCalledWith(
      'company:enhanceWithAI',
      'comp-1'
    );
  }, 10000); // Increase timeout

  it('handles API unavailable scenario', async () => {
    // Remove window.kg
    delete (window as any).kg;

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for hook to stabilize with null API
    await waitFor(() => {
      expect(result.current).toBeTruthy();
      expect(result.current.isLoading).toBe(false);
    });

    // The hook should handle missing API gracefully
    expect(result.current.companies).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  }, 10000); // Increase timeout
});
