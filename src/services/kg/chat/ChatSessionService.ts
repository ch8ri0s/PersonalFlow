// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatSessionService - In-memory session context + persistence bridge
 *
 * Manages per-runtime session state (confirmed entities for pronoun resolution)
 * and delegates message persistence to ChatMessageRepository.
 *
 * Session context resets on app restart. Persisted history is display-only;
 * the confirmed entity map is not stored — it lives only in memory.
 *
 * Part of Story 38-3: Multi-Turn Conversation + Enrichment
 */

import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type {
  ChatMessageRepository,
  ChatMessageRow,
} from '../../../repositories/ChatMessageRepository';

/** Confirmed entity entry tracked per session */
export interface ConfirmedEntity {
  entity_id: string;
  entity_type: string;
  entity_name: string;
  confirmed_at: Date;
}

/** Deserialized chat message data (from stored JSON content) */
export interface ChatMessageData {
  id: string;
  type: string;
  content: string;
  created_at: string;
  confirmed_entity_ids?: string[];
}

/** Internal session state (in-memory only) */
interface SessionState {
  confirmed_entities: ConfirmedEntity[];
  /**
   * Relative path of the event note created for the last batch confirm
   * in this session (FR-AC9). Used by ChatEnrichmentService to append
   * newly-created entities from follow-up enrichment to the same note
   * instead of creating a new one.
   */
  event_note_path?: string;
  /**
   * Entity ids confirmed by the most-recent batch (IG-2). Plural pronouns
   * ("them"/"they"/"ils"/"elles") resolve to this cohort so a follow-up
   * like "add them to the YC dinner" targets everyone the batch just
   * created, not just the most-recently-confirmed single entity.
   */
  last_batch_ids?: string[];
}

/**
 * Pronoun pattern for resolving follow-up references (English + French).
 * IG-2: widened to match French plural pronouns so enrichment works for
 * French-language messages. The renderer-side locale hint is not trusted
 * — the backend matches patterns for both locales on every input.
 */
const PRONOUN_RE =
  /\b(he|she|him|her|them|they|the person|the contact|il|elle|ils|elles|le\s+contact|la\s+personne)\b/i;

/** Singular pronouns resolve to most recent single entity */
const SINGULAR_PRONOUNS = new Set([
  'he',
  'she',
  'him',
  'her',
  'the person',
  'the contact',
  // French singular
  'il',
  'elle',
  'le contact',
  'la personne',
]);

/** Plural pronouns resolve to all entities from the last batch cohort */
const PLURAL_PRONOUNS = new Set([
  'them',
  'they',
  // French plural
  'ils',
  'elles',
]);

export class ChatSessionService {
  private readonly repository: ChatMessageRepository;
  private readonly sessions: Map<string, SessionState> = new Map();
  private readonly currentSessionId: string;

  constructor(repository: ChatMessageRepository) {
    this.repository = repository;
    this.currentSessionId = randomUUID();
  }

  /**
   * Get the current runtime session ID (generated once per app lifecycle).
   */
  getCurrentSessionId(): string {
    return this.currentSessionId;
  }

  /**
   * Record that an entity was confirmed in a session.
   * Used for pronoun resolution in follow-up messages.
   */
  recordConfirmation(options: {
    session_id: string;
    entity_id: string;
    entity_type: string;
    entity_name: string;
  }): void {
    const state = this.getOrCreateSession(options.session_id);
    state.confirmed_entities.push({
      entity_id: options.entity_id,
      entity_type: options.entity_type,
      entity_name: options.entity_name,
      confirmed_at: new Date(),
    });
    logger.debug('ChatSessionService: recorded confirmation', {
      session_id: options.session_id,
      entity_id: options.entity_id,
      entity_name: options.entity_name,
    });
  }

  /**
   * Resolve pronoun references in a message to a target entity ID.
   * Returns null if no pronoun detected or no confirmed entities in session.
   */
  resolveTarget(session_id: string, message: string): string[] {
    const match = PRONOUN_RE.exec(message);
    if (!match) return [];

    const state = this.sessions.get(session_id);
    if (!state || state.confirmed_entities.length === 0) return [];

    const pronoun = match[1].toLowerCase().replaceAll(/\s+/g, ' ');
    const latest = state.confirmed_entities.at(-1)!;

    if (SINGULAR_PRONOUNS.has(pronoun)) {
      return [latest.entity_id];
    }

    if (PLURAL_PRONOUNS.has(pronoun)) {
      if (state.last_batch_ids && state.last_batch_ids.length > 0) {
        return [...state.last_batch_ids];
      }
      return [latest.entity_id];
    }

    return [latest.entity_id];
  }

  /**
   * Record a batch of confirmations at once (IG-2). Stores the cohort
   * so plural pronouns ("them"/"they"/"ils"/"elles") can resolve to
   * every entity the batch just created. Each entity is also appended
   * to the per-session confirmed-entities log so singular pronouns
   * still work.
   */
  recordBatchConfirmation(options: {
    session_id: string;
    entities: Array<{
      entity_id: string;
      entity_type: string;
      entity_name: string;
    }>;
  }): void {
    const state = this.getOrCreateSession(options.session_id);
    const confirmed_at = new Date();
    for (const e of options.entities) {
      state.confirmed_entities.push({ ...e, confirmed_at });
    }
    state.last_batch_ids = options.entities.map((e) => e.entity_id);
    logger.debug('ChatSessionService: recorded batch confirmation', {
      session_id: options.session_id,
      count: options.entities.length,
    });
  }

  /**
   * Get all confirmed entities for a session.
   */
  getConfirmedEntities(session_id: string): ConfirmedEntity[] {
    const state = this.sessions.get(session_id);
    return state ? [...state.confirmed_entities] : [];
  }

  /**
   * Return the ids of the most-recent batch cohort (IG-2). Empty when
   * no batch has been recorded in this session.
   */
  getLastBatchIds(session_id: string): string[] {
    const state = this.sessions.get(session_id);
    return state?.last_batch_ids ? [...state.last_batch_ids] : [];
  }

  /**
   * Register the event-note path produced by a batch confirm so later
   * enrichment in the same session can append to it (FR-AC9).
   */
  setEventNotePath(session_id: string, relative_path: string): void {
    const state = this.getOrCreateSession(session_id);
    state.event_note_path = relative_path;
    logger.debug('ChatSessionService: recorded event note path', {
      session_id,
      relative_path,
    });
  }

  /**
   * Look up the event note path for a session. Returns null when none
   * was registered (no batch event note yet, or the session did not
   * opt into creating one).
   */
  getEventNotePath(session_id: string): string | null {
    const state = this.sessions.get(session_id);
    return state?.event_note_path ?? null;
  }

  /**
   * Load persisted chat history for a session from the repository.
   *
   * P-19: when user_id is supplied, results are scoped so users can
   * only read sessions they own (or pre-migration legacy sessions
   * with NULL user_id). Pass null to read without scoping (internal
   * tooling only).
   */
  async loadSessionHistory(
    session_id: string,
    user_id: string | null = null
  ): Promise<ChatMessageData[]> {
    try {
      const rows = await this.repository.getSessionMessages(
        session_id,
        user_id
      );
      return rows.map(this.rowToMessageData);
    } catch (error) {
      logger.error('ChatSessionService: failed to load session history', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  /**
   * Persist a chat message to the repository, tagged with the owning
   * user_id (P-19).
   *
   * P-19 (hardened post-review): `user_id` is required so callers
   * can't accidentally forget it and end up writing a NULL-owner row
   * that is readable by any user. For genuine legacy/internal cases
   * (unit tests, data migrations) pass `user_id: null` explicitly.
   */
  async saveMessage(
    session_id: string,
    message: ChatMessageData,
    user_id: string | null
  ): Promise<boolean> {
    try {
      const row: ChatMessageRow = {
        id: message.id,
        session_id,
        user_id,
        type: message.type,
        content: message.content,
        created_at: message.created_at || new Date().toISOString(),
        confirmed_entity_ids: message.confirmed_entity_ids
          ? JSON.stringify(message.confirmed_entity_ids)
          : null,
        is_current: 1,
      };
      await this.repository.saveMessage(row);
      return true;
    } catch (error) {
      // Epic 38 close-out: report the failure to the caller instead of
      // swallowing it — the save-message handler previously returned
      // success:true even when the repository write failed (e.g. the
      // 64 KiB content cap), so the renderer believed the message was
      // persisted. The catch stays (persistence failures must never
      // crash the chat flow), but the boolean lets the handler surface
      // an honest ServiceResult.
      logger.error('ChatSessionService: failed to save message', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Check whether the given user owns or may access the session.
   * See `ChatMessageRepository.sessionOwnership()` for the states.
   */
  async sessionOwnership(
    session_id: string,
    user_id: string
  ): Promise<'owned' | 'legacy' | 'other' | 'none'> {
    return this.repository.sessionOwnership(session_id, user_id);
  }

  /**
   * Most recent session id scoped to the given user (P-35). Used by the
   * renderer on mount to resume where the user left off. Returns null
   * if the user has no prior sessions.
   */
  async getLatestSessionId(
    user_id: string | null = null
  ): Promise<string | null> {
    return this.repository.getLatestSessionId(user_id);
  }

  /**
   * Prune old sessions (delegated to repository).
   *
   * P-19 (hardened post-review): `user_id` is required so one user's
   * history compaction can't affect another user's sessions.
   */
  async pruneOldSessions(user_id: string, keepCount = 10): Promise<void> {
    await this.repository.pruneOldSessions(user_id, keepCount);
  }

  // -- Private helpers --

  private getOrCreateSession(session_id: string): SessionState {
    let state = this.sessions.get(session_id);
    if (!state) {
      state = { confirmed_entities: [] };
      this.sessions.set(session_id, state);
    }
    return state;
  }

  private rowToMessageData(row: ChatMessageRow): ChatMessageData {
    let confirmedIds: string[] | undefined;
    if (row.confirmed_entity_ids) {
      try {
        confirmedIds = JSON.parse(row.confirmed_entity_ids);
      } catch {
        confirmedIds = undefined;
      }
    }
    return {
      id: row.id,
      type: row.type,
      content: row.content,
      created_at: row.created_at,
      confirmed_entity_ids: confirmedIds,
    };
  }
}
