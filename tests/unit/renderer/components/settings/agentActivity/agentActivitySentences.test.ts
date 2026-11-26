// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.6 — every agent call reads as a full sentence in en and fr: one
 * key per tool (succeeded), one reason phrase per reason (refused), one
 * generic failed key; a coalesced row names how many calls it stands for.
 * No key may be missing in either locale.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import i18next, { type i18n as I18n } from 'i18next';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../../src/renderer/src/i18n/locales/fr.json';
import {
  COUNTED_TOOLS,
  agentActivitySentence,
} from '../../../../../../src/renderer/src/components/settings/agentActivity/agentActivitySentences';
import { AGENT_ACTIVITY_TOOL_NAMES } from '../../../../../../src/shared/agentSurface/agentActivity';
import { AGENT_CALL_REASONS } from '../../../../../../src/shared/agentSurface/agentCallAudit';
import { ASSISTANT_HOST_IDS } from '../../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type { AgentActivityEntry } from '../../../../../../src/renderer/src/ipc/operations';

const LOCALES = { en, fr } as const;
/** `tool_error` and `internal_error` only ever end a call as `failed`, which
 * reads through the one generic key, so they have no refusal phrase. */
const FAILURE_ONLY_REASONS = ['tool_error', 'internal_error'];
const REFUSAL_REASONS = AGENT_CALL_REASONS.filter(
  (reason) => !FAILURE_ONLY_REASONS.includes(reason)
);
const instances: Record<string, I18n> = {};
const missing: string[] = [];

function entry(overrides: Partial<AgentActivityEntry>): AgentActivityEntry {
  return {
    id: 'a-1',
    at: '2026-11-25T10:00:00.000Z',
    hostId: 'claude-code',
    sessionId: 's',
    tool: 'find-contacts',
    outcome: 'succeeded',
    reason: null,
    entityIdsReturned: [],
    coalesced: null,
    ...overrides,
  };
}

function translators(lng: string) {
  const instance = instances[lng];
  const t = (key: string, params?: Record<string, unknown>) =>
    instance.t(key, params) as string;
  const tSettings = (key: string, params?: Record<string, unknown>) =>
    t(`settings.${key}`, params);
  return { t, tSettings };
}

function looksComplete(sentence: string): void {
  expect(sentence).not.toMatch(/agentActivity\.|settings\.|\{\{|\}\}/);
  expect(sentence.trim().length).toBeGreaterThan(5);
}

beforeAll(async () => {
  for (const [lng, resources] of Object.entries(LOCALES)) {
    const instance = i18next.createInstance();
    await instance.init({
      lng,
      fallbackLng: false,
      resources: { [lng]: { translation: resources } },
      interpolation: { escapeValue: false },
      saveMissing: true,
      missingKeyHandler: (_lngs, _ns, key) => missing.push(`${lng}:${key}`),
    });
    instances[lng] = instance;
  }
});

describe.each(Object.keys(LOCALES))('agent activity sentences (%s)', (lng) => {
  it('every tool succeeded, with counts where they apply', () => {
    const { t, tSettings } = translators(lng);
    for (const tool of AGENT_ACTIVITY_TOOL_NAMES) {
      for (const count of [1, 12]) {
        const sentence = agentActivitySentence(
          entry({
            tool,
            entityIdsReturned: Array.from(
              { length: count },
              (_, i) => `id-${i}`
            ),
          }),
          t,
          tSettings
        );
        looksComplete(sentence);
        if (COUNTED_TOOLS.has(tool)) expect(sentence).toContain(String(count));
      }
    }
    looksComplete(agentActivitySentence(entry({ tool: null }), t, tSettings));
    expect(missing.filter((key) => key.startsWith(`${lng}:`))).toEqual([]);
  });

  it('failure-only reasons have no refusal phrase', () => {
    const reasons = LOCALES[lng as keyof typeof LOCALES].agentActivity.reasons;
    for (const reason of FAILURE_ONLY_REASONS) {
      expect(Object.hasOwn(reasons, reason)).toBe(false);
    }
  });

  it('every refusal reason, single and coalesced; the generic failure', () => {
    const { t, tSettings } = translators(lng);
    const reasons = LOCALES[lng as keyof typeof LOCALES].agentActivity.reasons;
    for (const reason of REFUSAL_REASONS) {
      // A reason phrase of its own, not the "unknown" fallback.
      expect(Object.hasOwn(reasons, reason), `${lng}: ${reason}`).toBe(true);
      looksComplete(
        agentActivitySentence(
          entry({ outcome: 'refused', reason }),
          t,
          tSettings
        )
      );
      const coalesced = agentActivitySentence(
        entry({
          outcome: 'refused',
          reason,
          tool: null,
          sessionId: null,
          coalesced: 7,
        }),
        t,
        tSettings
      );
      looksComplete(coalesced);
      expect(coalesced).toContain('7');
    }
    looksComplete(
      agentActivitySentence(
        entry({ outcome: 'failed', reason: 'internal_error' }),
        t,
        tSettings
      )
    );
    expect(missing.filter((key) => key.startsWith(`${lng}:`))).toEqual([]);
  });

  it('every host is named from the host label map', () => {
    const { t, tSettings } = translators(lng);
    for (const hostId of ASSISTANT_HOST_IDS) {
      const sentence = agentActivitySentence(entry({ hostId }), t, tSettings);
      expect(sentence).toContain(
        tSettings(`integrations.mcp.hosts.hostLabels.${hostId}`)
      );
    }
  });
});

describe('agent activity sentences (examples)', () => {
  it('reads like the spec examples in English', () => {
    const { t, tSettings } = translators('en');
    expect(
      agentActivitySentence(
        entry({
          entityIdsReturned: Array.from({ length: 12 }, (_, i) => `id-${i}`),
        }),
        t,
        tSettings
      )
    ).toBe('Claude Code read 12 contacts matching a search.');
    expect(
      agentActivitySentence(
        entry({ hostId: 'codex-cli', outcome: 'refused', reason: 'TOOL_OFF' }),
        t,
        tSettings
      )
    ).toBe('Codex CLI was refused: this tool is off.');
    expect(
      agentActivitySentence(
        entry({
          hostId: 'cursor',
          outcome: 'refused',
          reason: 'RATE_LIMITED',
          coalesced: 7,
        }),
        t,
        tSettings
      )
    ).toBe('Cursor was refused 7 times: it made too many calls.');
  });

  it('en and fr define the same agentActivity keys', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
        : [prefix.slice(0, -1)];
    expect(keys(fr.agentActivity).sort()).toEqual(
      keys(en.agentActivity).sort()
    );
    expect(fr.settings.tabs.agentActivity).toBeTruthy();
    expect(fr.settings.items.agentActivity.title).toBeTruthy();
  });
});
