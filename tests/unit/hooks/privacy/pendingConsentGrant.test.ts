// SPDX-License-Identifier: EUPL-1.2
/**
 * pendingConsentGrant — the order-independent half of the consent-recorded
 * correlation: a completion that lands before its attempt's marker is
 * buffered, and only the marker for that exact attempt and integration may
 * claim it (Story 54.1 review follow-up).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  consumePendingOAuthConsentGrant,
  discardPendingOAuthConsentGrant,
  markPendingConsentGrant,
  noteCompletedOAuthAttempt,
  resetPendingConsentGrants,
} from '../../../../src/renderer/src/hooks/privacy/pendingConsentGrant';

const TEN_MINUTES_MS = 10 * 60 * 1000;

beforeEach(() => {
  resetPendingConsentGrants();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('pendingConsentGrant — completion before marker', () => {
  it('reports no early completion when none was buffered', () => {
    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(false);
    // The marker is still set for the completion that follows.
    expect(consumePendingOAuthConsentGrant('outlook', 'state-1')).toBe(true);
  });

  it('lets the marker claim a buffered completion for the same attempt once', () => {
    noteCompletedOAuthAttempt('outlook', 'state-1');

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(true);
    // Claimed: a second marker for the same attempt finds nothing buffered.
    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(false);
  });

  it('never claims a completion buffered for a different attempt', () => {
    noteCompletedOAuthAttempt('outlook', 'another-attempt');

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(false);
  });

  it('never claims a completion buffered for a different integration', () => {
    noteCompletedOAuthAttempt('gmail', 'state-1');

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(false);
  });

  it('drops a buffered completion once the OAuth attempt TTL has passed', () => {
    vi.useFakeTimers();
    noteCompletedOAuthAttempt('outlook', 'state-1');

    vi.advanceTimersByTime(TEN_MINUTES_MS);

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(false);
  });

  it('keeps a buffered completion claimable just inside the TTL', () => {
    vi.useFakeTimers();
    noteCompletedOAuthAttempt('outlook', 'state-1');

    vi.advanceTimersByTime(TEN_MINUTES_MS - 1);

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(true);
  });

  it('reset clears buffered completions too', () => {
    noteCompletedOAuthAttempt('outlook', 'state-1');

    resetPendingConsentGrants();

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(false);
  });
});

describe('pendingConsentGrant — discard on failure (DW-201)', () => {
  it('drops the marker of exactly that attempt', () => {
    markPendingConsentGrant('gmail', 'state-1');
    markPendingConsentGrant('gmail', 'state-2');

    discardPendingOAuthConsentGrant('gmail', 'state-1');

    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(false);
    expect(consumePendingOAuthConsentGrant('gmail', 'state-2')).toBe(true);
  });

  it('leaves a marker of another integration under the same id', () => {
    markPendingConsentGrant('outlook', 'state-1');

    discardPendingOAuthConsentGrant('gmail', 'state-1');

    expect(consumePendingOAuthConsentGrant('outlook', 'state-1')).toBe(true);
  });

  it('is a no-op when no marker exists', () => {
    expect(() =>
      discardPendingOAuthConsentGrant('gmail', 'missing')
    ).not.toThrow();
  });
});

describe('pendingConsentGrant — failure before marker (PR #966)', () => {
  it('a failure that beat the connect action bars the marker: none is created or leaked', () => {
    discardPendingOAuthConsentGrant('gmail', 'state-1');

    expect(markPendingConsentGrant('gmail', 'state-1')).toBe(false);
    // No marker was set, so a later completion cannot confirm a grant.
    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(false);
  });

  it('the barred failure is consumed once: a fresh marker for the same id later works', () => {
    discardPendingOAuthConsentGrant('gmail', 'state-1');
    markPendingConsentGrant('gmail', 'state-1');

    expect(markPendingConsentGrant('gmail', 'state-1')).toBe(false);
    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(true);
  });

  it('a failure for another attempt or integration does not bar the marker', () => {
    discardPendingOAuthConsentGrant('gmail', 'other-attempt');
    discardPendingOAuthConsentGrant('outlook', 'state-1');

    markPendingConsentGrant('gmail', 'state-1');

    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(true);
  });

  it('a buffered failure expires with the OAuth attempt TTL', () => {
    vi.useFakeTimers();
    discardPendingOAuthConsentGrant('gmail', 'state-1');

    vi.advanceTimersByTime(TEN_MINUTES_MS);
    markPendingConsentGrant('gmail', 'state-1');

    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(true);
  });

  it('a failure after the marker still drops it and buffers nothing', () => {
    markPendingConsentGrant('gmail', 'state-1');
    discardPendingOAuthConsentGrant('gmail', 'state-1');

    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(false);
    markPendingConsentGrant('gmail', 'state-1');
    expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(true);
  });
});
