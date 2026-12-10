// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 91.9 — the local AI guide: rows from the one status, the statement
 * states, "Check again" answers, the 3 s recheck gated by visibility and
 * focus, announcements only on change, the offline line, "Use this model"
 * and the focus fallback. IPC is mocked at the typed clients.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import type { LocalAIStatus } from '../../../../../../src/renderer/src/ipc/events/aiEvents';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';

const { getLocalAIStatus, adoptFoundLocalModel, on, listeners } = vi.hoisted(
  () => {
    const listeners: Array<(s: unknown) => void> = [];
    return {
      listeners,
      getLocalAIStatus: vi.fn(),
      adoptFoundLocalModel: vi.fn(),
      on: vi.fn((_event: string, cb: (s: unknown) => void) => {
        listeners.push(cb);
        return () => undefined;
      }),
    };
  }
);

vi.mock('../../../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: { getLocalAIStatus, adoptFoundLocalModel },
  localAIStatusEvents: { on },
}));

import { LocalAIGuide } from '../../../../../../src/renderer/src/components/ai/localAIGuide';

const copy = en.onboarding.localAi;
const sentences = en.localAiStatus.sentence;
const DEFAULT = 'qwen3.5:4b-q4_K_M';

function makeStatus(overrides: Partial<LocalAIStatus> = {}): LocalAIStatus {
  return {
    state: 'ready',
    model: DEFAULT,
    foundModel: null,
    ollamaVersion: '0.12.0',
    minVersion: '0.11.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}

const ok = (status: LocalAIStatus) => ({ success: true, data: status });

const announced = () =>
  screen.getByTestId('local-ai-guide-announce').textContent ?? '';

/** Counts messages put in the region from now on (each is a new node). */
function countAnnouncements(): () => number {
  let count = 0;
  const observer = new MutationObserver((records) => {
    for (const record of records) count += record.addedNodes.length;
  });
  observer.observe(screen.getByTestId('local-ai-guide-announce'), {
    childList: true,
  });
  return () => {
    for (const record of observer.takeRecords()) {
      count += record.addedNodes.length;
    }
    observer.disconnect();
    return count;
  };
}

const row = (id: string) =>
  document.getElementById(`local-ai-row-${id}`) as HTMLElement;

let visibility: DocumentVisibilityState = 'visible';
let focused = true;

async function renderGuide(initial: LocalAIStatus | null) {
  getLocalAIStatus.mockImplementation(async (params?: { recheck?: boolean }) =>
    params?.recheck
      ? ok(initial ?? makeStatus())
      : initial
        ? ok(initial)
        : { success: false, error: 'pending' }
  );
  await act(async () => {
    render(<LocalAIGuide footer={<button type="button">Back</button>} />);
  });
}

function emit(status: LocalAIStatus) {
  act(() => {
    for (const listener of listeners) listener(status);
  });
}

describe('LocalAIGuide (Story 91.9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners.length = 0;
    visibility = 'visible';
    focused = true;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => true,
    });
    (window as unknown as { electron: { platform: string } }).electron = {
      platform: 'darwin',
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('focuses the title on open and renders the footer', async () => {
    await renderGuide(makeStatus({ state: 'not_running' }));
    expect(screen.getByRole('heading', { name: copy.title })).toHaveFocus();
    expect(screen.getByTestId('local-ai-guide-footer')).toHaveTextContent(
      'Back'
    );
    expect(screen.queryByRole('button', { name: /continue/i })).toBeNull();
  });

  it('first check: all Waiting, the install row says Checking; nothing announced', async () => {
    await renderGuide(null);
    expect(row('install')).toHaveAttribute('data-state', 'waiting');
    expect(row('install')).toHaveTextContent(copy.rows.install.checking);
    expect(row('start')).toHaveAttribute('data-state', 'waiting');
    expect(row('model')).toHaveAttribute('data-state', 'waiting');
    expect(announced()).toBe('');
  });

  it('not_running on macOS: start Needs attention, says how to start it and what still works', async () => {
    await renderGuide(makeStatus({ state: 'not_running' }));
    expect(row('install')).toHaveAttribute('data-state', 'done');
    expect(row('start')).toHaveAttribute('data-state', 'needsAttention');
    expect(row('start')).toHaveTextContent(copy.rows.start.notRunningChip);
    expect(row('start')).toHaveTextContent(copy.rows.start.notRunning.darwin);
    expect(row('start')).toHaveTextContent(copy.worksWithout);
    expect(row('model')).toHaveAttribute('data-state', 'waiting');
    // The first known status is not announced.
    expect(announced()).toBe('');
  });

  it.each(['below_memory_floor', 'os_unsupported'] as const)(
    '%s: one statement replaces the rows and Check again',
    async (state) => {
      await renderGuide(makeStatus({ state }));
      expect(screen.getByTestId('local-ai-guide-statement')).toHaveTextContent(
        sentences[state]
      );
      expect(screen.queryByRole('list')).toBeNull();
      expect(
        screen.queryByRole('button', { name: copy.checkAgain })
      ).toBeNull();
    }
  );

  it('ready: all Done, the model row names the model, no Check again', async () => {
    await renderGuide(makeStatus({ state: 'ready', model: 'llama3.2:3b' }));
    for (const id of ['install', 'start', 'model']) {
      expect(row(id)).toHaveAttribute('data-state', 'done');
    }
    expect(row('model')).toHaveTextContent('Using llama3.2:3b.');
    expect(screen.queryByRole('button', { name: copy.checkAgain })).toBeNull();
  });

  it('Check again with no change answers "No change." plus the sentence, every time', async () => {
    await renderGuide(makeStatus({ state: 'model_missing' }));
    const expected = `No change. ${sentences.model_missing.replace('{{model}}', DEFAULT)}`;
    const button = screen.getByRole('button', { name: copy.checkAgain });

    await act(async () => {
      fireEvent.click(button);
    });
    expect(getLocalAIStatus).toHaveBeenLastCalledWith({ recheck: true });
    expect(announced()).toBe(expected);
    const first = screen.getByTestId('local-ai-guide-announce').firstChild;

    await act(async () => {
      fireEvent.click(button);
    });
    expect(announced()).toBe(expected);
    // A new node, so the same text is announced again.
    expect(screen.getByTestId('local-ai-guide-announce').firstChild).not.toBe(
      first
    );
  });

  it('Check again with a change announces the new sentence, even when the event arrived first', async () => {
    await renderGuide(makeStatus({ state: 'not_running' }));
    const next = makeStatus({ state: 'model_missing' });
    getLocalAIStatus.mockImplementation(async () => {
      // The main process broadcasts the change before the reply lands.
      for (const listener of listeners) listener(next);
      // ...and the guide re-renders with it before the reply arrives.
      await new Promise((resolve) => setTimeout(resolve, 0));
      return ok(next);
    });
    const stop = countAnnouncements();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.checkAgain }));
    });
    // The reply lands a macrotask later: wait for it, then for any stray
    // second announcement, before counting.
    await waitFor(() =>
      expect(announced()).toBe(
        sentences.model_missing.replace('{{model}}', DEFAULT)
      )
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(stop()).toBe(1);
    expect(row('model')).toHaveAttribute('data-state', 'inProgress');
  });

  it('Check again whose read fails answers "No change." plus the last sentence', async () => {
    await renderGuide(makeStatus({ state: 'not_running' }));
    getLocalAIStatus.mockResolvedValue({ success: false, error: 'boom' });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.checkAgain }));
    });

    expect(announced()).toBe(`No change. ${sentences.not_running}`);
    expect(row('start')).toHaveAttribute('data-state', 'needsAttention');
  });

  it('an automatic change is announced once, and focus stays where it is', async () => {
    await renderGuide(makeStatus({ state: 'not_running' }));
    const button = screen.getByRole('button', { name: copy.checkAgain });
    button.focus();

    emit(makeStatus({ state: 'model_missing' }));
    expect(announced()).toBe(
      sentences.model_missing.replace('{{model}}', DEFAULT)
    );
    expect(button).toHaveFocus();

    // The same status again (e.g. the IPC reply after the event): silent.
    const node = screen.getByTestId('local-ai-guide-announce').firstChild;
    emit(makeStatus({ state: 'model_missing' }));
    expect(screen.getByTestId('local-ai-guide-announce').firstChild).toBe(node);
  });

  it('rechecks every 3 s only while visible and focused, skipping a tick while a read is in flight', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await renderGuide(makeStatus({ state: 'not_running' }));
    getLocalAIStatus.mockClear();

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(1);
    expect(getLocalAIStatus).toHaveBeenCalledWith({ recheck: true });

    // Focus lost with no blur event seen: the tick itself checks.
    focused = false;
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(1);

    // Unfocused window: no recheck.
    focused = false;
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(1);

    // Focused but hidden: no recheck.
    focused = true;
    visibility = 'hidden';
    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(1);

    // Visible and focused again: resumes; a pending read skips the next tick.
    visibility = 'visible';
    let release!: () => void;
    getLocalAIStatus.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(ok(makeStatus({ state: 'not_running' })));
        })
    );
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(2);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(2);
    await act(async () => {
      release();
    });
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(3);
  });

  it('offline: the install row (not_installed) adds the internet line, nothing is announced', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    await renderGuide(makeStatus({ state: 'not_installed' }));
    expect(row('install')).toHaveAttribute('data-state', 'inProgress');
    expect(row('install')).toHaveTextContent(copy.needsInternet);
    expect(row('start')).not.toHaveTextContent(copy.needsInternet);
    expect(announced()).toBe('');
  });

  it('offline: the model row (model_missing) adds the internet line and names the pull command', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    await renderGuide(makeStatus({ state: 'model_missing' }));
    expect(row('model')).toHaveTextContent(`ollama pull ${DEFAULT}`);
    expect(row('model')).toHaveTextContent(copy.needsInternet);
  });

  it('Use this model saves the found model, shows ready and moves focus to the title', async () => {
    await renderGuide(
      makeStatus({ state: 'other_model_available', foundModel: 'llama3.2:3b' })
    );
    expect(row('model')).toHaveTextContent(
      'Found llama3.2:3b on this computer.'
    );
    adoptFoundLocalModel.mockResolvedValue(
      ok(makeStatus({ state: 'ready', model: 'llama3.2:3b' }))
    );
    const use = within(row('model')).getByRole('button', {
      name: copy.useThisModel,
    });
    use.focus();

    await act(async () => {
      fireEvent.click(use);
    });

    expect(adoptFoundLocalModel).toHaveBeenCalledWith({ model: 'llama3.2:3b' });
    expect(row('model')).toHaveAttribute('data-state', 'done');
    expect(row('model')).toHaveTextContent('Using llama3.2:3b.');
    expect(announced()).toBe('Local AI is ready, using llama3.2:3b.');
    // Both "Use this model" and "Check again" are gone: the title.
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: copy.title })).toHaveFocus()
    );
  });

  it('a stale pick shows the fresh status; focus falls back to Check again', async () => {
    await renderGuide(
      makeStatus({ state: 'other_model_available', foundModel: 'llama3.2:3b' })
    );
    adoptFoundLocalModel.mockResolvedValue(
      ok(makeStatus({ state: 'not_running' }))
    );
    const use = within(row('model')).getByRole('button', {
      name: copy.useThisModel,
    });
    use.focus();

    await act(async () => {
      fireEvent.click(use);
    });

    expect(row('start')).toHaveAttribute('data-state', 'needsAttention');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: copy.checkAgain })
      ).toHaveFocus()
    );
  });

  it('a failed adopt leaves the state and enables the button again', async () => {
    await renderGuide(
      makeStatus({ state: 'other_model_available', foundModel: 'llama3.2:3b' })
    );
    adoptFoundLocalModel.mockRejectedValue(new Error('ipc down'));
    const use = within(row('model')).getByRole('button', {
      name: copy.useThisModel,
    });

    await act(async () => {
      fireEvent.click(use);
    });

    expect(row('model')).toHaveAttribute('data-state', 'needsAttention');
    expect(use).not.toHaveAttribute('aria-disabled');
    expect(announced()).toBe('');
  });

  it('Check again pressed twice while the first read is pending: one announcement per press, no tick read meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await renderGuide(makeStatus({ state: 'not_running' }));
    getLocalAIStatus.mockClear();
    const releases: Array<() => void> = [];
    const next = makeStatus({ state: 'model_missing' });
    getLocalAIStatus.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(() => resolve(ok(next)));
        })
    );
    const stop = countAnnouncements();
    const button = screen.getByRole('button', { name: copy.checkAgain });

    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(2);

    // The first read settles; the second is still pending: no tick read.
    await act(async () => {
      releases[0]();
    });
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(2);

    await act(async () => {
      releases[1]();
    });
    expect(stop()).toBe(2);
    expect(announced()).toBe(
      sentences.model_missing.replace('{{model}}', DEFAULT)
    );

    // Both settled: the tick reads again.
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(getLocalAIStatus).toHaveBeenCalledTimes(3);
  });

  it('a focused Check again that disappears on ready gives focus to the title', async () => {
    await renderGuide(makeStatus({ state: 'model_missing' }));
    screen.getByRole('button', { name: copy.checkAgain }).focus();

    emit(makeStatus({ state: 'ready' }));

    expect(screen.queryByRole('button', { name: copy.checkAgain })).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: copy.title })).toHaveFocus()
    );
  });

  it('going offline adds the internet line on not_installed, and coming back online removes it', async () => {
    let online = true;
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => online,
    });
    await renderGuide(makeStatus({ state: 'not_installed' }));
    expect(row('install')).not.toHaveTextContent(copy.needsInternet);

    online = false;
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(row('install')).toHaveTextContent(copy.needsInternet);

    online = true;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(row('install')).not.toHaveTextContent(copy.needsInternet);
    expect(announced()).toBe('');
  });
});
