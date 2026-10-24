// SPDX-License-Identifier: EUPL-1.2
/**
 * `requires` option of IPCHandlerFactory.register: the SERVICE_UNAVAILABLE
 * guard that handlers used to hand-write. Dependency-free (type imports only)
 * so handler unit tests can bind it through a mock factory without loading
 * the factory's logging/electron stack.
 */
import type { IpcMainInvokeEvent } from 'electron';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { RequestContext } from '../../types/RequestContext';

/**
 * A service the handler cannot run without. `service` is resolved on every
 * invocation (services can be wired late or built lazily), and a falsy value
 * short-circuits with `{ success: false, error, code: 'SERVICE_UNAVAILABLE' }`
 * before the handler runs. Otherwise the handler receives the resolved value,
 * typed non-null, as its fourth argument. Use `allServices({ a, b })` when the
 * handler needs several services behind one message.
 */
export interface ServiceRequirement<TService> {
  service: () => TService | null | undefined;
  /** Client-facing message for the SERVICE_UNAVAILABLE result. */
  error: string;
}

/** A registered handler; `service` is the resolved `requires` value. */
export type RequiringHandler<TParams, TResult, TService> = (
  params: TParams,
  event: IpcMainInvokeEvent,
  context: RequestContext,
  service: NonNullable<TService>
) => Promise<ServiceResult<TResult>>;

type BoundHandler<TParams, TResult> = (
  params: TParams,
  event: IpcMainInvokeEvent,
  context: RequestContext
) => Promise<ServiceResult<TResult>>;

/**
 * Bundle several services into one `requires.service` value: returns the
 * record when every entry is truthy, otherwise `null`.
 */
export function allServices<T extends Record<string, unknown>>(
  services: T
): { [K in keyof T]: NonNullable<T[K]> } | null {
  return Object.values(services).every(Boolean)
    ? (services as { [K in keyof T]: NonNullable<T[K]> })
    : null;
}

/**
 * Apply a config's `requires` guard to its handler, yielding the three-argument
 * handler the factory invokes. Exported so handler unit tests that capture
 * configs through a mock factory run the same guard as production.
 */
export function bindServiceRequirement<TParams, TResult, TService>(config: {
  requires?: ServiceRequirement<TService>;
  handler: RequiringHandler<TParams, TResult, TService>;
}): BoundHandler<TParams, TResult> {
  const { requires, handler } = config;
  if (!requires) {
    return (params, event, context) =>
      handler(
        params,
        event,
        context,
        undefined as unknown as NonNullable<TService>
      );
  }
  return async (params, event, context) => {
    const service = requires.service();
    if (!service) {
      return {
        success: false,
        error: requires.error,
        code: 'SERVICE_UNAVAILABLE' as const,
      };
    }
    return handler(params, event, context, service);
  };
}
