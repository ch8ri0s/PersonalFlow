// SPDX-License-Identifier: EUPL-1.2
/** Story 11.2 AC-015 — the Strength column is part of the contacts table. */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useContactTableColumns } from '../../../../src/renderer/src/components/ContactTable/useContactTableColumns';

const base = {
  navigate: vi.fn(),
  deleteContact: vi.fn(),
  trackContactView: vi.fn(),
  trackContactAction: vi.fn(),
};
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <MemoryRouter>{children}</MemoryRouter>
);

describe('useContactTableColumns — strength column', () => {
  it('adds the sortable `strength` column right after last_interaction', () => {
    const { result } = renderHook(
      () =>
        useContactTableColumns({
          ...base,
          strengthByContactId: new Map(),
        }),
      { wrapper }
    );
    const ids = result.current.map((c: any) => c.id);
    expect(ids).toContain('strength');
    expect(ids.indexOf('strength')).toBe(ids.indexOf('last_interaction') + 1);
    expect(ids[ids.length - 1]).toBe('actions');
  });

  it('works without a strength map (prop is optional)', () => {
    const { result } = renderHook(() => useContactTableColumns(base), {
      wrapper,
    });
    expect(result.current.map((c: any) => c.id)).toContain('strength');
  });
});
