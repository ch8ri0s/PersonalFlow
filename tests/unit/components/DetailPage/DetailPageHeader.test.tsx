// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DetailPageHeader } from '../../../../src/renderer/src/components/DetailPage/DetailPageHeader';

const baseProps = {
  backLabel: 'Back to contacts',
  onBack: vi.fn(),
  actions: [] as [],
  children: <div>Entity</div>,
};

describe('DetailPageHeader', () => {
  it('hides the position label when navigation counts are not loaded', () => {
    render(
      <DetailPageHeader
        {...baseProps}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        hasPrevious={false}
        hasNext={false}
      />
    );

    expect(
      screen.queryByTestId('entity-position-indicator')
    ).not.toBeInTheDocument();
  });

  it('does not treat missing counts as 0 of 0', () => {
    render(
      <DetailPageHeader
        {...baseProps}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        hasPrevious={false}
        hasNext={false}
      />
    );

    expect(screen.queryByText('0 of 0')).not.toBeInTheDocument();
  });

  it('shows the position label when both counts are defined', () => {
    render(
      <DetailPageHeader
        {...baseProps}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        hasPrevious
        hasNext
        currentPosition={2}
        totalItems={10}
      />
    );

    expect(screen.getByTestId('entity-position-indicator')).toHaveTextContent(
      '2 of 10'
    );
  });
});
