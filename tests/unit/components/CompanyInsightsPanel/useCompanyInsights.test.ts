// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * DW-1252: the company panel's insights are the locally computed ones; the
 * dead `kg:intelligence:generateText` call that used to precede them is gone.
 */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCompanyInsights } from '../../../../src/renderer/src/components/CompanyInsightsPanel/hooks/useCompanyInsights';
import type { CompanyInsight } from '../../../../src/renderer/src/components/CompanyInsightsPanel/types';

const localInsights = [
  { id: 'i1', title: 'Strong network' },
  { id: 'i2', title: 'Stale contacts' },
] as unknown as CompanyInsight[];

describe('useCompanyInsights', () => {
  it('starts loading with no insights', () => {
    const { result } = renderHook(() => useCompanyInsights({ localInsights }));
    expect(result.current.loading).toBe(true);
    expect(result.current.insights).toEqual([]);
  });

  it('shows the local insights once generated, with no error', async () => {
    const { result } = renderHook(() => useCompanyInsights({ localInsights }));
    await act(() => result.current.generateInsights());
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.insights).toEqual(localInsights);
  });
});
