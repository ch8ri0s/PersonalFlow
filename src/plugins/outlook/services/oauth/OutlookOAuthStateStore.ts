// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook in-flight OAuth state store — Story 54.1.
 *
 * In-memory `state → attempt` map with a 10-minute TTL. Unlike Gmail's store
 * (settings row + keychain entry), nothing is persisted: the whole flow lives
 * in the main process and the loopback server dies with it, so persisting the
 * PKCE verifier would only leave litter behind after a crash.
 */
import type { OutlookOAuthState } from './outlookOAuthTypes';

/** An attempt older than this is rejected on `retrieve`. */
export const OUTLOOK_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export class OutlookOAuthStateStore {
  private readonly entries = new Map<string, OutlookOAuthState>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Record an attempt; `expires_at` is stamped here from the TTL. */
  store(state: string, data: Omit<OutlookOAuthState, 'expires_at'>): void {
    this.pruneExpired();
    this.entries.set(state, {
      ...data,
      expires_at: this.now() + OUTLOOK_OAUTH_STATE_TTL_MS,
    });
  }

  /** The attempt for `state`, or null when unknown or expired (expired = dropped). */
  retrieve(state: string): OutlookOAuthState | null {
    const entry = this.entries.get(state);
    if (!entry) return null;
    if (this.now() >= entry.expires_at) {
      this.entries.delete(state);
      return null;
    }
    return entry;
  }

  delete(state: string): void {
    this.entries.delete(state);
  }

  /** States still held (expired ones included until pruned). */
  states(): string[] {
    return [...this.entries.keys()];
  }

  /** States of attempts that have not expired yet. */
  liveStates(): string[] {
    const now = this.now();
    return [...this.entries]
      .filter(([, entry]) => now < entry.expires_at)
      .map(([state]) => state);
  }

  clear(): void {
    this.entries.clear();
  }

  /** Abandoned attempts must not accumulate verifiers across retries. */
  private pruneExpired(): void {
    const now = this.now();
    for (const [state, entry] of this.entries) {
      if (now >= entry.expires_at) this.entries.delete(state);
    }
  }
}
