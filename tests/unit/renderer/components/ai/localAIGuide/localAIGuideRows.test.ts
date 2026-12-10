// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.9 — `deriveLocalAIGuideRows`: the EXPERIENCE "Local AI guide"
 * table, one status → three rows (or the statement), pure.
 */
import { describe, it, expect } from 'vitest';
import {
  deriveLocalAIGuideRows,
  localAIStatusKey,
} from '../../../../../../src/renderer/src/components/ai/localAIGuide/localAIGuideRows';
import type {
  LocalAIGuideRow,
  LocalAIGuideView,
} from '../../../../../../src/renderer/src/components/ai/localAIGuide/localAIGuideRows';
import type { LocalAIStatus } from '../../../../../../src/renderer/src/ipc/events/aiEvents';

const K = 'onboarding.localAi';
const DEFAULT = 'qwen3.5:4b-q4_K_M';
const ONLINE = { online: true, platform: 'darwin' };

function makeStatus(overrides: Partial<LocalAIStatus> = {}): LocalAIStatus {
  return {
    state: 'ready',
    model: DEFAULT,
    foundModel: null,
    ollamaVersion: '0.12.0',
    minVersion: '0.11.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}

function rowsOf(view: LocalAIGuideView): LocalAIGuideRow[] {
  if (view.kind !== 'rows') throw new Error('expected rows');
  return view.rows;
}

const states = (view: LocalAIGuideView) => rowsOf(view).map((r) => r.state);
const detailKeys = (row: LocalAIGuideRow) => row.details.map((d) => d.key);

describe('deriveLocalAIGuideRows (Story 91.9)', () => {
  it('null (first check): all Waiting, install says Checking, Check again shown', () => {
    const view = deriveLocalAIGuideRows(null, ONLINE);
    expect(states(view)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(detailKeys(rowsOf(view)[0])).toEqual([`${K}.rows.install.checking`]);
    expect(view).toMatchObject({ showCheckAgain: true });
  });

  it('not_installed: install In progress (ollama.com as text, no action); start and model Waiting', () => {
    const view = deriveLocalAIGuideRows(
      makeStatus({ state: 'not_installed' }),
      ONLINE
    );
    const [install, start, model] = rowsOf(view);
    expect(states(view)).toEqual(['inProgress', 'waiting', 'waiting']);
    expect(detailKeys(install)).toEqual([`${K}.rows.install.notInstalled`]);
    expect(install.action).toBeUndefined();
    expect(detailKeys(start)).toEqual([`${K}.rows.start.waitingInstall`]);
    expect(detailKeys(model)).toEqual([`${K}.rows.model.waitingStart`]);
  });

  it.each([
    ['darwin', 'darwin'],
    ['win32', 'win32'],
    ['linux', 'other'],
    ['', 'other'],
  ])(
    'not_running on %s: start Needs attention "Not running" with how to start it',
    (platform, variant) => {
      const view = deriveLocalAIGuideRows(
        makeStatus({ state: 'not_running' }),
        { online: true, platform }
      );
      const start = rowsOf(view)[1];
      expect(states(view)).toEqual(['done', 'needsAttention', 'waiting']);
      expect(start.chip?.key).toBe(`${K}.rows.start.notRunningChip`);
      expect(detailKeys(start)).toEqual([
        `${K}.rows.start.notRunning.${variant}`,
        `${K}.worksWithout`,
      ]);
    }
  );

  it('ollama_outdated: install Needs attention with the versions; start Done; model Waiting', () => {
    const view = deriveLocalAIGuideRows(
      makeStatus({
        state: 'ollama_outdated',
        ollamaVersion: '0.3.1',
        minVersion: '0.11.0',
      }),
      ONLINE
    );
    const [install, , model] = rowsOf(view);
    expect(states(view)).toEqual(['needsAttention', 'done', 'waiting']);
    expect(install.details[0]).toEqual({
      key: `${K}.rows.install.outdated`,
      values: { version: '0.3.1', minVersion: '0.11.0' },
    });
    expect(detailKeys(install)[1]).toBe(`${K}.worksWithout`);
    expect(detailKeys(model)).toEqual([`${K}.rows.model.waitingUpdate`]);
  });

  it('ollama_outdated without a version still names the minimum', () => {
    const view = deriveLocalAIGuideRows(
      makeStatus({ state: 'ollama_outdated', ollamaVersion: null }),
      ONLINE
    );
    expect(rowsOf(view)[0].details[0]).toEqual({
      key: `${K}.rows.install.outdatedUnknown`,
      values: { minVersion: '0.11.0' },
    });
  });

  it('model_missing: model In progress naming the tag (interpolated)', () => {
    const view = deriveLocalAIGuideRows(
      makeStatus({ state: 'model_missing' }),
      ONLINE
    );
    expect(states(view)).toEqual(['done', 'done', 'inProgress']);
    expect(rowsOf(view)[2].details).toEqual([
      { key: `${K}.rows.model.missing`, values: { model: DEFAULT } },
    ]);
  });

  it('other_model_available: model Needs attention naming both models; one action', () => {
    const view = deriveLocalAIGuideRows(
      makeStatus({ state: 'other_model_available', foundModel: 'llama3.2:3b' }),
      ONLINE
    );
    const model = rowsOf(view)[2];
    expect(states(view)).toEqual(['done', 'done', 'needsAttention']);
    expect(model.action).toBe('useThisModel');
    expect(model.details).toEqual([
      {
        key: `${K}.rows.model.other`,
        values: { model: DEFAULT, foundModel: 'llama3.2:3b' },
      },
    ]);
  });

  it('ready: all Done, the model row names the model in use, no Check again', () => {
    const view = deriveLocalAIGuideRows(
      makeStatus({ state: 'ready', model: 'llama3.2:3b' }),
      ONLINE
    );
    expect(states(view)).toEqual(['done', 'done', 'done']);
    expect(rowsOf(view)[2].details).toEqual([
      { key: `${K}.rows.model.using`, values: { model: 'llama3.2:3b' } },
    ]);
    expect(view).toMatchObject({ showCheckAgain: false });
  });

  it.each(['os_unsupported', 'below_memory_floor'] as const)(
    '%s: the localAiStatus sentence replaces the rows',
    (state) => {
      expect(deriveLocalAIGuideRows(makeStatus({ state }), ONLINE)).toEqual({
        kind: 'statement',
        statement: {
          key: `localAiStatus.sentence.${state}`,
          values: { model: DEFAULT, foundModel: '' },
        },
      });
    }
  );

  it('offline: only the not_installed install row and the model_missing model row add the internet line', () => {
    const offline = { online: false, platform: 'darwin' };
    const notInstalled = rowsOf(
      deriveLocalAIGuideRows(makeStatus({ state: 'not_installed' }), offline)
    );
    expect(detailKeys(notInstalled[0])).toContain(`${K}.needsInternet`);
    expect(detailKeys(notInstalled[1])).not.toContain(`${K}.needsInternet`);

    const missing = rowsOf(
      deriveLocalAIGuideRows(makeStatus({ state: 'model_missing' }), offline)
    );
    expect(detailKeys(missing[2])).toContain(`${K}.needsInternet`);

    for (const state of ['not_running', 'other_model_available'] as const) {
      const rows = rowsOf(
        deriveLocalAIGuideRows(makeStatus({ state }), offline)
      );
      for (const r of rows) {
        expect(detailKeys(r)).not.toContain(`${K}.needsInternet`);
      }
    }
  });

  it('localAIStatusKey changes with state, model and found model only', () => {
    const base = makeStatus({ state: 'model_missing' });
    expect(localAIStatusKey(null)).toBeNull();
    expect(localAIStatusKey(base)).toBe(
      localAIStatusKey({ ...base, checkedAt: 'later', ollamaVersion: '1.0' })
    );
    expect(localAIStatusKey(base)).not.toBe(
      localAIStatusKey({ ...base, model: 'other:tag' })
    );
    expect(localAIStatusKey(base)).not.toBe(
      localAIStatusKey({ ...base, foundModel: 'x:y' })
    );
  });
});
