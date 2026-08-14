/**
 * VirtualizedDataTable Pagination Persistence Test Suite
 *
 * Tests pagination integration with global settings:
 * 1. Pagination selector updates global settings via IPC
 * 2. Changes from Settings page reflect in table
 * 3. Settings persist across component unmount/remount
 * 4. localStorage syncs with backend settings
 *
 * Covers the mount/load, prioritization, remount-persistence and
 * bi-directional-sync paths that are observable via the rendered page-size
 * selector. Interactions that require driving a Radix Select dropdown are not
 * simulatable in happy-dom and are exercised by e2e instead.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { VirtualizedDataTable } from '../../../../src/renderer/src/ui/VirtualizedDataTable';

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: 'en',
      changeLanguage: vi.fn(),
    },
  }),
}));

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Setup ResizeObserver mock for @tanstack/react-virtual
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
} as any;

describe('VirtualizedDataTable - Pagination Persistence', () => {
  // Test data
  const columns = [
    {
      accessorKey: 'id',
      header: 'ID',
    },
    {
      accessorKey: 'name',
      header: 'Name',
    },
    {
      accessorKey: 'email',
      header: 'Email',
    },
  ];

  const generateData = (count: number) => {
    return Array.from({ length: count }, (_, i) => ({
      id: `${i + 1}`,
      name: `Contact ${i + 1}`,
      email: `contact${i + 1}@example.com`,
    }));
  };

  // Storage key for this table instance
  const storageKey = 'test-contacts';
  const localStorageKey = `personaflow-table-settings-${storageKey}`;

  // Helper to render with consistent props — maps old test API to current VirtualizedDataTable API
  const renderTable = (data: ReturnType<typeof generateData>, pageSize = 20) =>
    render(
      <VirtualizedDataTable
        data={data}
        columns={columns}
        persistentSettings={{ key: storageKey }}
        pageSize={pageSize}
        pagination={true}
      />
    );

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();

    // Clear localStorage
    localStorage.clear();

    // Setup default window.kg.invoke mock
    // This mock will be customized per test to verify actual IPC calls
    if (typeof window !== 'undefined' && window.kg) {
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: {
          contactsPerPage: 20, // Default backend value
        },
      });
    }
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('Requirement 2: Load from global settings on mount', () => {
    it('should load page size from backend settings on initial mount', async () => {
      const data = generateData(100);

      // Backend has contactsPerPage set to 50
      const invokeSpy = vi.fn().mockImplementation((channel) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({
            success: true,
            data: {
              contactsPerPage: 50,
            },
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      if (window.kg) {
        window.kg.invoke = invokeSpy;
      }

      renderTable(data, 20);

      // Verify settings were loaded from backend
      await waitFor(() => {
        expect(invokeSpy).toHaveBeenCalledWith('kg:settings:getAll', {});
      });

      // With 100 rows and page size 50 → 2 pages → TopPaginationBar shown (select element)
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('50');
      });
    });

    it('should prioritize backend settings over defaultPageSize prop', async () => {
      const data = generateData(100);

      const invokeSpy = vi.fn().mockImplementation((channel) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({
            success: true,
            data: {
              contactsPerPage: 100, // Backend says 100
            },
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      if (window.kg) {
        window.kg.invoke = invokeSpy;
      }

      // Component prop says 20, but backend should win
      renderTable(data, 20);

      // With 100 rows and page size 100 → TopPaginationBar select shows value 100
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('100');
      });
    });
  });

  describe('Requirement 3: Settings persist across remounts', () => {
    it('should remember page size after unmount and remount', async () => {
      const data = generateData(100);

      const invokeSpy = vi.fn().mockImplementation((channel, _params) => {
        if (channel === 'kg:settings:getAll') {
          // Simulate backend returning the saved value
          return Promise.resolve({
            success: true,
            data: {
              contactsPerPage: 50, // Value saved from previous session
            },
          });
        }
        if (channel === 'kg:settings:update') {
          // Accept updates
          return Promise.resolve({ success: true, data: {} });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      if (window.kg) {
        window.kg.invoke = invokeSpy;
      }

      // First render
      const { unmount } = renderTable(data, 20);

      // Should load 50 from backend → 2 pages → TopPaginationBar with select value=50
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('50');
      });

      // Unmount component
      unmount();

      // Re-render the same component
      renderTable(data, 20);

      // Should still show 50 (loaded from backend again)
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('50');
      });
    });
  });

  describe('Requirement 4: Bi-directional sync with Settings page', () => {
    it('should reflect external setting changes when component re-renders', async () => {
      const data = generateData(100);

      let currentPageSize = 20;

      const invokeSpy = vi.fn().mockImplementation((channel) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({
            success: true,
            data: {
              contactsPerPage: currentPageSize,
            },
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      if (window.kg) {
        window.kg.invoke = invokeSpy;
      }

      const { rerender } = renderTable(data, 20);

      // Initially shows 20 — 100 rows / 20 = 5 pages → TopPaginationBar select
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('20');
      });

      // Simulate Settings page changing the value to 50
      currentPageSize = 50;

      // Force re-render (simulates React state update from settings change)
      rerender(
        <VirtualizedDataTable
          data={data}
          columns={columns}
          persistentSettings={{ key: storageKey }}
          pageSize={20}
          pagination={true}
          key="updated" // Force complete remount
        />
      );

      // Should now show 50 (loaded from updated backend) — 100/50=2 pages → select
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('50');
      });
    });

    it('should use contactsPerPage setting from backend (not a table-specific setting)', async () => {
      const data = generateData(100);

      // Backend uses 'contactsPerPage' (global setting for all contact tables)
      const invokeSpy = vi.fn().mockImplementation((channel) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({
            success: true,
            data: {
              contactsPerPage: 50, // Global setting
              companiesPerPage: 30, // Different entity type
            },
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      if (window.kg) {
        window.kg.invoke = invokeSpy;
      }

      renderTable(data, 20);

      // Should use contactsPerPage (50), not companiesPerPage — 100/50=2 pages → select
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('50');
      });

      // Verify it loaded the correct setting
      expect(invokeSpy).toHaveBeenCalledWith('kg:settings:getAll', {});
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should load backend settings on mount and reflect them in the page size selector', async () => {
      const data = generateData(100);

      const invokeSpy = vi.fn().mockImplementation((channel) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({
            success: true,
            data: {
              contactsPerPage: 50,
            },
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      if (window.kg) {
        window.kg.invoke = invokeSpy;
      }

      renderTable(data, 20);

      // Wait for the select to show 50 (loaded from backend)
      await waitFor(() => {
        const select = screen.getByRole('combobox', {
          name: /pagination.rowsPerPage/i,
        });
        expect(select).toHaveTextContent('50');
      });

      // Should have called get-all to read settings
      expect(invokeSpy).toHaveBeenCalledWith('kg:settings:getAll', {});
    });
  });
});
