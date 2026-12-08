// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * useCompaniesLogic — deleteCompany / clearCache (row + bulk delete).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCompaniesLogic } from '../useCompaniesLogic';

const { mockUseCompanies, mockDelete, mockClearCache, mockRefetch } =
  vi.hoisted(() => ({
    mockUseCompanies: vi.fn(),
    mockDelete: vi.fn(),
    mockClearCache: vi.fn(),
    mockRefetch: vi.fn(),
  }));

vi.mock('../../../stores/uiStore', () => ({
  useUIStore: (selector: any) =>
    selector({
      paginationState: {
        companies: { pageIndex: 0, pageSize: 20, sort: null },
      },
      setPaginationFor: vi.fn(),
    }),
}));
vi.mock('../../../utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('../../../services/AnalyticsService', () => ({
  analyticsService: { trackEvent: vi.fn() },
}));
vi.mock('../../../hooks', () => ({ useCompanies: mockUseCompanies }));
vi.mock('../../../ipc/clients', () => ({
  companyClient: {},
  entityDirectClient: { delete: mockDelete },
}));

describe('useCompaniesLogic — delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRefetch.mockResolvedValue(undefined);
    mockUseCompanies.mockReturnValue({
      data: [],
      loading: false,
      error: null,
      refetch: mockRefetch,
      clearCache: mockClearCache,
      meta: { total: 0 },
    });
  });

  it('deleteCompany calls the entity delete IPC with the id', async () => {
    mockDelete.mockResolvedValue({ success: true });
    const { result } = renderHook(() => useCompaniesLogic());

    await act(() => result.current.deleteCompany('company-1'));

    expect(mockDelete).toHaveBeenCalledWith({ id: 'company-1' });
  });

  it('deleteCompany throws the backend error when the result is not successful', async () => {
    mockDelete.mockResolvedValue({ success: false, error: 'locked' });
    const { result } = renderHook(() => useCompaniesLogic());

    await expect(result.current.deleteCompany('company-1')).rejects.toThrow(
      'locked'
    );
  });

  it('deleteCompany throws a default message when the backend gives none', async () => {
    mockDelete.mockResolvedValue({ success: false });
    const { result } = renderHook(() => useCompaniesLogic());

    await expect(result.current.deleteCompany('company-1')).rejects.toThrow(
      'Failed to delete company'
    );
  });

  it('exposes clearCache from useCompanies for the post-delete refresh', () => {
    const { result } = renderHook(() => useCompaniesLogic());

    result.current.clearCache();

    expect(mockClearCache).toHaveBeenCalledTimes(1);
  });
});
