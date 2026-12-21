// SPDX-License-Identifier: EUPL-1.2
/**
 * The delivered-skill record: one setting per host; a read or write that
 * fails never throws (an unreadable record is unknown, not "none").
 */
import { describe, it, expect, vi } from 'vitest';
import {
  deliveredSkillKey,
  readDeliveredSkill,
  recordDeliveredSkill,
} from '../../../../../src/electron/mcp/hostConfig/skillDeliveryRecord';

function settings(get: unknown, set: unknown = { success: true }) {
  return {
    getSetting: vi.fn(async () => {
      if (get instanceof Error) throw get;
      return get;
    }),
    setSetting: vi.fn(async () => {
      if (set instanceof Error) throw set;
      return set;
    }),
  } as never;
}

describe('skillDeliveryRecord', () => {
  it('keys the setting by host', () => {
    expect(deliveredSkillKey('claude-desktop')).toBe(
      'assistant_skill_delivered.claude-desktop'
    );
  });

  it('reads a recorded fingerprint, none, or unknown', async () => {
    expect(
      await readDeliveredSkill(
        settings({ success: true, data: 'abc' }),
        'claude-desktop'
      )
    ).toEqual({ fingerprint: 'abc' });
    expect(
      await readDeliveredSkill(
        settings({ success: true, data: null }),
        'claude-desktop'
      )
    ).toEqual({ fingerprint: null });
    expect(
      await readDeliveredSkill(
        settings({ success: false, error: 'io' }),
        'claude-desktop'
      )
    ).toBeNull();
    expect(
      await readDeliveredSkill(settings(new Error('boom')), 'claude-desktop')
    ).toBeNull();
  });

  it('records the fingerprint under the host key, and reports a failure', async () => {
    const ok = settings(null);
    expect(await recordDeliveredSkill(ok, 'claude-desktop', 'abc')).toBe(true);
    expect(
      (ok as { setSetting: ReturnType<typeof vi.fn> }).setSetting
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'assistant_skill_delivered.claude-desktop',
        value: 'abc',
        category: 'integrations',
      })
    );
    expect(
      await recordDeliveredSkill(
        settings(null, { success: false, error: 'io' }),
        'claude-desktop',
        'abc'
      )
    ).toBe(false);
    expect(
      await recordDeliveredSkill(
        settings(null, new Error('boom')),
        'claude-desktop',
        'abc'
      )
    ).toBe(false);
  });
});
