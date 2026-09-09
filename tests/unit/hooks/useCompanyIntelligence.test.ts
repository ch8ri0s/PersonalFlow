import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useCompanyIntelligence } from '../../../src/renderer/src/hooks/domain/useCompanyIntelligence';

// Mock IPC clients (production code imports entityDirectClient, duplicateDirectClient, companyClient)
const { mockEntityDirectClient, mockDuplicateApi, mockCompanyClient } =
  vi.hoisted(() => ({
    mockEntityDirectClient: {
      getByType: vi.fn(),
    },
    mockDuplicateApi: {
      findAll: vi.fn(),
      cancelScan: vi.fn(),
      getGroups: vi.fn(),
      markReviewed: vi.fn(),
      dismiss: vi.fn(),
    },
    mockCompanyClient: {
      getJobProgress: vi.fn(),
      enqueueBulkEnrichment: vi.fn(),
      enqueueDeduplicationScan: vi.fn(),
      enqueueCompanyExtraction: vi.fn(),
      enhanceWithAI: vi.fn(),
    },
  }));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: mockEntityDirectClient,
  duplicateDirectClient: mockDuplicateApi,
  companyClient: mockCompanyClient,
}));

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('useCompanyIntelligence', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default: getGroups returns empty for company duplicates
    mockDuplicateApi.getGroups.mockResolvedValue({
      success: true,
      data: { groups: [], total_count: 0, has_more: false },
    });

    // Provide window.kg for the on() listener in monitorJobProgress
    (window as any).kg = {
      on: vi.fn(),
    };
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.clearAllMocks();
    delete (window as any).kg;
  });

  it('initializes with default state', async () => {
    // Mock the API calls to resolve immediately
    mockEntityDirectClient.getByType.mockResolvedValue({
      success: true,
      data: [],
    });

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

    mockEntityDirectClient.getByType.mockResolvedValueOnce({
      success: true,
      data: mockCompanies,
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual(mockCompanies);
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockEntityDirectClient.getByType).toHaveBeenCalledWith({
      type: 'Company',
    });
  });

  it('handles nested data structure when loading companies', async () => {
    const mockCompanies = [{ id: 'comp-1', name: 'Acme Corp' }];

    mockEntityDirectClient.getByType.mockResolvedValueOnce({
      success: true,
      data: { data: mockCompanies },
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    await waitFor(() => {
      expect(result.current.companies).toEqual(mockCompanies);
    });
  });

  it('handles company loading errors', async () => {
    mockEntityDirectClient.getByType.mockRejectedValueOnce(
      new Error('API Error')
    );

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
    mockEntityDirectClient.getByType
      .mockResolvedValueOnce({ success: true, data: mockCompanies }) // Initial useEffect load
      .mockResolvedValueOnce({ success: true, data: mockCompanies }); // updateCompanies internal load

    // 3. Bulk enrichment job
    mockCompanyClient.enqueueBulkEnrichment.mockResolvedValue({
      success: true,
      data: mockJobId,
    });

    // 4. Job progress polling (immediate completion)
    mockCompanyClient.getJobProgress.mockResolvedValue({
      success: true,
      data: { status: 'completed', percentage: 100 },
    });

    // Mock the progress event listener to return immediately
    const mockCleanup = vi.fn();
    (window as any).kg.on = vi
      .fn()
      .mockImplementation((_channel: string, handler: Function) => {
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
    expect(mockCompanyClient.enqueueBulkEnrichment).toHaveBeenCalledWith({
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
    // Initial useEffect load + updateCompanies internal load both return empty
    mockEntityDirectClient.getByType.mockResolvedValue({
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
    mockEntityDirectClient.getByType.mockResolvedValueOnce({
      success: true,
      data: [],
    }); // Initial companies load

    // Mock companyClient calls
    mockCompanyClient.enqueueDeduplicationScan.mockResolvedValue({
      success: true,
      data: mockJobId,
    });
    mockCompanyClient.getJobProgress.mockResolvedValue({
      success: true,
      data: { status: 'completed', percentage: 100 },
    });

    // Mock progress handler with immediate callback
    const mockCleanup = vi.fn();
    (window as any).kg.on = vi
      .fn()
      .mockImplementation((_channel: string, handler: Function) => {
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

    expect(mockCompanyClient.enqueueDeduplicationScan).toHaveBeenCalledWith({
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
    mockEntityDirectClient.getByType
      .mockResolvedValueOnce({ success: true, data: [] }) // Initial companies load
      .mockResolvedValueOnce({ success: true, data: mockContacts }); // Contacts fetch

    // Mock companyClient calls
    mockCompanyClient.enqueueCompanyExtraction.mockResolvedValue({
      success: true,
      data: mockJobId,
    });
    mockCompanyClient.getJobProgress.mockResolvedValue({
      success: true,
      data: { status: 'completed', percentage: 100 },
    });

    const mockCleanup = vi.fn();
    (window as any).kg.on = vi
      .fn()
      .mockImplementation((_channel: string, handler: Function) => {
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

    expect(mockCompanyClient.enqueueCompanyExtraction).toHaveBeenCalledWith({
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

    // Mock initial loading call (from useEffect)
    mockEntityDirectClient.getByType.mockResolvedValue({
      success: true,
      data: [],
    }); // Initial and subsequent companies load

    // Mock enhanceWithAI call
    mockCompanyClient.enhanceWithAI.mockResolvedValueOnce({
      success: true,
      data: { enhanced: true },
    });

    const { result } = renderHook(() => useCompanyIntelligence());

    // Wait for initial loading to complete
    await waitFor(() => {
      expect(result.current).toBeTruthy();
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.analyzeSpecificCompany(mockCompany);
    });

    expect(mockCompanyClient.enhanceWithAI).toHaveBeenCalledWith('comp-1');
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

  // ==========================================================================
  // Company Duplicate Detection Tests
  // ==========================================================================

  describe('loadDuplicates', () => {
    it('loads company duplicate groups on mount', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Company',
          confidence_score: 0.92,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 1,
          created_at: '2026-02-19T00:00:00Z',
          updated_at: '2026-02-19T00:00:00Z',
          members: [],
        },
      ];

      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, total_count: 1, has_more: false },
      });

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.duplicates).toEqual(mockGroups);
      });

      expect(mockDuplicateApi.getGroups).toHaveBeenCalledWith({
        filters: { entity_type: 'Company', status: 'pending' },
        pagination: { limit: 50, offset: 0 },
        include_members: true,
      });
    });

    it('handles loadDuplicates error gracefully', async () => {
      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.getGroups.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.duplicates).toEqual([]);
        expect(result.current.duplicateError).toBe('Network error');
      });
    });
  });

  describe('scanForCompanyDuplicates', () => {
    it('runs full detection pipeline and refreshes groups', async () => {
      const mockGroups = [
        {
          id: 'group-new',
          entity_type: 'Company',
          confidence_score: 0.88,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 1,
          created_at: '2026-02-19T00:00:00Z',
          updated_at: '2026-02-19T00:00:00Z',
          members: [],
        },
      ];

      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });

      // Initial load returns empty
      mockDuplicateApi.getGroups.mockResolvedValueOnce({
        success: true,
        data: { groups: [], total_count: 0, has_more: false },
      });

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.isDuplicateLoading).toBe(false);
      });

      // Setup scan responses
      mockDuplicateApi.findAll.mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: mockGroups,
          total_groups: 1,
          total_entities_affected: 2,
          detection_time_ms: 150,
        },
      });
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, total_count: 1, has_more: false },
      });

      await act(async () => {
        await result.current.scanForCompanyDuplicates();
      });

      expect(mockDuplicateApi.findAll).toHaveBeenCalledWith({
        entityType: 'Company',
      });
      expect(result.current.duplicates).toEqual(mockGroups);
    });

    it('handles scan error', async () => {
      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.findAll.mockRejectedValue(new Error('Scan failed'));

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.isDuplicateLoading).toBe(false);
      });

      await act(async () => {
        await result.current.scanForCompanyDuplicates();
      });

      expect(result.current.duplicateError).toBe('Scan failed');
    });

    it('treats a cancelled scan as a non-error outcome (PERF-02)', async () => {
      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.findAll.mockResolvedValue({
        success: false,
        code: 'CANCELLED',
        error: 'Deduplication cancelled',
      });

      const { result } = renderHook(() => useCompanyIntelligence());
      await waitFor(() => {
        expect(result.current.isDuplicateLoading).toBe(false);
      });

      await act(async () => {
        await result.current.scanForCompanyDuplicates();
      });

      expect(result.current.duplicateError).toBeNull();
      expect(result.current.isDuplicateLoading).toBe(false);
    });

    it('surfaces a non-cancel scan failure from the response', async () => {
      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.findAll.mockResolvedValue({
        success: false,
        error: 'Pipeline execution failed',
      });

      const { result } = renderHook(() => useCompanyIntelligence());
      await waitFor(() => {
        expect(result.current.isDuplicateLoading).toBe(false);
      });

      await act(async () => {
        await result.current.scanForCompanyDuplicates();
      });

      expect(result.current.duplicateError).toBe('Pipeline execution failed');
    });
  });

  describe('cancelDuplicateScan (PERF-02)', () => {
    it('asks the main process to abort the in-flight scan', async () => {
      mockDuplicateApi.cancelScan.mockResolvedValue({
        success: true,
        data: { cancelled: true },
      });
      const { result } = renderHook(() => useCompanyIntelligence());

      await act(async () => {
        await result.current.cancelDuplicateScan();
      });

      expect(mockDuplicateApi.cancelScan).toHaveBeenCalledTimes(1);
    });

    it('swallows cancel transport errors', async () => {
      mockDuplicateApi.cancelScan.mockRejectedValue(
        new Error('channel closed')
      );
      const { result } = renderHook(() => useCompanyIntelligence());

      await act(async () => {
        await expect(
          result.current.cancelDuplicateScan()
        ).resolves.toBeUndefined();
      });

      expect(result.current.duplicateError).toBeNull();
    });
  });

  describe('markDuplicateReviewed', () => {
    it('marks group as merged and removes from state', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Company',
          confidence_score: 0.9,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 1,
          created_at: '2026-02-19T00:00:00Z',
          updated_at: '2026-02-19T00:00:00Z',
          members: [],
        },
        {
          id: 'group-2',
          entity_type: 'Company',
          confidence_score: 0.85,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 2,
          created_at: '2026-02-19T00:00:00Z',
          updated_at: '2026-02-19T00:00:00Z',
          members: [],
        },
      ];

      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, total_count: 2, has_more: false },
      });

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.duplicates).toHaveLength(2);
      });

      mockDuplicateApi.markReviewed.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.markDuplicateReviewed('group-1', 'merge');
      });

      expect(mockDuplicateApi.markReviewed).toHaveBeenCalledWith(
        'group-1',
        'merge'
      );
      expect(result.current.duplicates).toHaveLength(1);
      expect(result.current.duplicates[0].id).toBe('group-2');
    });

    it('maps skip decision to keep-separate action', async () => {
      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.markReviewed.mockResolvedValue({ success: true });

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.isDuplicateLoading).toBe(false);
      });

      await act(async () => {
        await result.current.markDuplicateReviewed('group-1', 'skip');
      });

      expect(mockDuplicateApi.markReviewed).toHaveBeenCalledWith(
        'group-1',
        'keep-separate'
      );
    });
  });

  describe('dismissDuplicate', () => {
    it('dismisses group and removes from state', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Company',
          confidence_score: 0.9,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 1,
          created_at: '2026-02-19T00:00:00Z',
          updated_at: '2026-02-19T00:00:00Z',
          members: [],
        },
      ];

      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, total_count: 1, has_more: false },
      });

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.duplicates).toHaveLength(1);
      });

      mockDuplicateApi.dismiss.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.dismissDuplicate('group-1');
      });

      expect(mockDuplicateApi.dismiss).toHaveBeenCalledWith('group-1');
      expect(result.current.duplicates).toHaveLength(0);
    });

    it('handles dismiss error', async () => {
      mockEntityDirectClient.getByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockDuplicateApi.dismiss.mockResolvedValue({
        success: false,
        error: 'Group not found',
      });

      const { result } = renderHook(() => useCompanyIntelligence());

      await waitFor(() => {
        expect(result.current.isDuplicateLoading).toBe(false);
      });

      await act(async () => {
        await result.current.dismissDuplicate('nonexistent');
      });

      expect(result.current.duplicateError).toBe('Group not found');
    });
  });
});
