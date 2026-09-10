// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  buildIpcSecurityWhitelist,
  isIpcEventChannelAllowed,
  isIpcInvokeChannelAllowed,
} from '../../../src/shared/ipcChannelAllowlist';

describe('ipcChannelAllowlist', () => {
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
