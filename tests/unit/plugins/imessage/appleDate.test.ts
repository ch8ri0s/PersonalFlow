// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  appleDateToUnixMs,
  APPLE_EPOCH_UNIX_SECONDS,
  getDefaultChatDbPath,
} from '../../../../src/plugins/imessage/native/chatDbUtils';

describe('appleDateToUnixMs', () => {
  it('returns null for null/zero/NaN', () => {
    expect(appleDateToUnixMs(null)).toBeNull();
    expect(appleDateToUnixMs(undefined)).toBeNull();
    expect(appleDateToUnixMs(0)).toBeNull();
    expect(appleDateToUnixMs(Number.NaN)).toBeNull();
  });

  it('treats small values as seconds since the Apple epoch', () => {
    // 1 second after the Apple epoch (2001-01-01).
    expect(appleDateToUnixMs(1)).toBe((1 + APPLE_EPOCH_UNIX_SECONDS) * 1000);
  });

  it('treats large values as nanoseconds since the Apple epoch', () => {
    // 2000 seconds expressed in nanoseconds.
    const nanos = 2000 * 1e9;
    expect(appleDateToUnixMs(nanos)).toBe(
      (2000 + APPLE_EPOCH_UNIX_SECONDS) * 1000
    );
  });

  it('produces a plausible modern timestamp from nanoseconds', () => {
    // ~Jan 2024 is roughly 23 years after the Apple epoch.
    const nanos = 725_000_000 * 1e9;
    const ms = appleDateToUnixMs(nanos)!;
    const year = new Date(ms).getUTCFullYear();
    expect(year).toBeGreaterThan(2020);
    expect(year).toBeLessThan(2030);
  });
});

describe('getDefaultChatDbPath', () => {
  it('points at the macOS Messages chat.db under the home directory', () => {
    const p = getDefaultChatDbPath();
    expect(p.endsWith('Library/Messages/chat.db')).toBe(true);
  });
});
