// SPDX-License-Identifier: EUPL-1.2
/**
 * useTranslation must hand out stable function references.
 *
 * ManualMergeDialog lists `tDuplicates` in its group-creation effect deps.
 * When the hook rebuilt every namespaced function on each render, every
 * state update in the dialog re-ran that effect, which called
 * `duplicate:create-manual-group` in a loop and kept the dialog stuck on
 * its spinner (merge from the contacts and companies tables).
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useTranslation } from '../../../src/renderer/src/hooks/app/useTranslation';

describe('useTranslation — stable references across renders', () => {
  it('keeps namespaced functions and setLanguage identical on re-render', () => {
    const { result, rerender } = renderHook(() => useTranslation());
    const first = result.current;

    rerender();
    rerender();

    expect(result.current.tDuplicates).toBe(first.tDuplicates);
    expect(result.current.tContacts).toBe(first.tContacts);
    expect(result.current.tCommon).toBe(first.tCommon);
    expect(result.current.setLanguage).toBe(first.setLanguage);
  });

  it('still prefixes the namespace', () => {
    const { result } = renderHook(() => useTranslation());
    expect(result.current.tContacts('bulkActions.merge')).toBe(
      result.current.t('contacts.bulkActions.merge')
    );
  });
});
