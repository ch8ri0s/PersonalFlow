// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  buildIpcSecurityWhitelist,
  GMAIL_OAUTH_FAILED_EVENT,
  IPC_EVENT_CHANNELS,
  isIpcEventChannelAllowed,
  isIpcInvokeChannelAllowed,
  OPEN_AGENT_ACCESS_EVENT,
  OPEN_AGENT_ACTIVITY_EVENT,
  OUTLOOK_OAUTH_COMPLETED_EVENT,
  OUTLOOK_SYNC_PROGRESS_EVENT,
} from '../../../src/shared/ipcChannelAllowlist';
import {
  isLinkedInTabForwardedKey,
  LINKEDIN_TAB_FORWARDED_KEYS,
  LINKEDIN_TAB_KEY_FORWARDED_EVENT,
} from '../../../src/shared/linkedinTabKeyForwarding';
import { LINKEDIN_TAB_KEY_FORWARDED_CHANNEL } from '../../../src/renderer/src/ipc/operations/linkedinTabOperations';

describe('ipcChannelAllowlist', () => {
  it('allows the notice and tray deep-link events (Stories 70.6, 71.9)', () => {
    expect(OPEN_AGENT_ACTIVITY_EVENT).toBe('app:open-agent-activity');
    expect(OPEN_AGENT_ACCESS_EVENT).toBe('app:open-agent-access');
    for (const event of [OPEN_AGENT_ACTIVITY_EVENT, OPEN_AGENT_ACCESS_EVENT]) {
      expect(IPC_EVENT_CHANNELS).toContain(event);
      expect(isIpcEventChannelAllowed(event)).toBe(true);
    }
  });

  it('allows the LinkedIn key-forwarded event, one name in main and renderer (Story 87.12)', () => {
    expect(LINKEDIN_TAB_KEY_FORWARDED_EVENT).toBe('linkedin-tab:key-forwarded');
    expect(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL).toBe(
      LINKEDIN_TAB_KEY_FORWARDED_EVENT
    );
    expect(isIpcEventChannelAllowed(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL)).toBe(
      true
    );
    expect(isIpcInvokeChannelAllowed('kg:linkedin-tab:focus')).toBe(true);
    expect([...LINKEDIN_TAB_FORWARDED_KEYS]).toEqual([
      'escape',
      'cmd-k',
      'cmd-shift-a',
    ]);
    expect(isLinkedInTabForwardedKey('cmd-k')).toBe(true);
    expect(isLinkedInTabForwardedKey('cmd-b')).toBe(false);
    expect(isLinkedInTabForwardedKey(42)).toBe(false);
  });

  it('allows invoke by prefix and exact name', () => {
    expect(isIpcInvokeChannelAllowed('kg:entity:get')).toBe(true);
    expect(isIpcInvokeChannelAllowed('duplicate:find-all')).toBe(true);
    expect(isIpcInvokeChannelAllowed('enhance-contact')).toBe(true);
    expect(isIpcInvokeChannelAllowed('unknown:x')).toBe(false);
  });

  it('allows events by exact name and datasource prefix', () => {
    expect(isIpcEventChannelAllowed('linkedin:progress')).toBe(true);
    expect(isIpcEventChannelAllowed('datasource:gmail:scan:progress')).toBe(
      true
    );
    expect(isIpcEventChannelAllowed('not-an-event')).toBe(false);
  });

  it('allows the Outlook family (Story 54.1): invoke prefix + completion event', () => {
    expect(OUTLOOK_OAUTH_COMPLETED_EVENT).toBe('outlook:oauth:completed');
    expect(isIpcEventChannelAllowed(OUTLOOK_OAUTH_COMPLETED_EVENT)).toBe(true);
    expect(IPC_EVENT_CHANNELS).toContain(OUTLOOK_OAUTH_COMPLETED_EVENT);
    for (const channel of [
      'outlook:getStatus',
      'outlook:startOAuth',
      'outlook:disconnect',
    ]) {
      expect(isIpcInvokeChannelAllowed(channel)).toBe(true);
    }
    expect(buildIpcSecurityWhitelist()).toContain('outlook:*');
  });

  it('allows the Outlook background sync progress event (Story 54.5)', () => {
    expect(OUTLOOK_SYNC_PROGRESS_EVENT).toBe('outlook:sync:progress');
    expect(isIpcEventChannelAllowed(OUTLOOK_SYNC_PROGRESS_EVENT)).toBe(true);
    expect(IPC_EVENT_CHANNELS).toContain(OUTLOOK_SYNC_PROGRESS_EVENT);
  });

  it('allows the Gmail loopback failure event (DW-201)', () => {
    expect(GMAIL_OAUTH_FAILED_EVENT).toBe('gmail:oauth:failed');
    expect(isIpcEventChannelAllowed(GMAIL_OAUTH_FAILED_EVENT)).toBe(true);
    expect(IPC_EVENT_CHANNELS).toContain(GMAIL_OAUTH_FAILED_EVENT);
  });

  it('builds security patterns from prefixes without relationship:*', () => {
    const whitelist = buildIpcSecurityWhitelist();
    expect(whitelist).toContain('kg:*');
    expect(whitelist).toContain('contactsNative:*');
    expect(whitelist).toContain('datasource:*');
    expect(whitelist).toContain('kg:system:*');
    expect(whitelist).toContain('relationship:getEngagementSuggestions');
    expect(whitelist).not.toContain('relationship:*');
  });
});
