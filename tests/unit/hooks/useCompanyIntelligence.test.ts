import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useCompanyIntelligence } from '../../../src/renderer/src/hooks/useCompanyIntelligence';

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.api
const mockApi = {
  invoke: vi.fn(),
  on: vi.fn(),
};

describe('useCompanyIntelligence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mock functions
    mockApi.invoke.mockClear();
    mockApi.on.mockClear();

    // Mock window.api
    Object.defineProperty(window, 'api', {
      value: mockApi,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.clearAllMocks();
  });

  it('initializes with default state', async () => {
    // Mock the API calls to resolve immediately
    mockApi.invoke.mockResolvedValue({ success: true, data: [] });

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

    mockApi.invoke.mockResolvedValueOnce({
      success: true,
      data: mockCompanies,
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual(mockCompanies);
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockApi.invoke).toHaveBeenCalledWith('kg:query', {
      query: { entityType: 'company', operation: 'get' },
    });
  });

  it('handles nested data structure when loading companies', async () => {
    const mockCompanies = [
      { id: 'comp-1', name: 'Acme Corp' },
    ];

    mockApi.invoke.mockResolvedValueOnce({
      success: true,
      data: { data: mockCompanies },
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual(mockCompanies);
    });
  });

  it('handles company loading errors', async () => {
    mockApi.invoke.mockRejectedValueOnce(new Error('API Error'));

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual([]);
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('updates companies through updateCompanies function', async () => {
    const mockCompanies = [
      { id: 'comp-1', name: 'Company comp-1' },
      { id: 'comp-2', name: 'Company comp-2' }
    ];
    const mockJobId = 'job-123';

    // Mock responses in order:
    // 1. Initial load from useEffect (companies)
    // 2. updateCompanies internal load (companies)
    // 3. Bulk enrichment job
    // 4. Job progress polling (immediate completion)
    mockApi.invoke
      .mockResolvedValueOnce({ success: true, data: mockCompanies }) // Initial useEffect load
      .mockResolvedValueOnce({ success: true, data: mockCompanies }) // updateCompanies internal load
      .mockResolvedValueOnce({ success: true, data: mockJobId })     // Bulk enrichment job
      .mockResolvedValue({ success: true, data: { status: 'completed', percentage: 100 } }); // Job progress

    // Mock the progress event listener to return immediately
    const mockCleanup = vi.fn();
    mockApi.on.mockImplementation((channel, handler) => {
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

    // Verify the bulk enrichment call (should be the 3rd call)
    expect(mockApi.invoke).toHaveBeenNthCalledWith(3, 'company:enqueueBulkEnrichment', {
      companyIds: ['comp-1', 'comp-2'],
      options: {
        priority: 3,
        batchSize: 5,
        includeDeduplication: true,
        callbackChannel: 'company-intelligence-progress',
      },
    });
  }, 10000); // Increase timeout to 10 seconds

  it('handles updateCompanies when no companies exist', async () => {
    mockApi.invoke.mockResolvedValueOnce({ success: true, data: [] });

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

    // Mock initial loading call (from useEffect) and subsequent calls
    mockApi.invoke
      .mockResolvedValueOnce({ success: true, data: [] }) // Initial companies load
      .mockResolvedValueOnce({ success: true, data: mockJobId }) // Deduplication job
      .mockResolvedValue({ success: true, data: { status: 'completed', percentage: 100 } }); // Job progress

    // Mock progress handler with immediate callback
    const mockCleanup = vi.fn();
    mockApi.on.mockImplementation((channel, handler) => {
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

    expect(mockApi.invoke).toHaveBeenCalledWith('company:enqueueDeduplicationScan', {
      options: {
        priority: 4,
        confidenceThreshold: 0.8,
        callbackChannel: 'company-intelligence-progress',
      },
    });
  }, 10000); // Increase timeout

  it('extracts companies from contacts', async () => {
    const mockContacts = [{ id: 'contact-1' }, { id: 'contact-2' }];
    const mockJobId = 'extract-job-123';

    // Mock initial loading call (from useEffect)
    mockApi.invoke
      .mockResolvedValueOnce({ success: true, data: [] }) // Initial companies load
      // Mock contacts fetch
      .mockResolvedValueOnce({ success: true, data: mockContacts })
      // Mock company extraction job
      .mockResolvedValueOnce({ success: true, data: mockJobId })
      // Mock job progress
      .mockResolvedValue({ success: true, data: { status: 'completed', percentage: 100 } });

    const mockCleanup = vi.fn();
    mockApi.on.mockImplementation((channel, handler) => {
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

    expect(mockApi.invoke).toHaveBeenCalledWith('company:enqueueCompanyExtraction', {
      contactIds: ['contact-1', 'contact-2'],
      options: {
        priority: 2,
        batchSize: 10,
        callbackChannel: 'company-intelligence-progress',
      },
    });
  }, 10000); // Increase timeout

  it('analyzes specific company', async () => {
    const mockCompany = { id: 'comp-1', name: 'Test Corp' };

    // Mock initial loading call (from useEffect) and subsequent calls
    mockApi.invoke
      .mockResolvedValueOnce({ success: true, data: [] }) // Initial companies load
      .mockResolvedValueOnce({ success: true, data: { enhanced: true } }) // enhanceWithAI call
      .mockResolvedValue({ success: true, data: [] }); // loadCompanies after enhancement

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete
    await waitFor(() => {
      expect(result.current).toBeTruthy();
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.analyzeSpecificCompany(mockCompany);
    });

    expect(mockApi.invoke).toHaveBeenCalledWith('company:enhanceWithAI', 'comp-1');
  }, 10000); // Increase timeout

  it('handles API unavailable scenario', async () => {
    // Remove window.api
    delete (window as any).api;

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