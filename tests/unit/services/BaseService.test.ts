// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for `BaseService.handleError` error-code propagation.
 *
 * Per docs/05-implementation/2026-05-27-baseservice-code-propagation/
 * contract-sketch.md, `handleError` MUST copy `error.code` into the
 * returned `ServiceResult` when the thrown error carries a string or
 * number `code` property. Errors without a usable code MUST produce
 * envelopes byte-identical to pre-slice behaviour (no `code` key in
 * `Object.keys()` — absent, not `undefined`).
 */
import { describe, it, expect } from 'vitest';
import { BaseService } from '../../../src/services/BaseService';
import type { RequestContext } from '../../../src/types/RequestContext';

/**
 * Probe subclass that exposes the protected `handleError` so tests can
 * exercise it directly without spinning up a full service.
 */
class ProbeService extends BaseService {
  constructor() {
    super('ProbeService');
  }

  protected async initializeService(): Promise<void> {
    // No-op; tests never need initialised state.
  }

  /** Public passthrough for the protected helper. */
  public exposeHandleError<T = never>(
    error: Error,
    operation: string,
    context: RequestContext
  ) {
    return this.handleError<T>(error, operation, context);
  }
}

function makeContext(): RequestContext {
  return {
    requestId: 'req-test-001',
    correlationId: 'corr-test-001',
    timestamp: new Date('2026-05-28T00:00:00.000Z').toISOString(),
    userId: undefined,
    metadata: {},
  } as unknown as RequestContext;
}

describe('BaseService.handleError — error code propagation', () => {
  const svc = new ProbeService();
  const ctx = makeContext();

  it('propagates a string code from a typed error', () => {
    class MyTypedError extends Error {
      readonly code = 'MY_CODE' as const;
      constructor() {
        super('something broke');
        this.name = 'MyTypedError';
      }
    }
    const result = svc.exposeHandleError(new MyTypedError(), 'op', ctx);

    expect(result.success).toBe(false);
    expect(result.error).toBe('something broke');
    expect((result as { code?: unknown }).code).toBe('MY_CODE');
  });

  it('propagates a numeric code as a number (not stringified)', () => {
    const e = new Error('boom') as Error & { code?: unknown };
    e.code = 42;
    const result = svc.exposeHandleError(e, 'op', ctx);

    expect((result as { code?: unknown }).code).toBe(42);
    expect(typeof (result as { code?: unknown }).code).toBe('number');
  });

  it('produces an envelope with NO `code` key for a plain Error (backward-compat)', () => {
    const result = svc.exposeHandleError(new Error('plain message'), 'op', ctx);
    const keys = Object.keys(result).sort((a, b) => a.localeCompare(b));

    expect(keys).not.toContain('code');
    expect(result.success).toBe(false);
    expect(result.error).toBe('plain message');
  });

  it('silently drops a code that is neither string nor number', () => {
    const e = new Error('boom') as Error & { code?: unknown };
    e.code = { nested: 'object' };
    const result = svc.exposeHandleError(e, 'op', ctx);

    const keys = Object.keys(result);
    expect(keys).not.toContain('code');
    // Defensive: no [object Object] string leak into error message.
    expect(result.error).toBe('boom');
  });

  it('silently drops a boolean code', () => {
    const e = new Error('boom') as Error & { code?: unknown };
    e.code = true;
    const result = svc.exposeHandleError(e, 'op', ctx);

    expect(Object.keys(result)).not.toContain('code');
  });

  it('silently drops a null code', () => {
    const e = new Error('boom') as Error & { code?: unknown };
    e.code = null;
    const result = svc.exposeHandleError(e, 'op', ctx);

    expect(Object.keys(result)).not.toContain('code');
  });
});
