/**
 * @vitest-environment happy-dom
 *
 * Story 93.5 — the CSV import failure: translated title, the reason in a
 * `role="alert"` (a fallback when none came back), Back and "Try again".
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImportErrorState } from '../../../../src/renderer/src/components/BulkImport/components/ImportErrorState';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realEnI18nModule()
);

describe('ImportErrorState', () => {
  it('announces the reason and offers Back and Try again', () => {
    const onBack = vi.fn();
    const onRetry = vi.fn();
    render(
      <ImportErrorState
        error="Session not found"
        onBack={onBack}
        onRetry={onRetry}
      />
    );

    // Focus on the title; only the reason is the live alert.
    expect(
      screen.getByRole('heading', { name: 'The import did not finish' })
    ).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent(/^Session not found$/);

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('falls back to a translated reason when none came back', () => {
    render(<ImportErrorState error="" onBack={vi.fn()} onRetry={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'An unknown error stopped the import.'
    );
  });
});
