// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types for the iMessage contact-discovery plugin.
 *
 * The plugin reads the local macOS Messages database (`~/Library/Messages/chat.db`)
 * read-only, surfaces unknown conversation participants ("handles") as
 * suggested new contacts, and lets the user accept (create a Contact) or ignore
 * them. No message bodies are read or stored — only handles and timing metadata.
 */

/** Discovery lifecycle for a single iMessage handle. */
export type IMessageHandleStatus = 'new' | 'imported' | 'ignored';

/** Whether a handle is a phone number or an Apple ID email. */
export type IMessageIdentifierKind = 'phone' | 'email';

/**
 * A raw participant record read from the Messages `handle`/`message` tables.
 * `rowid` is the bridge's max observed `message.ROWID` for the handle — used
 * as an incremental cursor on subsequent syncs.
 */
export interface IMessageHandleRecord {
  /** Raw handle id as stored by Messages (e.g. "+14155551234" or "a@b.com"). */
  handle: string;
  /** Most recent message ROWID seen for this handle. */
  lastRowId: number;
  /** Number of messages exchanged with this handle. */
  messageCount: number;
  /**
   * Last-activity timestamp in epoch milliseconds, or null when unknown.
   * (Apple stores nanoseconds since 2001-01-01; the bridge converts.)
   */
  lastMessageAt: number | null;
}

/** Persisted discovery state for one handle (row of imessage_sync_state). */
export interface IMessageSyncState {
  id: string;
  handle: string;
  normalized_identifier: string;
  identifier_kind: IMessageIdentifierKind;
  display_name: string | null;
  contact_id: string | null;
  last_seen_rowid: number;
  message_count: number;
  last_message_at: string | null;
  status: IMessageHandleStatus;
  last_synced: string;
  metadata: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

/** Fields accepted when upserting a sync state (id/timestamps are managed). */
export interface IMessageSyncStateUpsert {
  id: string;
  handle: string;
  normalized_identifier: string;
  identifier_kind: IMessageIdentifierKind;
  display_name?: string | null;
  contact_id?: string | null;
  last_seen_rowid: number;
  message_count: number;
  last_message_at?: string | null;
  status: IMessageHandleStatus;
  metadata?: Record<string, unknown> | null;
}

/** Result of an iMessage discovery sync run. */
export interface IMessageSyncResult {
  /** Handles examined this run. */
  processed: number;
  /** Handles newly surfaced as suggestions (status='new'). */
  discovered: number;
  /** Handles skipped because they already map to an existing contact. */
  matchedExisting: number;
  /** Handles skipped because previously ignored. */
  skippedIgnored: number;
  /** Per-handle failures (handle already suppressed from the count). */
  errors: number;
}

/** Availability/permission status for the Messages database. */
export interface IMessageStatus {
  /** True on macOS where the plugin can run at all. */
  available: boolean;
  /** True when chat.db is present and readable (Full Disk Access granted). */
  connected: boolean;
  /** Human-readable reason when not connected. */
  reason?: string;
  /** Count of pending ('new') suggestions awaiting review. */
  pendingCount?: number;
  /** ISO timestamp of the last successful sync, if any. */
  lastSync?: string;
}
