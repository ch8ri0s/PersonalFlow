/**
 * FrontendLogger rate-limit tests
 *
 * The per-level limiter must announce throttling once per window — not once
 * per dropped log — and must not print a trailing "undefined" when no data
 * is attached.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FrontendLogger } from '../../../../src/renderer/services/FrontendLogger';

const MAX = 3;
const ONE_MINUTE = 60 * 1000;

describe('FrontendLogger rate limiting', () => {
  let logger: FrontendLogger;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  // The singleton keeps its tracker across tests, so each test starts past
  // the previous test's window. Real time would rewind after useRealTimers().
  let clock = Date.now();

  beforeEach(() => {
    vi.useFakeTimers();
    clock += 10 * ONE_MINUTE;
    vi.setSystemTime(clock);
    logger = FrontendLogger.getInstance();
    logger.setOptions({
      level: 'debug',
      forwardToBackend: false,
      consoleOutput: true,
      enableRateLimiting: true,
      maxLogsPerMinute: MAX,
    });
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const throttleWarnings = () =>
    warnSpy.mock.calls.filter((call: unknown[]) =>
      String(call[0]).startsWith('Rate limit reached')
    );

  it('warns once per window however many logs are dropped', () => {
    for (let i = 0; i < MAX + 20; i++) {
      logger.debug(`message ${i}`);
    }

    expect(throttleWarnings()).toHaveLength(1);
  });

  it('warns again after the window resets', () => {
    for (let i = 0; i < MAX + 5; i++) logger.debug(`first ${i}`);
    clock += ONE_MINUTE + 1;
    vi.setSystemTime(clock);
    for (let i = 0; i < MAX + 5; i++) logger.debug(`second ${i}`);

    expect(throttleWarnings()).toHaveLength(2);
  });

  it('prints the throttle warning without a trailing undefined argument', () => {
    for (let i = 0; i < MAX + 1; i++) logger.debug(`message ${i}`);

    expect(throttleWarnings()[0]).toEqual([
      `Rate limit reached for debug logs (${MAX}/min). Throttling additional logs.`,
    ]);
  });
});
