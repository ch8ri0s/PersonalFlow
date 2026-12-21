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
 * typed non-null, as its fourth argument.
 *
 * Several services: `allServices({ a, b })` behind one message, or an ordered
 * array of requirements when each has its own message — checked in order, the
 * first missing one answers, and the handler receives a tuple.
 */
export interface ServiceRequirement<TService> {
  service: () => TService | null | undefined;
  /** Client-facing message for the SERVICE_UNAVAILABLE result. */
  error: string;
}

/** What `requires` accepts: one requirement or an ordered list. */
export type Requirements =
  ServiceRequirement<unknown> | readonly ServiceRequirement<unknown>[];

type ResolvedOne<R> =
  R extends ServiceRequirement<infer S> ? NonNullable<S> : never;

/** The handler's fourth argument for a given `requires` value. */
export type Resolved<R> = R extends readonly unknown[]
  ? { -readonly [K in keyof R]: ResolvedOne<R[K]> }
  : ResolvedOne<R>;

/** A registered handler; `service` is the resolved `requires` value. */
export type RequiringHandler<TParams, TResult, TReq> = (
  params: TParams,
  event: IpcMainInvokeEvent,
  context: RequestContext,
  service: Resolved<TReq>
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
export function bindServiceRequirement<TParams, TResult, TReq>(config: {
  requires?: TReq;
  handler: RequiringHandler<TParams, TResult, TReq>;
}): BoundHandler<TParams, TResult> {
  const { requires, handler } = config;
  if (!requires) {
    return (params, event, context) =>
      handler(params, event, context, undefined as unknown as Resolved<TReq>);
  }
  const list = (
    Array.isArray(requires) ? requires : [requires]
  ) as readonly ServiceRequirement<unknown>[];
  return async (params, event, context) => {
    const resolved: unknown[] = [];
    for (const requirement of list) {
      const service = requirement.service();
      if (!service) {
        return {
          success: false,
          error: requirement.error,
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      resolved.push(service);
    }
    const service = Array.isArray(requires) ? resolved : resolved[0];
    return handler(params, event, context, service as Resolved<TReq>);
  };
}
