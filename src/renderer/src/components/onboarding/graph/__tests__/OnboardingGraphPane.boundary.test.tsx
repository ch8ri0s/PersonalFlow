// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 93.2 — a canvas that throws while rendering leaves the pane on the
 * dashed placeholder instead of an empty area or a crashed frame.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('../OnboardingGraphCanvas', () => ({
  OnboardingGraphCanvas: () => {
    throw new Error('canvas failed');
  },
}));

import { OnboardingGraphPane } from '../OnboardingGraphPane';
import {
  createLayoutState,
  layout,
  selectDrawn,
} from '../onboardingGraphModel';

describe('OnboardingGraphPane canvas boundary', () => {
  beforeEach(() => {
    // React logs caught render errors; keep the test output quiet.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the placeholder when the canvas throws', async () => {
    const snapshot = {
      contactTotal: 2,
      organisationTotal: 0,
      contacts: [{ id: 'c0' }, { id: 'c1' }],
      organisations: [],
      links: [],
    };
    const drawn = selectDrawn(snapshot);
    const { positions } = layout(drawn, createLayoutState());
    render(
      <OnboardingGraphPane
        graph={{ snapshot, drawn, positions, transition: 0, batch: 1 }}
      />
    );
    expect(
      await screen.findByTestId('onboarding-graph-placeholder')
    ).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-graph-legend')).toHaveTextContent(
      '2 contacts'
    );
  });
});
