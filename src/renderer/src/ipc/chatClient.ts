// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat IPC Client — typed wrapper around the `kg:chat:*` channel family.
 *
 * Renderer-side code SHOULD import `chatClient` from here instead of
 * reaching directly into `globalThis.kg.chat.*`. That keeps a single seam
 * between components/hooks and the preload surface, so:
 *   - Channel names live in one place (easier to rename, audit, mock)
 *   - Return-type contracts are centralized
 *   - Tests can stub the client without poking at `window`
 *
 * This file deliberately does NOT use `createIPCClient` from
 * `createIPCClient.ts` because the chat handlers use multi-segment
 * channel names (`kg:chat:session:save-message`) that don't match the
 * `namespace:method` convention createIPCClient assumes.
 */

import type { ServiceResult } from './createIPCClient';

/** Narrow literal union matching the backend schema / DB CHECK. */
export type PersistedChatMessageType =
  | 'user'
  | 'assistant'
  | 'preview-card'
  | 'batch-preview-card'
  | 'enrichment-preview-card';

/** Message shape accepted by `kg:chat:session:save-message`. */
export interface SaveChatMessageInput {
  id: string;
  type: PersistedChatMessageType;
  content: string;
  created_at?: string;
  /**
   * P-21: entity ids referenced by a preview/batch/enrichment card.
   * Persisted so session restore can rebuild pronoun-resolution context.
   */
  confirmed_entity_ids?: string[];
}

/**
 * Row shape returned by `kg:chat:session:load-history`.
 *
 * Note: the wire is snake_case (`created_at`, `confirmed_entity_ids`)
 * because chatClient does NOT go through createIPCClient's camelCase
 * transformer — it calls the preload-exposed methods directly. Match
 * the backend `ChatMessageData` shape so rehydration reads real
 * values instead of `undefined` (which produced the "Invalid Date"
 * timestamps visible in early dev).
 */
export interface StoredChatMessage {
  id: string;
  type: string;
  content: string;
  created_at: string;
  confirmed_entity_ids?: string[];
}

/** All chat IPC routed through a single typed client. */
export const chatClient = {
  // ── Extraction + enrichment + queries ───────────────────────────
  extract: (params: { message: string }) => globalThis.kg.chat.extract(params),

  confirmSuggestion: (params: {
    suggestion_id: string;
    action: 'confirm' | 'dismiss';
  }) => globalThis.kg.chat.confirmSuggestion(params),

  confirmBatch: (params: any) => globalThis.kg.chat.confirmBatch(params),

  enrich: (params: {
    message: string;
    target_entity_id: string;
    session_id: string;
  }) => globalThis.kg.chat.enrich(params),

  confirmEnrichment: (params: {
    enrichment_id: string;
    target_entity_id: string;
    action: 'confirm' | 'dismiss';
    session_id?: string;
  }) => globalThis.kg.chat.confirmEnrichment(params),

  query: (params: { message: string; session_id?: string }) =>
    globalThis.kg.chat.query(params),

  // ── Session lifecycle ────────────────────────────────────────────
  session: {
    saveMessage: (params: {
      session_id: string;
      message: SaveChatMessageInput;
    }) => globalThis.kg.chat.session.saveMessage(params),

    loadHistory: (params: { session_id: string }) =>
      globalThis.kg.chat.session.loadHistory(params),

    /**
     * P-35: returns the caller's most recent session id so the renderer
     * can resume where it left off on mount. Returns `null` session_id
     * for fresh installs with no prior conversation.
     */
    latest: (): Promise<ServiceResult<{ session_id: string | null }>> =>
      globalThis.kg.chat.session.latest(),
  },
};

export type ChatClient = typeof chatClient;
