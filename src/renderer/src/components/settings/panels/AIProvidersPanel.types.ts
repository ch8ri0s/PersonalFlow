// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types and constants for AIProvidersPanel and its subcomponents.
 *
 * NOTE on the cloud tier: `ProviderName`, `ProviderState`, `TokenUsage`,
 * `PROVIDER_LABELS`, and `ALL_PROVIDERS` describe the cloud provider UI,
 * which is hidden while `CLOUD_AI_PROVIDERS_ENABLED` is false
 * (src/shared/featureFlags.ts). They are kept — together with the flag-gated
 * components that consume them (CloudContent / ProviderCard / UsageCard) — so
 * re-enabling the cloud tier is a one-line flag change.
 */

export type ProviderName = 'anthropic' | 'openai' | 'mistral';

/**
 * User-selected AI mode. Mirrors backend `AIMode` — kept in sync via the
 * `ai.mode` setting. Frontend convention is camelCase; value strings stay
 * lowercase to match the backend.
 */
export type AIMode = 'local' | 'cloud' | 'ollama';

export interface ProviderState {
  hasKey: boolean;
  maskedKey: string | null;
  showKey: boolean;
  pendingKey: string;
  testing: boolean;
  testResult: { connected: boolean; modelName?: string; error?: string } | null;
}

export interface TokenUsage {
  anthropic: { prompt: number; completion: number };
  openai: { prompt: number; completion: number };
  mistral: { prompt: number; completion: number };
  resetDate: string | null;
}

export interface AIProvidersPanelProps {
  showMessage: (type: 'info' | 'error' | 'success', message: string) => void;
  'data-testid'?: string;
}

export const PROVIDER_LABELS: Record<ProviderName, string> = {
  anthropic: 'settings.aiProviders.cloud.anthropic',
  openai: 'settings.aiProviders.cloud.openai',
  mistral: 'settings.aiProviders.cloud.mistral',
};

export const ALL_PROVIDERS: ProviderName[] = ['anthropic', 'openai', 'mistral'];

export function createInitialProviderState(): ProviderState {
  return {
    hasKey: false,
    maskedKey: null,
    showKey: false,
    pendingKey: '',
    testing: false,
    testResult: null,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}
