// SPDX-License-Identifier: EUPL-1.2
/**
 * The Progress wrapper computes the indicator transform itself, which made it
 * easy to drop `value` before it reached the Radix root. Sighted users still
 * saw a filled bar while assistive tech was told the bar was indeterminate,
 * so these tests pin the ARIA contract to the rendered value.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { render } from '../../../../src/utils/test-utils';
import { Progress } from '../../../../src/renderer/src/ui/shadcn/progress';

describe('Progress', () => {
  it('exposes the current value to assistive technology', () => {
    render(<Progress value={42} aria-label="Scan progress" />);

    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '42');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('reports a determinate state once a value is supplied', () => {
    render(<Progress value={42} aria-label="Scan progress" />);

    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'data-state',
      'loading'
    );
  });

  it('reports completion at 100', () => {
    render(<Progress value={100} aria-label="Scan progress" />);

    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'data-state',
      'complete'
    );
  });

  it('stays indeterminate when no value is supplied', () => {
    render(<Progress aria-label="Scan progress" />);

    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('data-state', 'indeterminate');
    expect(bar).not.toHaveAttribute('aria-valuenow');
  });

  it('fills the indicator proportionally to the value', () => {
    const { container } = render(
      <Progress value={25} aria-label="Scan progress" />
    );

    const indicator = container.querySelector(
      '[role="progressbar"] > div'
    ) as HTMLElement;
    expect(indicator.style.transform).toBe('translateX(-75%)');
  });
});
