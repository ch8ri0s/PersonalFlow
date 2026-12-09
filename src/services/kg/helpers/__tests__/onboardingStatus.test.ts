// SPDX-License-Identifier: EUPL-1.2
/**
 * The single onboarding-state reader (AD-32, Story 93.1): derivation rules
 * and the SQL call shape. The real SQL runs in the node-db
 * `onboarding-service-wiring` integration suite.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  deriveOnboardingStatus,
  readOnboardingStatus,
  ONBOARDING_STEP_COUNT,
} from '../onboardingStatus';

const NOT_STARTED = { state: 'not_started', step: 1, completed: false };

describe('deriveOnboardingStatus', () => {
  it('has three steps', () => {
    expect(ONBOARDING_STEP_COUNT).toBe(3);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['no fields', {}],
  ])('answers not_started at step 1 for %s', (_label, fields) => {
    expect(deriveOnboardingStatus(fields)).toEqual(NOT_STARTED);
  });

  it.each([
    ['1', 1],
    ['true', true],
  ])(
    'answers completed at step 3 when onboarding_completed is %s',
    (_label, completed) => {
      expect(deriveOnboardingStatus({ completed, step: 2 })).toEqual({
        state: 'completed',
        step: 3,
        completed: true,
      });
    }
  );

  it('answers completed regardless of the stored step', () => {
    expect(deriveOnboardingStatus({ completed: 1, step: null })).toEqual({
      state: 'completed',
      step: 3,
      completed: true,
    });
  });

  it.each([1, 2, 3])('answers in_progress at stored step %i', (step) => {
    expect(deriveOnboardingStatus({ completed: 0, step })).toEqual({
      state: 'in_progress',
      step,
      completed: false,
    });
  });

  it('maps a legacy step 1 uncompleted as-is', () => {
    expect(deriveOnboardingStatus({ completed: null, step: 1 })).toEqual({
      state: 'in_progress',
      step: 1,
      completed: false,
    });
  });

  it.each([
    ['0 (reset)', 0],
    ['4 (out of range)', 4],
    ['-1', -1],
    ['2.5 (not an integer)', 2.5],
    ["'2' (a string)", '2'],
    ['null', null],
  ])('answers not_started for a stored step of %s', (_label, step) => {
    expect(deriveOnboardingStatus({ completed: 0, step })).toEqual(NOT_STARTED);
  });

  it.each([
    ['0', 0],
    ['false', false],
    ["'1' (a string)", '1'],
  ])(
    'does not treat onboarding_completed %s as completed',
    (_label, completed) => {
      expect(deriveOnboardingStatus({ completed, step: 2 }).state).toBe(
        'in_progress'
      );
    }
  );

  it('returns a fresh object each time', () => {
    const first = deriveOnboardingStatus(null);
    first.step = 3;
    expect(deriveOnboardingStatus(null)).toEqual(NOT_STARTED);
  });
});

describe('readOnboardingStatus', () => {
  it('reads the admin user row with `all` and an explicit empty params list', async () => {
    const all = vi.fn().mockResolvedValue([{ completed: null, step: 2 }]);

    await expect(readOnboardingStatus({ all })).resolves.toEqual({
      state: 'in_progress',
      step: 2,
      completed: false,
    });
    expect(all).toHaveBeenCalledTimes(1);
    const [sql, params] = all.mock.calls[0];
    expect(sql).toContain("json_extract(properties, '$.onboarding_completed')");
    expect(sql).toContain("json_extract(properties, '$.onboarding_step')");
    expect(sql).toContain("json_extract(properties, '$.username') = 'admin'");
    expect(sql).toContain('is_current = 1');
    expect(params).toEqual([]);
  });

  it('answers not_started when there is no user row', async () => {
    const all = vi.fn().mockResolvedValue([]);
    await expect(readOnboardingStatus({ all })).resolves.toEqual(NOT_STARTED);
  });

  it('answers completed for a completed row', async () => {
    const all = vi.fn().mockResolvedValue([{ completed: 1, step: 2 }]);
    await expect(readOnboardingStatus({ all })).resolves.toEqual({
      state: 'completed',
      step: 3,
      completed: true,
    });
  });

  it('propagates a database error to the caller', async () => {
    const all = vi.fn().mockRejectedValue(new Error('no such table'));
    await expect(readOnboardingStatus({ all })).rejects.toThrow(
      'no such table'
    );
  });
});
