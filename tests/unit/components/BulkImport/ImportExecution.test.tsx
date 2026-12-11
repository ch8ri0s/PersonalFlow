/**
 * @vitest-environment happy-dom
 *
 * Story 93.5 — ImportExecution: a host percentage (the onboarding dialog)
 * replaces the session poll; without one the page's poll runs; a failed
 * execute with no message shows the translated fallback.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { ImportExecution } from '../../../../src/renderer/src/components/BulkImport/ImportExecution';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realEnI18nModule()
);

const invoke = () => window.kg.invoke as ReturnType<typeof vi.fn>;
const pending = () => new Promise(() => undefined);

const props = {
  sessionId: 'session-1',
  mappings: [],
  importOptions: {
    duplicate_handling: 'skip' as const,
    create_companies: false,
  },
  onBack: vi.fn(),
};

const progressCalls = () =>
  invoke().mock.calls.filter(
    ([channel]) => channel === 'bulk-import:get-progress'
  );

describe('ImportExecution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('with a host percentage: shows it and never polls get-progress', async () => {
    invoke().mockImplementation((channel: string) =>
      channel === 'bulk-import:execute'
        ? pending()
        : Promise.resolve({ success: true, data: {} })
    );
    render(<ImportExecution {...props} percentage={40} />);

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('40% of the rows imported')).toBeInTheDocument();
    expect(progressCalls()).toHaveLength(0);
  });

  it('without one: the session poll runs', async () => {
    invoke().mockImplementation((channel: string) =>
      channel === 'bulk-import:execute'
        ? pending()
        : Promise.resolve({ success: false, error: 'Session not found' })
    );
    render(<ImportExecution {...props} />);

    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(progressCalls().length).toBeGreaterThan(0);
    expect(screen.getByText('Starting import...')).toBeInTheDocument();
  });

  it('a failed execute with an empty error shows the fallback reason', async () => {
    invoke().mockResolvedValue({ success: false, error: '' });
    render(<ImportExecution {...props} />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(
      screen.getByTestId('import-execution-error-message')
    ).toHaveTextContent('An unknown error stopped the import.');
  });
});
