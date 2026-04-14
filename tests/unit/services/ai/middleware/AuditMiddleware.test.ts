// SPDX-License-Identifier: EUPL-1.2
/**
 * AuditMiddleware unit tests (Story 29.2)
 *
 * Tests audit logging for successful cloud AI calls:
 * - Successful call → audit log entry recorded
 * - Audit entry contains provider, modelId, timestamp
 * - Audit failure does NOT propagate — request still succeeds
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createAuditMiddleware } from '../../../../../src/services/ai/middleware/AuditMiddleware';

// ─── Mock factories ──────────────────────────────────────────────────────────

function makeAuditLogService(opts: { shouldFail?: boolean } = {}) {
  return {
    logEvent: opts.shouldFail
      ? vi.fn().mockRejectedValue(new Error('Audit DB error'))
      : vi.fn().mockResolvedValue({ success: true }),
  };
}

function makeModel(provider: string, modelId: string) {
  return { provider, modelId, specificationVersion: 'v3' as const };
}

function makeDoGenerate(result = { text: 'generated', usage: {} }) {
  return vi.fn().mockResolvedValue(result);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('AuditMiddleware', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── 4.5: Audit logs provider, model, timestamp on success ───────────────

  it('4.5 records audit log entry after successful generate', async () => {
    const auditLog = makeAuditLogService();
    const middleware = createAuditMiddleware(auditLog as any);
    const doGenerate = makeDoGenerate();

    const result = await middleware.wrapGenerate!({
      doGenerate,
      doStream: vi.fn(),
      params: {} as any,
      model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
    });

    // Result is returned correctly
    expect(result).toEqual({ text: 'generated', usage: {} });
    expect(doGenerate).toHaveBeenCalledOnce();

    // Wait briefly for fire-and-forget audit to complete
    await new Promise((r) => setTimeout(r, 10));

    expect(auditLog.logEvent).toHaveBeenCalledOnce();
    const [eventType, description, metadata] = auditLog.logEvent.mock.calls[0];
    expect(eventType).toBe('ai_processing');
    expect(description).toContain('anthropic');
    expect(description).toContain('claude-sonnet-4-20250514');
    expect(metadata?.integration).toBe('anthropic');
    expect(metadata?.processed_locally).toBe(false);
    expect(metadata?.metadata_json).toContain('claude-sonnet-4-20250514');
    expect(metadata?.metadata_json).toContain('consentGranted');
    expect(metadata?.metadata_json).toContain('timestamp');
  });

  it('4.5 audit entry contains correct provider for openai', async () => {
    const auditLog = makeAuditLogService();
    const middleware = createAuditMiddleware(auditLog as any);

    await middleware.wrapGenerate!({
      doGenerate: makeDoGenerate(),
      doStream: vi.fn(),
      params: {} as any,
      model: makeModel('openai', 'gpt-4o-mini') as any,
    });

    await new Promise((r) => setTimeout(r, 10));

    const [, , metadata] = auditLog.logEvent.mock.calls[0];
    expect(metadata?.integration).toBe('openai');
    expect(metadata?.metadata_json).toContain('gpt-4o-mini');
  });

  // ── 4.6: Audit failure does not propagate ────────────────────────────────

  it('4.6 audit logging failure does NOT prevent request from succeeding', async () => {
    const auditLog = makeAuditLogService({ shouldFail: true });
    const middleware = createAuditMiddleware(auditLog as any);
    const doGenerate = makeDoGenerate({ text: 'ok', usage: {} });

    // Should not throw even though auditLog.logEvent will reject
    const result = await middleware.wrapGenerate!({
      doGenerate,
      doStream: vi.fn(),
      params: {} as any,
      model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
    });

    expect(result).toEqual({ text: 'ok', usage: {} });
    expect(doGenerate).toHaveBeenCalledOnce();
  });

  it('4.6 audit failure is silently swallowed — no unhandled rejection', async () => {
    const auditLog = makeAuditLogService({ shouldFail: true });
    const middleware = createAuditMiddleware(auditLog as any);

    // Run and wait for fire-and-forget
    await middleware.wrapGenerate!({
      doGenerate: makeDoGenerate(),
      doStream: vi.fn(),
      params: {} as any,
      model: makeModel('openai', 'gpt-4o-mini') as any,
    });

    // Give the fire-and-forget time to complete (and fail silently)
    await new Promise((r) => setTimeout(r, 20));

    // If we reach here without unhandled rejection, test passes
    expect(true).toBe(true);
  });
});
