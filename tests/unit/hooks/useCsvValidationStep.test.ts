/**
 * @vitest-environment happy-dom
 *
 * DW-1132 review: a validation run's results belong to the run that asked
 * for them. A late answer for a file the user cancelled, or for an earlier
 * run, must not land on the step showing another file.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCsvValidationStep } from '../../../src/renderer/src/components/BulkImport/hooks/useCsvValidationStep';

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));

type Deferred = { resolve: (value: unknown) => void };

const invoke = () => window.kg.invoke as ReturnType<typeof vi.fn>;

const answers = (sessionId: string) => ({
  'bulk-import:validate': {
    success: true,
    data: {
      session_id: sessionId,
      valid_count: 1,
      error_count: 0,
      duplicate_count: 0,
      errors: [],
      validated_at: 'now',
    },
  },
  'bulk-import:detect-duplicates': {
    success: true,
    data: { session_id: sessionId, total_rows: 1, rows: [] },
  },
});

/** Every invoke waits until the test releases that session's answers. */
function deferInvokes() {
  const pending: Record<string, Deferred[]> = {};
  invoke().mockImplementation(
    (channel: string, params: { session_id: string }) =>
      new Promise((resolve) => {
        (pending[params.session_id] ??= []).push({
          resolve: () =>
            resolve(
              answers(params.session_id)[
                channel as keyof ReturnType<typeof answers>
              ]
            ),
        });
      })
  );
  return async (sessionId: string) => {
    await act(async () => {
      for (const d of pending[sessionId] ?? []) d.resolve(undefined);
    });
  };
}

describe('useCsvValidationStep (DW-1132 review)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('drops a late answer for a run the user cancelled', async () => {
    const release = deferInvokes();
    const { result } = renderHook(() => useCsvValidationStep());

    let run!: Promise<void>;
    act(() => {
      run = result.current.run('session-a', []);
    });
    act(() => result.current.clear());
    await release('session-a');
    await act(() => run);

    expect(result.current.validationResult).toBeNull();
    expect(result.current.duplicatePreview).toBeNull();
    expect(result.current.isValidating).toBe(false);
  });

  it('keeps the newest run: an earlier run answering late does not replace it', async () => {
    const release = deferInvokes();
    const { result } = renderHook(() => useCsvValidationStep());

    act(() => {
      void result.current.run('session-a', []);
    });
    act(() => {
      void result.current.run('session-b', []);
    });
    await release('session-b');
    expect(result.current.duplicatePreview?.sessionId).toBe('session-b');
    expect(result.current.isValidating).toBe(false);

    await release('session-a');
    expect(result.current.duplicatePreview?.sessionId).toBe('session-b');
    expect(result.current.validationResult?.sessionId).toBe('session-b');
  });

  it('clears the previous result when a new run starts', async () => {
    const release = deferInvokes();
    const { result } = renderHook(() => useCsvValidationStep());

    act(() => {
      void result.current.run('session-a', []);
    });
    await release('session-a');
    expect(result.current.validationResult?.sessionId).toBe('session-a');

    act(() => {
      void result.current.run('session-b', []);
    });
    expect(result.current.validationResult).toBeNull();
    expect(result.current.duplicatePreview).toBeNull();
  });
});
