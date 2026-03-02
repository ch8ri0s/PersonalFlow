// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCompanyInlineEdit } from '../useCompanyInlineEdit';
import type { Company } from '../../../types/domain/company';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};

vi.mock('../../app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.kg.entity.update
const mockEntityUpdate = vi.fn();
const originalWindow = global.window;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(global, 'window', {
    value: {
      ...originalWindow,
      kg: {
        entity: {
          update: mockEntityUpdate,
        },
      },
    },
    writable: true,
  });
  mockEntityUpdate.mockResolvedValue({ success: true, data: {} });
});

afterEach(() => {
  Object.defineProperty(global, 'window', {
    value: originalWindow,
    writable: true,
  });
});

describe('useCompanyInlineEdit', () => {
  const createMockCompany = (overrides?: Partial<Company>): Company =>
    ({
      id: 'company-123',
      name: 'Acme Corp',
      industry: 'Technology',
      website: 'https://acme.com',
      ...overrides,
    }) as Company;

  it('should update a company field', async () => {
    const company = createMockCompany();
    const setCompany = vi.fn();

    const { result } = renderHook(() =>
      useCompanyInlineEdit({ company, setCompany })
    );

    await act(async () => {
      await result.current.updateField('industry', 'Finance');
    });

    expect(mockEntityUpdate).toHaveBeenCalledWith({
      id: 'company-123',
      updates: { industry: 'Finance' },
    });
    expect(mockToast.success).toHaveBeenCalled();
  });

  it('should validate required name field', async () => {
    const company = createMockCompany();
    const setCompany = vi.fn();

    const { result } = renderHook(() =>
      useCompanyInlineEdit({ company, setCompany })
    );

    await expect(
      act(async () => {
        await result.current.updateField('name', '');
      })
    ).rejects.toThrow('name is required');

    expect(mockEntityUpdate).not.toHaveBeenCalled();
  });

  it('should validate website URL', async () => {
    const company = createMockCompany();
    const setCompany = vi.fn();

    const { result } = renderHook(() =>
      useCompanyInlineEdit({ company, setCompany })
    );

    await expect(
      act(async () => {
        await result.current.updateField('website', 'not a url !!!');
      })
    ).rejects.toThrow('Invalid URL format');

    expect(mockEntityUpdate).not.toHaveBeenCalled();
  });

  it('should accept valid website URL', async () => {
    const company = createMockCompany();
    const setCompany = vi.fn();

    const { result } = renderHook(() =>
      useCompanyInlineEdit({ company, setCompany })
    );

    await act(async () => {
      await result.current.updateField('website', 'https://newsite.com');
    });

    expect(mockEntityUpdate).toHaveBeenCalledWith({
      id: 'company-123',
      updates: { website: 'https://newsite.com' },
    });
  });

  it('should accept URL without protocol', async () => {
    const company = createMockCompany({ website: 'old.com' });
    const setCompany = vi.fn();

    const { result } = renderHook(() =>
      useCompanyInlineEdit({ company, setCompany })
    );

    await act(async () => {
      await result.current.updateField('website', 'newsite.com');
    });

    expect(mockEntityUpdate).toHaveBeenCalled();
  });

  it('should throw if no company loaded', async () => {
    const setCompany = vi.fn();

    const { result } = renderHook(() =>
      useCompanyInlineEdit({ company: null, setCompany })
    );

    await expect(
      act(async () => {
        await result.current.updateField('name', 'New Name');
      })
    ).rejects.toThrow('No company loaded');
  });
});
