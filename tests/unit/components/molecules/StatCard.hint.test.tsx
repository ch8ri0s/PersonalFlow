// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '../../../../src/utils/test-utils';

import StatCard from '../../../../src/renderer/src/components/molecules/StatCard';

describe('StatCard hint', () => {
  it('shows the hint under the label when given', () => {
    render(
      <StatCard
        icon={null}
        value={12}
        label="Unverified"
        hint="50% of contacts"
      />
    );
    expect(screen.getByText('50% of contacts')).toBeInTheDocument();
  });

  it('renders no hint line otherwise', () => {
    render(<StatCard icon={null} value={12} label="Unverified" />);
    expect(screen.queryByText(/of contacts/)).toBeNull();
  });
});
