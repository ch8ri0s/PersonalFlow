// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.5 (UX-DR241): the fixed right-edge overlays keep their usual
 * offset measured from the LinkedIn column's left edge while it is open —
 * they add `--linkedin-column-inset` (`0px` when closed).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  systemClient: { openExternal: vi.fn() },
}));

import {
  getToastConfig,
  TOAST_CONTAINER_RIGHT,
} from '../../../src/renderer/src/config/toastConfig';
import FeedbackWidget from '../../../src/renderer/src/components/FeedbackWidget';

describe('LinkedIn column inset on corner overlays', () => {
  it('offsets the toaster container by the inset plus its usual 20px', () => {
    expect(TOAST_CONTAINER_RIGHT).toBe(
      'calc(var(--linkedin-column-inset, 0px) + 20px)'
    );
    for (const dark of [false, true]) {
      const config = getToastConfig(dark);
      expect(config.containerStyle.right).toBe(TOAST_CONTAINER_RIGHT);
      expect(config.containerStyle.top).toBe(20);
    }
  });

  it('offsets the feedback widget by the inset plus its usual right-6', () => {
    render(<FeedbackWidget />);
    const widget = screen.getByTestId('feedback-widget');
    expect(widget.className).toContain(
      'right-[calc(var(--linkedin-column-inset,0px)+1.5rem)]'
    );
    expect(widget.className).toContain('bottom-6');
  });
});
