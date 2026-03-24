/**
 * @vitest-environment happy-dom
 *
 * useColumnMapping Hook Unit Tests
 *
 * Tests the column mapping hook:
 * - Auto-detection via IPC
 * - Manual mapping changes
 * - Error fallback behavior
 *
 * Story: 10.1 - Import Contacts from CSV
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useColumnMapping } from '../../../src/renderer/src/components/BulkImport/hooks/useColumnMapping';

describe('useColumnMapping', () => {
  const defaultProps = {
    csvColumns: ['First Name', 'Last Name', 'Email'],
    previewRows: [
      { 'First Name': 'John', 'Last Name': 'Doe', Email: 'john@test.com' },
      { 'First Name': 'Jane', 'Last Name': 'Smith', Email: 'jane@test.com' },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls auto-detect-mappings IPC on mount', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: [
        {
          csv_column_name: 'First Name',
          mapped_to_field: 'firstName',
          confidence: 95,
        },
        {
          csv_column_name: 'Last Name',
          mapped_to_field: 'lastName',
          confidence: 95,
        },
        {
          csv_column_name: 'Email',
          mapped_to_field: 'email',
          confidence: 90,
        },
      ],
    });

    renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'bulk-import:auto-detect-mappings',
        {
          csv_columns: ['First Name', 'Last Name', 'Email'],
        }
      );
    });
  });

  it('populates mappings from auto-detect result', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: [
        {
          csv_column_name: 'First Name',
          mapped_to_field: 'firstName',
          confidence: 95,
        },
      ],
    });

    const { result } = renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(result.current.mappings).toHaveLength(1);
      expect(result.current.mappings[0].mapped_to_field).toBe('firstName');
      expect(result.current.mappings[0].confidence).toBe(95);
    });
  });

  it('falls back to unmapped columns on auto-detect failure', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      error: 'Service unavailable',
    });

    const { result } = renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(result.current.mappings).toHaveLength(3);
      expect(result.current.mappings[0].mapped_to_field).toBeNull();
      expect(result.current.autoDetectError).toBeTruthy();
    });
  });

  it('allows manual mapping changes', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: [
        {
          csv_column_name: 'First Name',
          mapped_to_field: null,
          confidence: 0,
        },
      ],
    });

    const { result } = renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(result.current.mappings).toHaveLength(1);
    });

    act(() => {
      result.current.handleMappingChange('First Name', 'firstName');
    });

    expect(result.current.mappings[0].mapped_to_field).toBe('firstName');
    expect(result.current.mappings[0].confidence).toBe(100);
  });

  it('clears mapping when set to null', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: [
        {
          csv_column_name: 'First Name',
          mapped_to_field: 'firstName',
          confidence: 95,
        },
      ],
    });

    const { result } = renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(result.current.mappings[0].mapped_to_field).toBe('firstName');
    });

    act(() => {
      result.current.handleMappingChange('First Name', null);
    });

    expect(result.current.mappings[0].mapped_to_field).toBeNull();
    expect(result.current.mappings[0].confidence).toBe(0);
  });

  it('populates sample values from preview rows', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: [
        {
          csv_column_name: 'First Name',
          mapped_to_field: 'firstName',
          confidence: 95,
        },
      ],
    });

    const { result } = renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(result.current.mappings[0].sample_values).toContain('John');
      expect(result.current.mappings[0].sample_values).toContain('Jane');
    });
  });

  it('handles auto-detect returning mappings inside data.mappings', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: {
        mappings: [
          {
            csv_column_name: 'Email',
            mapped_to_field: 'email',
            confidence: 90,
          },
        ],
      },
    });

    const { result } = renderHook(() => useColumnMapping(defaultProps));

    await waitFor(() => {
      expect(result.current.mappings).toHaveLength(1);
      expect(result.current.mappings[0].mapped_to_field).toBe('email');
    });
  });
});
