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
    // Mock window.api
    Object.defineProperty(window, 'api', {
      value: mockApi,
      writable: true,
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
  });

  it('initializes with default state', () => {
    const { result } = renderHook(() => useCompanyIntelligence());

    expect(result.current.companies).toEqual([]);
    expect(result.current.analyses).toEqual([]);
    expect(result.current.duplicates).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isAnalyzing).toBe(false);
    expect(result.current.analysisProgress).toBe(0);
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
    const mockCompanyIds = ['comp-1', 'comp-2'];
    const mockJobId = 'job-123';

    // Mock the initial companies fetch
    mockApi.invoke
      .mockResolvedValueOnce({ success: true, data: mockCompanyIds.map(id => ({ id, name: `Company ${id}` })) })
      // Mock the bulk enrichment job
      .mockResolvedValueOnce({ success: true, data: mockJobId })
      // Mock job progress polling
      .mockResolvedValue({ success: true, data: { status: 'completed', percentage: 100 } });

    // Mock the progress event listener
    mockApi.on.mockReturnValue(() => {});

    const { result } = renderHook(() => useCompanyIntelligence());

    await act(async () => {
      await result.current.updateCompanies();
    });

    expect(mockApi.invoke).toHaveBeenCalledWith('company:enqueueBulkEnrichment', {
      companyIds: mockCompanyIds,
      options: {
        priority: 3,
        batchSize: 5,
        includeDeduplication: true,
        callbackChannel: 'company-intelligence-progress',
      },
    });
  });

  it('handles updateCompanies when no companies exist', async () => {
    mockApi.invoke.mockResolvedValueOnce({ success: true, data: [] });

    const { result } = renderHook(() => useCompanyIntelligence());

    await act(async () => {
      await result.current.updateCompanies();
    });

    expect(result.current.isAnalyzing).toBe(false);
    expect(result.current.analysisProgress).toBe(0);
  });

  it('triggers deduplication scan', async () => {
    const mockJobId = 'dedup-job-123';

    mockApi.invoke
      .mockResolvedValueOnce({ success: true, data: mockJobId })
      .mockResolvedValue({ success: true, data: { status: 'completed', percentage: 100 } });

    mockApi.on.mockReturnValue(() => {});

    const { result } = renderHook(() => useCompanyIntelligence());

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
  });

  it('extracts companies from contacts', async () => {
    const mockContacts = [{ id: 'contact-1' }, { id: 'contact-2' }];
    const mockJobId = 'extract-job-123';

    mockApi.invoke
      // Mock contacts fetch
      .mockResolvedValueOnce({ success: true, data: mockContacts })
      // Mock company extraction job
      .mockResolvedValueOnce({ success: true, data: mockJobId })
      // Mock job progress
      .mockResolvedValue({ success: true, data: { status: 'completed', percentage: 100 } });

    mockApi.on.mockReturnValue(() => {});

    const { result } = renderHook(() => useCompanyIntelligence());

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
  });

  it('analyzes specific company', async () => {
    const mockCompany = { id: 'comp-1', name: 'Test Corp' };

    mockApi['company:enhanceWithAI'] = vi.fn().mockResolvedValue({
      success: true,
      data: { enhanced: true },
    });

    // Mock loadCompanies to be called after enhancement
    mockApi.invoke.mockResolvedValue({ success: true, data: [] });

    const { result } = renderHook(() => useCompanyIntelligence());

    await act(async () => {
      await result.current.analyzeSpecificCompany(mockCompany);
    });

    expect(mockApi['company:enhanceWithAI']).toHaveBeenCalledWith('comp-1');
  });

  it('handles API unavailable scenario', async () => {
    // Remove window.api
    delete (window as any).api;

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual([]);
      expect(result.current.isLoading).toBe(false);
    });
  });
});