// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence sub-API: kg:intelligence:* channels.
 */
import { ipcRenderer } from 'electron';
import type { GapType } from '../../services/kg/IntelligenceService.types';

export const intelligenceAPI = {
  generateText: (prompt: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:generateText', { prompt, options }),
  enrichEntity: (entityId: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:enrichEntity', {
      entity_id: entityId,
      options,
    }),
  extractEntities: (text: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:extractEntities', { text, options }),
  generateEmbedding: (text: string) =>
    ipcRenderer.invoke('kg:intelligence:generateEmbedding', { text }),

  // Extraction queue operations
  extractionQueueStatus: () =>
    ipcRenderer.invoke('kg:intelligence:extraction:status'),
  extractionEnqueue: (params: {
    text: string;
    entity_types?: string[];
    context?: string;
    priority?: number;
  }) => ipcRenderer.invoke('kg:intelligence:extraction:enqueue', params),
  extractionCancel: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:extraction:cancel', params),
  extractionResult: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:extraction:result', params),

  // Embedding queue operations
  embeddingQueueStatus: () =>
    ipcRenderer.invoke('kg:intelligence:embedding:status'),
  embeddingEnqueue: (params: { entity_id: string; priority?: number }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:enqueue', params),
  embeddingCancel: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:cancel', params),
  embeddingResult: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:result', params),
  embeddingCoverage: (params?: { entity_types?: string[] }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:coverage', params),
  embeddingBackfill: (params?: {
    entity_types?: string[];
    batch_size?: number;
    max_total?: number;
    priority?: number;
  }) => ipcRenderer.invoke('kg:intelligence:embedding:backfill', params),
  getAIStatus: () => ipcRenderer.invoke('kg:intelligence:ai:status'),
  // Story 49.3 — per-contact gap analysis. Passthrough: the typed renderer
  // client (intelligenceDirectClient) is the single case-transform point.
  gapAnalysis: (params: { entity_id: string; include_dismissed?: boolean }) =>
    ipcRenderer.invoke('kg:intelligence:gapAnalysis', params),
  // Story 49.5 — one page of the "What to Fix" list. Passthrough, like gapAnalysis.
  gapReview: (params: {
    page?: number;
    page_size?: number;
    focus_entity_ids?: string[];
  }) => ipcRenderer.invoke('kg:intelligence:gapReview', params),
  // Story 49.4 — dismiss / snooze / clear one gap. Passthrough, like gapAnalysis.
  gapDisposition: (params: {
    entity_id: string;
    gap_type: GapType;
    action: 'dismiss' | 'snooze' | 'clear';
    snooze_days?: number;
    reason?: string;
  }) => ipcRenderer.invoke('kg:intelligence:gapDisposition', params),
  nlQuery: (query: string) =>
    ipcRenderer.invoke('kg:intelligence:nlQuery', { query }),
  // Story 56.3 — persist extracted experiences[] as dated works_at history.
  backfillCareerHistory: (params: {
    contact_id: string;
    experiences: Array<{
      company: string;
      title?: string;
      start_date?: string;
      end_date?: string;
      is_current?: boolean;
      location?: string;
    }>;
    source?: string;
    confidence?: number;
  }) => ipcRenderer.invoke('kg:intelligence:backfillCareerHistory', params),
};
