// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCompaniesLogic } from '../../../../src/renderer/src/pages/companies/useCompaniesLogic';

// Mock dependencies
vi.mock('../../../../src/renderer/src/hooks/domain/useUnifiedData', () => ({
  useCompanies: vi.fn(),
  useUnifiedData: vi.fn(),
  useUnifiedMutation: vi.fn(),
  useContacts: vi.fn(() => ({
    data: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  })),
  useContact: vi.fn(),
  useCompany: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useAnalytics', () => ({
  useAnalytics: vi.fn(() => ({
    trackEvent: vi.fn(),
    trackFeatureUsage: vi.fn(),
  })),
}));

vi.mock('../../../../src/renderer/src/hooks/app/usePostHogAnalytics', () => ({
  usePostHogAnalytics: vi.fn(() => ({
    trackEvent: vi.fn(),
    trackPageView: vi.fn(),
  })),
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock window.kg
global.window = {
  kg: {
    invoke: vi.fn(),
  },
  electron: {
    invoke: vi.fn(),
    platform: 'darwin',
  },
} as any;

import { useCompanies } from '../../../../src/renderer/src/hooks/domain/useUnifiedData';

const mockCompanies = [
  { id: '1', name: 'Acme Corp', industry: 'Tech' },
  { id: '2', name: 'Global Inc', industry: 'Finance' },
];

describe('useCompaniesLogic', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    (useCompanies as any).mockReturnValue({
      data: mockCompanies,
      loading: false,
      error: null,
      refetch: vi.fn(),
      meta: { total: 977, limit: 20, offset: 0 },
    });
  });

  it('should initialize with default pagination state', () => {
    const { result } = renderHook(() => useCompaniesLogic());

    expect(result.current.pagination).toEqual({ pageIndex: 0, pageSize: 20 });
    expect(result.current.totalCompanies).toBe(977);
  });

  it('should pass pagination params to useCompanies', () => {
    renderHook(() => useCompaniesLogic());

    expect(useCompanies).toHaveBeenCalledWith(undefined, undefined, {
      limit: 20,
      offset: 0,
    });
  });

  it('should update pagination when setPagination is called', () => {
    const { result } = renderHook(() => useCompaniesLogic());

    act(() => {
      result.current.setPagination({ pageIndex: 2, pageSize: 20 });
    });

    expect(result.current.pagination).toEqual({ pageIndex: 2, pageSize: 20 });
    // useCompanies should be re-called with new offset
    expect(useCompanies).toHaveBeenCalledWith(undefined, undefined, {
      limit: 20,
      offset: 40,
    });
  });

  it('should fall back to companies.length when meta.total is unavailable', () => {
    (useCompanies as any).mockReturnValue({
      data: mockCompanies,
      loading: false,
      error: null,
      refetch: vi.fn(),
      meta: undefined,
    });

    const { result } = renderHook(() => useCompaniesLogic());

    expect(result.current.totalCompanies).toBe(2); // mockCompanies.length
  });

  it('should expose companies data from useCompanies', () => {
    const { result } = renderHook(() => useCompaniesLogic());

    expect(result.current.companies).toEqual(mockCompanies);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });
});
