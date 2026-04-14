// SPDX-License-Identifier: EUPL-1.2
/**
 * Privacy Middleware (Story 29.2)
 *
 * Enforces cloud AI consent at the infrastructure level using Vercel AI SDK's
 * `wrapLanguageModel`. Every cloud provider call is intercepted before reaching
 * the provider endpoint — if the user has not granted per-provider consent,
 * the request is blocked with a `PIIRoutingError`.
 *
 * Local providers (Ollama) are always allowed — no consent check is performed.
 *
 * Consent is checked in real-time via ConsentService on every request (no caching).
 * Priority: user preference > Ollama > cloud (if consented) > null
 */

import { logger } from '../../../utils/logger';
import type { LanguageModelMiddleware } from 'ai';
import type {
  ConsentService,
  IntegrationType,
} from '../../kg/privacy/ConsentService';
import type { AuditLogService } from '../../kg/privacy/AuditLogService';

/** Cloud provider ID prefixes (matches LLMTier enum values in llm-types.ts) */
const CLOUD_PROVIDER_PREFIXES = ['anthropic', 'openai', 'mistral'] as const;
type CloudProvider = (typeof CLOUD_PROVIDER_PREFIXES)[number];

/** Maps provider prefix to per-provider consent type */
const PROVIDER_CONSENT_MAP: Record<CloudProvider, IntegrationType> = {
  anthropic: 'ai_cloud_anthropic',
  openai: 'ai_cloud_openai',
  mistral: 'ai_cloud_mistral',
};

/**
 * Error thrown when a cloud AI request is blocked because the user has not
 * granted the required per-provider consent.
 */
export class PIIRoutingError extends Error {
  readonly provider: string;
  readonly modelId: string;

  constructor(message: string, details: { provider: string; modelId: string }) {
    super(message);
    this.name = 'PIIRoutingError';
    this.provider = details.provider;
    this.modelId = details.modelId;
  }
}

/**
 * Returns true if the provider is a cloud provider (Anthropic, OpenAI, Mistral).
 * Local providers (Ollama) return false.
 *
 * Uses startsWith() because the AI SDK sets model.provider to values like
 * "anthropic.messages", "openai.chat", "mistral.chat" — not bare prefixes.
 */
export function isCloudProvider(providerPrefix: string): boolean {
  return CLOUD_PROVIDER_PREFIXES.some((prefix) =>
    providerPrefix.startsWith(prefix)
  );
}

/**
 * Maps a provider prefix to its consent IntegrationType.
 * Returns null for unknown/local providers.
 */
export function getConsentType(providerPrefix: string): IntegrationType | null {
  if (!isCloudProvider(providerPrefix)) return null;
  const matched = CLOUD_PROVIDER_PREFIXES.find((prefix) =>
    providerPrefix.startsWith(prefix)
  );
  return matched ? PROVIDER_CONSENT_MAP[matched] : null;
}

/**
 * Creates a Vercel AI SDK `LanguageModelMiddleware` that enforces per-provider
 * cloud AI consent before any request reaches a cloud endpoint.
 *
 * - Cloud providers: blocked unless `ConsentService.hasConsent(provider)` is true
 * - Local providers (Ollama): always pass through, no check performed
 * - Consent is checked in real-time on every request (no caching)
 */
export function createPrivacyMiddleware(
  consentService: ConsentService,
  auditLogService?: AuditLogService
): LanguageModelMiddleware {
  async function logBlockedEvent(
    providerPrefix: string,
    modelId: string,
    consentType: string
  ): Promise<void> {
    if (!auditLogService) return;
    try {
      await auditLogService.logEvent(
        'ai_processing',
        `Cloud AI request blocked: consent not granted for ${consentType}`,
        {
          integration: providerPrefix,
          processed_locally: true,
          metadata_json: JSON.stringify({
            modelId,
            blocked: true,
            consentType,
            timestamp: new Date().toISOString(),
          }),
        }
      );
    } catch {
      // Audit logging must never block the privacy enforcement flow
    }
  }

  async function checkConsent(
    providerPrefix: string,
    modelId: string
  ): Promise<void> {
    if (!isCloudProvider(providerPrefix)) {
      // Local provider — always allowed
      return;
    }

    const consentType = getConsentType(providerPrefix);
    if (!consentType) {
      // Unknown cloud provider — block for safety
      throw new PIIRoutingError(
        `Unknown cloud provider "${providerPrefix}" — request blocked for safety`,
        { provider: providerPrefix, modelId }
      );
    }

    const result = await consentService.hasConsent(consentType);
    const granted = result.success && result.data === true;

    if (!granted) {
      logger.info(
        `[PrivacyMiddleware] Blocking cloud request — consent not granted for ${consentType}`,
        { provider: providerPrefix, modelId }
      );
      // Log to persistent audit trail (fire-and-forget)
      void logBlockedEvent(providerPrefix, modelId, consentType);
      throw new PIIRoutingError(
        `Cloud AI request blocked: consent not granted for provider "${providerPrefix}". ` +
          `Enable cloud AI in Settings > AI Providers to proceed.`,
        { provider: providerPrefix, modelId }
      );
    }
  }

  return {
    specificationVersion: 'v3',

    wrapGenerate: async ({ doGenerate, model }) => {
      await checkConsent(model.provider, model.modelId);
      return doGenerate();
    },

    wrapStream: async ({ doStream, model }) => {
      await checkConsent(model.provider, model.modelId);
      return doStream();
    },
  };
}
