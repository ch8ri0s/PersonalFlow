// SPDX-License-Identifier: EUPL-1.2
/**
 * Local AI readiness gate shared by the generation callers (Stories 91.5,
 * 91.7). A leaf module (no imports), so handlers can wire the gate without
 * loading the services that use it.
 */

/** `true` only when the one local AI status read says `ready`. */
export interface LocalAIReadiness {
  isGenerationReady(): Promise<boolean>;
}

/** The one local AI status read (`AIProviderManager.getLocalAIStatus`). */
export interface LocalAIStatusReader {
  getLocalAIStatus(): Promise<{ state: string }>;
}

/**
 * Readiness over the local AI status reader; `undefined` when no reader is
 * wired (the caller then calls the port as before).
 */
export function readinessFromLocalAIStatus(
  reader: LocalAIStatusReader | null | undefined
): LocalAIReadiness | undefined {
  if (!reader) return undefined;
  return {
    isGenerationReady: async () =>
      (await reader.getLocalAIStatus()).state === 'ready',
  };
}
