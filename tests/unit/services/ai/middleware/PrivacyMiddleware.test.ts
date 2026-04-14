// SPDX-License-Identifier: EUPL-1.2
/**
 * PrivacyMiddleware unit tests (Story 29.2)
 *
 * Tests consent enforcement for cloud AI requests:
 * - Cloud blocked without consent → PIIRoutingError
 * - Cloud allowed with consent → request proceeds
 * - Local (Ollama) always allowed, no consent check
 * - Real-time consent check (no caching)
 * - isCloudProvider and getConsentType helpers
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  createPrivacyMiddleware,
  PIIRoutingError,
  isCloudProvider,
  getConsentType,
} from '../../../../../src/services/ai/middleware/PrivacyMiddleware';

// ─── Mock factories ──────────────────────────────────────────────────────────

function makeConsentService(grantedProviders: string[] = []) {
  return {
    hasConsent: vi.fn().mockImplementation((type: string) =>
      Promise.resolve({
        success: true,
        data: grantedProviders.includes(type),
      })
    ),
  };
}

function makeModel(provider: string, modelId: string) {
  return { provider, modelId, specificationVersion: 'v3' as const };
}

function makeDoGenerate() {
  return vi.fn().mockResolvedValue({ text: 'generated', usage: {} });
}

function makeDoStream() {
  return vi.fn().mockResolvedValue({ stream: {} });
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('PrivacyMiddleware', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── 4.1: Cloud blocked without consent ──────────────────────────────────

  it('4.1 blocks anthropic request when ai_cloud_anthropic consent not granted', async () => {
    const consent = makeConsentService([]); // no consent granted
    const middleware = createPrivacyMiddleware(consent as any);

    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
      })
    ).rejects.toThrow(PIIRoutingError);

    expect(consent.hasConsent).toHaveBeenCalledWith('ai_cloud_anthropic');
  });

  it('4.1 blocks openai request when ai_cloud_openai consent not granted', async () => {
    const consent = makeConsentService([]);
    const middleware = createPrivacyMiddleware(consent as any);

    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('openai', 'gpt-4o-mini') as any,
      })
    ).rejects.toThrow(PIIRoutingError);

    expect(consent.hasConsent).toHaveBeenCalledWith('ai_cloud_openai');
  });

  it('4.1 blocks mistral request when ai_cloud_mistral consent not granted', async () => {
    const consent = makeConsentService([]);
    const middleware = createPrivacyMiddleware(consent as any);

    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('mistral', 'mistral-large-latest') as any,
      })
    ).rejects.toThrow(PIIRoutingError);
  });

  it('4.1 blocking event is NOT forwarded to cloud provider (doGenerate not called)', async () => {
    const consent = makeConsentService([]);
    const middleware = createPrivacyMiddleware(consent as any);
    const doGenerate = makeDoGenerate();

    await expect(
      middleware.wrapGenerate!({
        doGenerate,
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
      })
    ).rejects.toThrow(PIIRoutingError);

    expect(doGenerate).not.toHaveBeenCalled();
  });

  it('4.1 wrapStream also blocks cloud request without consent', async () => {
    const consent = makeConsentService([]);
    const middleware = createPrivacyMiddleware(consent as any);
    const doStream = makeDoStream();

    await expect(
      middleware.wrapStream!({
        doGenerate: makeDoGenerate(),
        doStream,
        params: {} as any,
        model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
      })
    ).rejects.toThrow(PIIRoutingError);

    expect(doStream).not.toHaveBeenCalled();
  });

  // ── 4.2: Cloud allowed with consent ─────────────────────────────────────

  it('4.2 allows anthropic request when ai_cloud_anthropic consent granted', async () => {
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const middleware = createPrivacyMiddleware(consent as any);
    const doGenerate = makeDoGenerate();

    const result = await middleware.wrapGenerate!({
      doGenerate,
      doStream: makeDoStream(),
      params: {} as any,
      model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
    });

    expect(doGenerate).toHaveBeenCalledOnce();
    expect(result).toEqual({ text: 'generated', usage: {} });
  });

  it('4.2 allows openai request when ai_cloud_openai consent granted', async () => {
    const consent = makeConsentService(['ai_cloud_openai']);
    const middleware = createPrivacyMiddleware(consent as any);
    const doGenerate = makeDoGenerate();

    await middleware.wrapGenerate!({
      doGenerate,
      doStream: makeDoStream(),
      params: {} as any,
      model: makeModel('openai', 'gpt-4o-mini') as any,
    });

    expect(doGenerate).toHaveBeenCalledOnce();
  });

  it('4.2 allows mistral request when ai_cloud_mistral consent granted', async () => {
    const consent = makeConsentService(['ai_cloud_mistral']);
    const middleware = createPrivacyMiddleware(consent as any);
    const doGenerate = makeDoGenerate();

    await middleware.wrapGenerate!({
      doGenerate,
      doStream: makeDoStream(),
      params: {} as any,
      model: makeModel('mistral', 'mistral-large-latest') as any,
    });

    expect(doGenerate).toHaveBeenCalledOnce();
  });

  // ── 4.3: Ollama always allowed, no consent check ─────────────────────────

  it('4.3 allows ollama request without any consent check', async () => {
    const consent = makeConsentService([]); // no consent
    const middleware = createPrivacyMiddleware(consent as any);
    const doGenerate = makeDoGenerate();

    const result = await middleware.wrapGenerate!({
      doGenerate,
      doStream: makeDoStream(),
      params: {} as any,
      model: makeModel('ollama', 'llama3') as any,
    });

    expect(doGenerate).toHaveBeenCalledOnce();
    expect(consent.hasConsent).not.toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  it('4.3 allows ollama stream without consent check', async () => {
    const consent = makeConsentService([]);
    const middleware = createPrivacyMiddleware(consent as any);
    const doStream = makeDoStream();

    await middleware.wrapStream!({
      doGenerate: makeDoGenerate(),
      doStream,
      params: {} as any,
      model: makeModel('ollama', 'llama3') as any,
    });

    expect(doStream).toHaveBeenCalledOnce();
    expect(consent.hasConsent).not.toHaveBeenCalled();
  });

  // ── 4.4: Real-time consent check (no caching) ───────────────────────────

  it('4.4 re-checks consent on every request — revocation takes effect immediately', async () => {
    let anthropicGranted = true;
    const consent = {
      hasConsent: vi.fn().mockImplementation((type: string) =>
        Promise.resolve({
          success: true,
          data: type === 'ai_cloud_anthropic' ? anthropicGranted : false,
        })
      ),
    };
    const middleware = createPrivacyMiddleware(consent as any);
    const model = makeModel('anthropic', 'claude-sonnet-4-20250514') as any;

    // First request: consent granted → succeeds
    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model,
      })
    ).resolves.toBeDefined();

    // Revoke consent
    anthropicGranted = false;

    // Second request: consent revoked → blocked immediately
    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model,
      })
    ).rejects.toThrow(PIIRoutingError);

    expect(consent.hasConsent).toHaveBeenCalledTimes(2);
  });

  // ── 4.7: PIIRoutingError contains provider and modelId ───────────────────

  it('4.7 PIIRoutingError contains provider and modelId fields', async () => {
    const consent = makeConsentService([]);
    const middleware = createPrivacyMiddleware(consent as any);

    let caughtError: PIIRoutingError | null = null;
    try {
      await middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
      });
    } catch (e) {
      caughtError = e as PIIRoutingError;
    }

    expect(caughtError).toBeInstanceOf(PIIRoutingError);
    expect(caughtError?.provider).toBe('anthropic');
    expect(caughtError?.modelId).toBe('claude-sonnet-4-20250514');
    expect(caughtError?.name).toBe('PIIRoutingError');
  });

  // ── 4.8: isCloudProvider helper ──────────────────────────────────────────

  it('4.8 isCloudProvider returns true for bare and SDK-suffixed provider names', () => {
    // Bare prefixes
    expect(isCloudProvider('anthropic')).toBe(true);
    expect(isCloudProvider('openai')).toBe(true);
    expect(isCloudProvider('mistral')).toBe(true);
    // SDK runtime values (e.g., "anthropic.messages", "openai.chat")
    expect(isCloudProvider('anthropic.messages')).toBe(true);
    expect(isCloudProvider('openai.chat')).toBe(true);
    expect(isCloudProvider('mistral.chat')).toBe(true);
  });

  it('4.8 isCloudProvider returns false for ollama and unknown', () => {
    expect(isCloudProvider('ollama')).toBe(false);
    expect(isCloudProvider('unknown')).toBe(false);
    expect(isCloudProvider('')).toBe(false);
  });

  it('getConsentType returns correct type for bare and suffixed provider names', () => {
    expect(getConsentType('anthropic')).toBe('ai_cloud_anthropic');
    expect(getConsentType('openai')).toBe('ai_cloud_openai');
    expect(getConsentType('mistral')).toBe('ai_cloud_mistral');
    // SDK runtime values
    expect(getConsentType('anthropic.messages')).toBe('ai_cloud_anthropic');
    expect(getConsentType('openai.chat')).toBe('ai_cloud_openai');
    expect(getConsentType('mistral.chat')).toBe('ai_cloud_mistral');
    // Non-cloud
    expect(getConsentType('ollama')).toBeNull();
    expect(getConsentType('unknown')).toBeNull();
  });

  // ── P-2: Blocked requests logged to audit trail ────────────────────────

  it('P-2 blocked request logs to audit trail when auditLogService provided', async () => {
    const consent = makeConsentService([]);
    const auditLog = {
      logEvent: vi.fn().mockResolvedValue({ success: true }),
    };
    const middleware = createPrivacyMiddleware(consent as any, auditLog as any);

    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
      })
    ).rejects.toThrow(PIIRoutingError);

    // Wait for fire-and-forget audit
    await new Promise((r) => setTimeout(r, 10));

    expect(auditLog.logEvent).toHaveBeenCalledOnce();
    const [eventType, description] = auditLog.logEvent.mock.calls[0];
    expect(eventType).toBe('ai_processing');
    expect(description).toContain('blocked');
  });

  it('P-2 blocked request works even without auditLogService', async () => {
    const consent = makeConsentService([]);
    // No auditLogService passed
    const middleware = createPrivacyMiddleware(consent as any);

    await expect(
      middleware.wrapGenerate!({
        doGenerate: makeDoGenerate(),
        doStream: makeDoStream(),
        params: {} as any,
        model: makeModel('anthropic', 'claude-sonnet-4-20250514') as any,
      })
    ).rejects.toThrow(PIIRoutingError);
  });
});
