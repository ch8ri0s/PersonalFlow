// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * GraphModeEmptyState — the error shell (DW-79): a failed first seed load
 * shows a translated title, description and a Retry that re-runs the load,
 * never the raw error text and never the blank canvas.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { GraphModeEmptyState } from '../GraphModeEmptyState';
import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
} from '../../../hooks/app/useHiddenSources';

vi.mock('../../../hooks', () => ({
  useTranslation: () => ({ tGraphMode: (key: string) => `t:${key}` }),
}));

const goToClassicRoute = vi.fn();
vi.mock('../useGraphShellNavigation', () => ({
  useGraphShellNavigation: () => goToClassicRoute,
}));

describe('GraphModeEmptyState — error shell (DW-79)', () => {
  it('renders the translated error title, description and Retry', () => {
    render(
      <GraphModeEmptyState
        decision="error"
        mode="workRelationships"
        onRetry={vi.fn()}
      />
    );

    expect(
      screen.getByTestId('graph-mode-empty-state-error')
    ).toBeInTheDocument();
    // The message is an alert; the Retry button is not part of it.
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('t:emptyState.error.title');
    expect(alert.textContent).toContain('t:emptyState.error.description');
    expect(alert.querySelector('button')).toBeNull();
    expect(
      screen.getByRole('button', { name: 't:emptyState.error.cta' })
    ).toBeInTheDocument();
  });

  it('Retry calls onRetry, and never routes away', () => {
    const onRetry = vi.fn();
    render(
      <GraphModeEmptyState
        decision="error"
        mode="tagLinked"
        onRetry={onRetry}
      />
    );

    fireEvent.click(
      screen.getByRole('button', { name: 't:emptyState.error.cta' })
    );

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(goToClassicRoute).not.toHaveBeenCalled();
  });

  it('Retry is disabled while a retry is in flight', () => {
    const onRetry = vi.fn();
    render(
      <GraphModeEmptyState
        decision="error"
        mode="workRelationships"
        onRetry={onRetry}
        retrying
      />
    );

    const retry = screen.getByRole('button', {
      name: 't:emptyState.error.cta',
    }) as HTMLButtonElement;
    expect(retry.disabled).toBe(true);
    fireEvent.click(retry);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('the mode card still renders its own remedy for the mode decision', () => {
    render(<GraphModeEmptyState decision="mode" mode="tagLinked" />);

    expect(
      screen.getByTestId('graph-mode-empty-state-tagLinked')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('graph-mode-empty-state-error')).toBeNull();
  });
});

describe('GraphModeEmptyState — no contacts and source-gated remedy (Story 90.8)', () => {
  beforeEach(() => {
    goToClassicRoute.mockClear();
    setHiddenSourcesForTests(['gmail', 'linkedin', 'calendar', 'outlook']);
  });
  afterEach(() => {
    resetHiddenSourcesForTests();
  });

  it('generic renders the host no-contacts content instead of the old card', () => {
    render(
      <GraphModeEmptyState
        decision="generic"
        mode="workRelationships"
        noContactsContent={<div data-testid="ways-in">ways in</div>}
      />
    );

    expect(screen.getByTestId('ways-in')).toBeInTheDocument();
    expect(
      screen.getByTestId('graph-mode-empty-state-no-contacts')
    ).toBeInTheDocument();
  });

  it('generic without a slot keeps the old generic card', () => {
    render(<GraphModeEmptyState decision="generic" mode="tagLinked" />);

    expect(
      screen.queryByTestId('graph-mode-empty-state-no-contacts')
    ).toBeNull();
  });

  it('Company-mode card has no remedy link while LinkedIn is hidden', () => {
    render(<GraphModeEmptyState decision="mode" mode="workRelationships" />);

    expect(
      screen.getByTestId('graph-mode-empty-state-workRelationships')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(goToClassicRoute).not.toHaveBeenCalled();
  });

  it('Company-mode card offers its remedy once LinkedIn is not hidden', () => {
    setHiddenSourcesForTests([]);
    render(<GraphModeEmptyState decision="mode" mode="workRelationships" />);

    fireEvent.click(
      screen.getByRole('button', { name: 't:emptyState.workRelationships.cta' })
    );
    expect(goToClassicRoute).toHaveBeenCalledWith('/onboarding/linkedin');
  });

  it('Tag-mode card keeps its /contacts remedy (no source to hide)', () => {
    render(<GraphModeEmptyState decision="mode" mode="tagLinked" />);

    fireEvent.click(
      screen.getByRole('button', { name: 't:emptyState.tagLinked.cta' })
    );
    expect(goToClassicRoute).toHaveBeenCalledWith('/contacts');
  });
});

describe('locale keys for the error shell', () => {
  it('exist in en and fr', async () => {
    const en = (await import('../../../i18n/locales/en.json')).default as {
      graphMode: { emptyState: Record<string, Record<string, string>> };
    };
    const fr = (await import('../../../i18n/locales/fr.json')).default as {
      graphMode: { emptyState: Record<string, Record<string, string>> };
    };
    for (const locale of [en, fr]) {
      const error = locale.graphMode.emptyState.error;
      expect(Object.keys(error).sort()).toEqual([
        'cta',
        'description',
        'exitFocus',
        'title',
      ]);
      expect(Object.values(error).every((v) => v.length > 0)).toBe(true);
    }
    expect(en.graphMode.emptyState.error.cta).toBe('Retry');
    expect(fr.graphMode.emptyState.error.cta).toBe('Réessayer');
  });
});
