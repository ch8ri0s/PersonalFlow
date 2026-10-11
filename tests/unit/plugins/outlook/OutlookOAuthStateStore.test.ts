// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookOAuthStateStore — in-memory in-flight attempts with a 10-min TTL.
 */
import { describe, it, expect } from 'vitest';
import {
  OUTLOOK_OAUTH_STATE_TTL_MS,
  OutlookOAuthStateStore,
} from '../../../../src/plugins/outlook/services/oauth/OutlookOAuthStateStore';

const attempt = {
  integration_id: 'int-1',
  code_verifier: 'verifier',
  redirect_uri: 'http://127.0.0.1:5000/callback',
  tenant: 'common',
  was_connected: false,
};

function makeStore(start = 1_000_000) {
  const clock = { now: start };
  return { clock, store: new OutlookOAuthStateStore(() => clock.now) };
}

describe('OutlookOAuthStateStore', () => {
  it('uses a 10-minute TTL', () => {
    expect(OUTLOOK_OAUTH_STATE_TTL_MS).toBe(10 * 60 * 1000);
  });

  it('stores and retrieves an attempt with a stamped expiry', () => {
    const { clock, store } = makeStore();
    store.store('s1', attempt);
    expect(store.retrieve('s1')).toEqual({
      ...attempt,
      expires_at: clock.now + OUTLOOK_OAUTH_STATE_TTL_MS,
    });
  });

  it('returns null for an unknown state', () => {
    const { store } = makeStore();
    expect(store.retrieve('nope')).toBeNull();
  });

  it('accepts an attempt just before expiry and rejects (and drops) it at expiry', () => {
    const { clock, store } = makeStore();
    store.store('s1', attempt);
    clock.now += OUTLOOK_OAUTH_STATE_TTL_MS - 1;
    expect(store.retrieve('s1')).not.toBeNull();
    clock.now += 1;
    expect(store.retrieve('s1')).toBeNull();
    expect(store.states()).toEqual([]);
  });

  it('delete removes an attempt', () => {
    const { store } = makeStore();
    store.store('s1', attempt);
    store.delete('s1');
    expect(store.retrieve('s1')).toBeNull();
  });

  it('prunes expired attempts when a new one is stored', () => {
    const { clock, store } = makeStore();
    store.store('old', attempt);
    clock.now += OUTLOOK_OAUTH_STATE_TTL_MS;
    store.store('new', attempt);
    expect(store.states()).toEqual(['new']);
  });

  it('liveStates lists only unexpired attempts (states keeps both until pruned)', () => {
    const { clock, store } = makeStore();
    store.store('old', attempt);
    clock.now += OUTLOOK_OAUTH_STATE_TTL_MS / 2;
    store.store('young', attempt);
    clock.now += OUTLOOK_OAUTH_STATE_TTL_MS / 2;
    expect(store.liveStates()).toEqual(['young']);
    expect(store.states()).toEqual(['old', 'young']);
  });

  it('clear drops everything', () => {
    const { store } = makeStore();
    store.store('a', attempt);
    store.store('b', attempt);
    store.clear();
    expect(store.states()).toEqual([]);
  });

  it('defaults to the wall clock', () => {
    const store = new OutlookOAuthStateStore();
    store.store('s1', attempt);
    expect(store.retrieve('s1')?.expires_at).toBeGreaterThan(Date.now());
  });
});
