/**
 * Shared test kit for IPC handler unit tests.
 *
 * Collapses the copy-pasted boilerplate that every
 * `tests/unit/handlers/*.test.ts` file used to carry:
 *   - a ~10-line inline mock `IPCHandlerFactory` literal, and
 *   - a `describe('Handler Registration')` block of ~N `it('should register …')`
 *     cases that re-asserted each handler's own channel/rateLimit/schema config
 *     (a config echo that tests the mock, not the code).
 *
 * Behavior tests keep using the returned `registeredHandlers` map exactly as
 * before (`registeredHandlers.get(channel).handler(...)`). The only thing this
 * kit removes is the mechanical config echo — collapsed into a single
 * `expectRegisteredChannels(factory, [...])` assertion that verifies the exact
 * SET of registered channel names (which also covers "how many" and "which").
 */
import { expect, vi } from 'vitest';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';

// Handler config objects are intentionally loose here: each handler file has its
// own schema/rateLimit shape and tests never depend on the static type.
export type RegisteredHandlerConfig = {
  channel: string;
  handler: (...args: any[]) => any;
  [key: string]: any;
};

export interface MockFactoryKit {
  /** Mock factory to pass into `registerXHandlers(factory, services)`. */
  factory: IPCHandlerFactory;
  /** Channel -> registered config, populated as handlers register. */
  registeredHandlers: Map<string, RegisteredHandlerConfig>;
}

/**
 * Build the standard mock `IPCHandlerFactory` used across handler unit tests.
 * `factory.register` records each config into the returned `registeredHandlers`
 * map keyed by channel, so behavior tests can pull a handler back out via
 * `registeredHandlers.get('channel').handler(payload)`. The stored handler has
 * the config's `requires` guard applied (see `bindServiceRequirement`).
 */
export function makeMockFactory(): MockFactoryKit {
  const registeredHandlers = new Map<string, RegisteredHandlerConfig>();

  const factory = {
    register: vi.fn((config: RegisteredHandlerConfig) => {
      // Bind the config's `requires` guard exactly as the real factory does,
      // so `.handler(params)` sees the same SERVICE_UNAVAILABLE short-circuit.
      registeredHandlers.set(config.channel, {
        ...config,
        handler: bindServiceRequirement(config as any),
      });
    }),
    handle: vi.fn(),
    unregister: vi.fn(),
    unregisterAll: vi.fn(),
    getMetrics: vi.fn(),
    resetMetrics: vi.fn(),
    clearRateLimits: vi.fn(),
  } as unknown as IPCHandlerFactory;

  return { factory, registeredHandlers };
}

/**
 * Assert that the handler registered EXACTLY the given set of channel names.
 *
 * This replaces the per-channel `it('should register X')` echo cases and the
 * trailing `toHaveBeenCalledTimes(N)`: an exact set comparison catches both a
 * missing channel and an unexpected extra one, and it does NOT re-assert
 * rateLimit numbers or schema shapes (config echoes with no bug-catching power).
 *
 * Order-independent. Reads channels off the `register` mock's recorded calls,
 * so it works whether or not you also captured a `registeredHandlers` map.
 */
export function expectRegisteredChannels(
  factory: IPCHandlerFactory,
  expectedChannels: string[]
): void {
  const registerMock = (
    factory as unknown as { register: { mock: { calls: any[][] } } }
  ).register;
  const actualChannels = registerMock.mock.calls.map((call) => call[0].channel);

  expect(new Set(actualChannels)).toEqual(new Set(expectedChannels));
  // Guard against duplicate registrations of the same channel, which the Set
  // comparison alone would hide.
  expect(actualChannels).toHaveLength(expectedChannels.length);
}
