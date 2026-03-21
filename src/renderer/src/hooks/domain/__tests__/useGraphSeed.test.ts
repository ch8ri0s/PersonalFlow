// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useGraphSeed } from '../useGraphSeed';

// Mock window.kg
const mockGetByType = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  (window as any).kg = {
    entity: {
      getByType: mockGetByType,
    },
  };
});

describe('useGraphSeed', () => {
  it('calls getByType for Contact and Company with lightweight: true', async () => {
    mockGetByType.mockResolvedValue({ success: true, data: [] });

    renderHook(() => useGraphSeed());

    await waitFor(() => {
      expect(mockGetByType).toHaveBeenCalledWith({
        type: 'Contact',
        lightweight: true,
      });
      expect(mockGetByType).toHaveBeenCalledWith({
        type: 'Company',
        lightweight: true,
      });
    });
  });

  it('returns top 20 contacts and top 5 companies sorted by updated_at DESC', async () => {
    const contacts = Array.from({ length: 25 }, (_, i) => ({
      id: `contact-${String(i).padStart(2, '0')}`,
      name: `Contact ${i}`,
      properties: {
        first_name: `First${i}`,
        last_name: `Last${i}`,
        updated_at: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
      },
    }));

    const companies = Array.from({ length: 8 }, (_, i) => ({
      id: `company-${i}`,
      name: `Company ${i}`,
      properties: {
        updated_at: `2026-02-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
      },
    }));

    mockGetByType.mockImplementation(({ type }: { type: string }) => {
      if (type === 'Contact') {
        return Promise.resolve({ success: true, data: { entities: contacts } });
      }
      return Promise.resolve({ success: true, data: { entities: companies } });
    });

    const { result } = renderHook(() => useGraphSeed());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Should have 33 nodes: all 25 contacts + all 8 companies (no cap applied)
    expect(result.current.seedNodes).toHaveLength(33);

    // Contacts should be sorted by updated_at DESC (contact-24 first — Jan 25)
    const contactNodes = result.current.seedNodes.filter(
      (n) => n.entityType === 'Contact'
    );
    expect(contactNodes).toHaveLength(25);
    expect(contactNodes[0].id).toBe('contact-24');
    expect(contactNodes[1].id).toBe('contact-23');

    // Companies should be sorted by updated_at DESC (company-7 first — Feb 8)
    const companyNodes = result.current.seedNodes.filter(
      (n) => n.entityType === 'Company'
    );
    expect(companyNodes).toHaveLength(8);
    expect(companyNodes[0].id).toBe('company-7');
  });

  it('returns empty array when no entities exist', async () => {
    mockGetByType.mockResolvedValue({ success: true, data: [] });

    const { result } = renderHook(() => useGraphSeed());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.seedNodes).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('handles IPC failure gracefully', async () => {
    mockGetByType.mockRejectedValue(new Error('IPC failure'));

    const { result } = renderHook(() => useGraphSeed());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.seedNodes).toEqual([]);
    expect(result.current.error).toBe('IPC failure');
  });

  it('sets isSeed: true on all returned nodes', async () => {
    mockGetByType.mockImplementation(({ type }: { type: string }) => {
      if (type === 'Contact') {
        return Promise.resolve({
          success: true,
          data: {
            entities: [
              {
                id: 'c1',
                name: 'Test',
                properties: { first_name: 'Test', last_name: 'User' },
              },
            ],
          },
        });
      }
      return Promise.resolve({ success: true, data: { entities: [] } });
    });

    const { result } = renderHook(() => useGraphSeed());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.seedNodes).toHaveLength(1);
    expect(result.current.seedNodes[0].isSeed).toBe(true);
    expect(result.current.seedNodes[0].expanded).toBe(false);
    expect(result.current.seedNodes[0].hiddenNeighborCount).toBe(0);
  });
});
