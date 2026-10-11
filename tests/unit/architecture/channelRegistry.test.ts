// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  PRELOAD_PREFIXES,
  PRELOAD_EXACT_CHANNELS,
  PRELOAD_EVENT_CHANNELS,
  isChannelAllowedByPreload,
  isChannelAllowedBySecurity,
} from '../../../src/electron/handlers/channelRegistry';
import {
  IPC_CHANNEL_PREFIXES,
  IPC_EVENT_CHANNELS,
} from '../../../src/shared/ipcChannelAllowlist';

describe('PRELOAD_PREFIXES', () => {
  it('contains expected prefixes', () => {
    expect(PRELOAD_PREFIXES).toContain('kg:');
    expect(PRELOAD_PREFIXES).toContain('entity:');
    expect(PRELOAD_PREFIXES).toContain('duplicate:');
    expect(PRELOAD_PREFIXES).toContain('gmail:');
    expect(PRELOAD_PREFIXES).toContain('activity:');
  });

  it('every prefix ends with colon', () => {
    for (const prefix of PRELOAD_PREFIXES) {
      expect(prefix).toMatch(/:$/);
    }
  });

  it('is the shared IPC_CHANNEL_PREFIXES export', () => {
    expect(PRELOAD_PREFIXES).toBe(IPC_CHANNEL_PREFIXES);
  });
});

describe('PRELOAD_EXACT_CHANNELS', () => {
  it('contains expected channels', () => {
    expect(PRELOAD_EXACT_CHANNELS).toContain('enhance-contact');
    expect(PRELOAD_EXACT_CHANNELS).toContain('services-ready');
    expect(PRELOAD_EXACT_CHANNELS).toContain('log');
  });
});

describe('PRELOAD_EVENT_CHANNELS', () => {
  it('contains expected channels', () => {
    expect(PRELOAD_EVENT_CHANNELS).toContain('sync-progress');
    expect(PRELOAD_EVENT_CHANNELS).toContain('kg:change');
    expect(PRELOAD_EVENT_CHANNELS).toContain('gmail:scan:progress');
    expect(PRELOAD_EVENT_CHANNELS).toContain('linkedin:progress');
    expect(PRELOAD_EVENT_CHANNELS).toContain('ai:localModelDownloadProgress');
  });

  it('is the shared IPC_EVENT_CHANNELS export', () => {
    expect(PRELOAD_EVENT_CHANNELS).toBe(IPC_EVENT_CHANNELS);
  });
});

describe('isChannelAllowedByPreload', () => {
  it('allows prefix-matching channels', () => {
    expect(isChannelAllowedByPreload('kg:entity:create')).toBe(true);
    expect(isChannelAllowedByPreload('duplicate:find-all')).toBe(true);
  });

  it('allows exact channels', () => {
    expect(isChannelAllowedByPreload('enhance-contact')).toBe(true);
    expect(isChannelAllowedByPreload('services-ready')).toBe(true);
  });

  it('rejects unknown channels', () => {
    expect(isChannelAllowedByPreload('unknown:something')).toBe(false);
  });
});

describe('isChannelAllowedBySecurity', () => {
  it('allows wildcard pattern matches', () => {
    expect(isChannelAllowedBySecurity('system:health', ['system:*'])).toBe(
      true
    );
  });

  it('rejects non-matching channels', () => {
    expect(
      isChannelAllowedBySecurity('malicious:hack', ['entity:*', 'kg:*'])
    ).toBe(false);
  });

  it('matches exact patterns (no wildcard)', () => {
    expect(
      isChannelAllowedBySecurity('settings:update', ['settings:update'])
    ).toBe(true);
    expect(
      isChannelAllowedBySecurity('settings:delete', ['settings:update'])
    ).toBe(false);
  });
});
