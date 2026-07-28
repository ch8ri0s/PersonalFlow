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

describe('useGraphSeed — workRelationships mode', () => {
  it('full-loads Contacts AND Companies (Story 61.1 — no expand-on-click)', async () => {
    mockGetByType.mockImplementation(({ type }: { type: string }) => {
      if (type === 'Company') {
        return Promise.resolve({
          success: true,
          data: {
            entities: [
              { id: 'co1', name: 'NAGRA', properties: {} },
              { id: 'co2', name: 'Logitech', properties: {} },
            ],
          },
        });
      }
      return Promise.resolve({
        success: true,
        data: {
          entities: [{ id: 'c1', properties: { first_name: 'Alice' } }],
        },
      });
    });

    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'workRelationships' })
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Company',
      lightweight: true,
    });
    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Contact',
      lightweight: true,
    });
    // Tags belong to the other mode only.
    expect(mockGetByType).not.toHaveBeenCalledWith({
      type: 'Tag',
      lightweight: true,
    });

    expect(result.current.seedNodes).toHaveLength(3);
    expect(
      result.current.seedNodes.filter((n) => n.entityType === 'Company')
    ).toHaveLength(2);
    expect(result.current.seedNodes.every((n) => n.isSeed)).toBe(true);
  });
});

describe('useGraphSeed — tagLinked mode', () => {
  beforeEach(() => {
    mockGetByType.mockImplementation(({ type }: { type: string }) => {
      if (type === 'Contact') {
        return Promise.resolve({
          success: true,
          data: {
            entities: [
              {
                id: 'c1',
                properties: {
                  first_name: 'Alice',
                  last_name: 'A',
                  updated_at: '2026-01-02T00:00:00Z',
                },
              },
              {
                id: 'c2',
                properties: {
                  first_name: 'Bob',
                  last_name: 'B',
                  updated_at: '2026-01-05T00:00:00Z',
                },
              },
            ],
          },
        });
      }
      if (type === 'Tag') {
        return Promise.resolve({
          success: true,
          data: { entities: [{ id: 't1', name: 'VIP', properties: {} }] },
        });
      }
      return Promise.resolve({
        success: true,
        data: { entities: [{ id: 'co1', name: 'NAGRA', properties: {} }] },
      });
    });
  });

  it('fetches Contact and Tag only — Companies are not part of the tag topology', async () => {
    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'tagLinked' })
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Contact',
      lightweight: true,
    });
    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Tag',
      lightweight: true,
    });
    expect(mockGetByType).not.toHaveBeenCalledWith({
      type: 'Company',
      lightweight: true,
    });
    expect(
      result.current.seedNodes.some((n) => n.entityType === 'Company')
    ).toBe(false);
  });

  it('pre-positions nodes into two bands (Tag hubs above, Contacts below)', async () => {
    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'tagLinked' })
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const byType = (t: string) =>
      result.current.seedNodes.filter((n) => n.entityType === t);

    expect(byType('Tag')[0].y).toBeGreaterThan(0);
    expect(byType('Contact')[0].y).toBeLessThan(0);

    // Tags first, then Contacts in the array
    expect(result.current.seedNodes[0].entityType).toBe('Tag');
  });

  it('sorts contacts by updated_at DESC and labels them by display name', async () => {
    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'tagLinked' })
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const contacts = result.current.seedNodes.filter(
      (n) => n.entityType === 'Contact'
    );
    // c2 (Jan 5) sorts before c1 (Jan 2)
    expect(contacts[0].id).toBe('c2');
    expect(contacts[0].label).toContain('Bob');
  });
});

describe('useGraphSeed — enabled flag', () => {
  it('does not fetch when enabled is false', async () => {
    mockGetByType.mockResolvedValue({ success: true, data: [] });
    renderHook(() => useGraphSeed({ enabled: false }));
    // give the effect a tick
    await new Promise((r) => setTimeout(r, 0));
    expect(mockGetByType).not.toHaveBeenCalled();
  });
});

describe('useGraphSeed — surfaces backend failure', () => {
  it('throws and reports error when a result has success:false', async () => {
    mockGetByType.mockResolvedValue({
      success: false,
      error: 'backend exploded',
    });

    const { result } = renderHook(() => useGraphSeed());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).toBe('backend exploded');
    expect(result.current.seedNodes).toEqual([]);
  });
});
