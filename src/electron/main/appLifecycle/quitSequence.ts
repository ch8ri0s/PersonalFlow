// SPDX-License-Identifier: EUPL-1.2
/**
 * The ordered quit steps of `before-quit` (Story 70.6). Electron does not
 * wait for an async `before-quit`, so the order is:
 *
 *   1. the quitting flag (no `close` is prevented any more);
 *   2. the synchronous ledger shutdown (`notify shutdown`, no new call,
 *      descriptor, socket and marker removed), before any other step;
 *   3. the async ledger stop starts (sessions close, audit summaries are
 *      written);
 *   4. the other steps, in order;
 *   5. the ledger stop is awaited, then `shutdownServices` runs.
 *
 * Steps 1–3 run synchronously inside the `before-quit` handler. A step that
 * throws or rejects is reported and the sequence goes on. It runs once.
 */
import { logger } from '../../../utils/logger';

export interface QuitStep {
  /** For the error report. */
  name: string;
  run: () => unknown;
}

export interface QuitSequenceOptions {
  beginAppQuit: () => void;
  /** `discardAgentLedgerFilesSync`: synchronous, before every other step. */
  ledgerShutdownSync: () => void;
  /** `stopAgentLedger`: awaited before `shutdownServices`. */
  stopLedger: () => Promise<unknown>;
  /** The other steps, run in order after the ledger stop started. */
  steps: QuitStep[];
  shutdownServices: () => Promise<unknown>;
  /** Reports a failed step; defaults to the main-process logger. */
  onError?: (step: string, error: unknown) => void;
}

export interface QuitSequence {
  /** Runs the sequence (once); later calls return the same promise. */
  run(): Promise<void>;
}

function logQuitError(step: string, error: unknown): void {
  logger.error(`Error during quit: ${step}`, {
    error: error instanceof Error ? error.message : String(error),
  });
}

export function createQuitSequence(options: QuitSequenceOptions): QuitSequence {
  let running: Promise<void> | null = null;
  const onError = options.onError ?? logQuitError;

  /** Runs `fn` now; reports a throw or rejection; never rejects. */
  function attempt(name: string, fn: () => unknown): Promise<void> {
    try {
      return Promise.resolve(fn()).then(
        () => undefined,
        (error: unknown) => onError(name, error)
      );
    } catch (error) {
      onError(name, error);
      return Promise.resolve();
    }
  }

  async function finish(ledgerStopped: Promise<void>): Promise<void> {
    for (const step of options.steps) await attempt(step.name, step.run);
    await ledgerStopped;
    await attempt('shutdown services', options.shutdownServices);
  }

  return {
    run() {
      if (running) return running;
      options.beginAppQuit();
      void attempt('agent ledger files', options.ledgerShutdownSync);
      const ledgerStopped = attempt('agent ledger stop', options.stopLedger);
      running = finish(ledgerStopped);
      return running;
    },
  };
}
