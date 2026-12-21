// SPDX-License-Identifier: EUPL-1.2
/**
 * LoadingSpinner a11y contract:
 *  - the default status label is translated (common.loading), not hard-coded
 *  - `decorative` renders aria-hidden with no status role, so callers that own
 *    a named live region do not end up with nested/duplicate regions
 */
// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { LoadingSpinner } from '../../../src/renderer/src/components/LoadingSpinner';
import { setupI18n } from '../../setup/i18n-setup';
import en from '../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../src/renderer/src/i18n/locales/fr.json';

setupI18n();

describe('LoadingSpinner accessibility', () => {
  it('labels the default status region with the translated common.loading', () => {
    render(<LoadingSpinner />);
    expect(
      screen.getByRole('status', { name: en.common.loading })
    ).toBeInTheDocument();
  });

  it('ships common.loading in every locale', () => {
    expect(en.common.loading).toBeTruthy();
    expect(fr.common.loading).toBeTruthy();
  });

  it('exposes no status role when decorative', () => {
    render(<LoadingSpinner decorative />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const spinner = screen.getByTestId('loading-spinner');
    expect(spinner).toHaveAttribute('aria-hidden', 'true');
    expect(spinner).not.toHaveAttribute('role');
    expect(spinner).not.toHaveAttribute('aria-label');
  });

  it('yields exactly one named status region inside a caller-owned <output>', () => {
    render(
      <output aria-label="Loading reconnect suggestions">
        <LoadingSpinner decorative />
      </output>
    );
    const regions = screen.getAllByRole('status');
    expect(regions).toHaveLength(1);
    expect(regions[0]).toHaveAccessibleName('Loading reconnect suggestions');
  });
});
