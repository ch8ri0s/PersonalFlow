// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant picker's pure derivation (Story 92.4): the I/O matrix of the
 * spec — status precedence, untested flag, route and "needs" key.
 */
import { describe, it, expect } from 'vitest';
import {
  OTHER_ASSISTANT_ID,
  assistantNeedsKey,
  deriveAssistantEntries,
  hasNotTestedNote,
  type AssistantGrantLike,
} from '../../../../src/renderer/src/components/assistant/assistantEntries';
import type { AssistantPickerRow } from '../../../../src/renderer/src/ipc/operations';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

function row(
  hostId: AssistantPickerRow['host_id'],
  labelHostId: AssistantPickerRow['label_host_id'],
  overrides: Partial<AssistantPickerRow> = {}
): AssistantPickerRow {
  return {
    host_id: hostId,
    label_host_id: labelHostId,
    verification: 'verified',
    registration: 'self',
    entry_present: null,
    ...overrides,
  };
}

const darwinRows = [
  row('claude-desktop', 'claude-desktop'),
  row('codex-cli', 'chatgpt-desktop'),
];
const win32Rows = darwinRows.map((r) => ({
  ...r,
  verification: 'not-verified' as const,
}));

const grant = (hostId: string, state: string): AssistantGrantLike => ({
  hostId,
  state,
});

/** Resolve a dotted key in a locale file. */
function lookup(locale: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      locale
    );
}

describe('deriveAssistantEntries', () => {
  it('macOS, no grants: both named Supported, Other last and Not verified', () => {
    const entries = deriveAssistantEntries({ rows: darwinRows, grants: [] });
    expect(entries.map((e) => [e.id, e.status, e.untested, e.route])).toEqual([
      ['claude-desktop', 'supported', false, 'confirm'],
      ['codex-cli', 'supported', false, 'confirm'],
      [OTHER_ASSISTANT_ID, 'notVerified', true, 'copyableSetup'],
    ]);
    expect(entries[1].labelHostId).toBe('chatgpt-desktop');
    expect(entries[2].isOther).toBe(true);
  });

  it('Windows: both named Not verified, untested, still routed to confirm', () => {
    const entries = deriveAssistantEntries({ rows: win32Rows, grants: [] });
    expect(entries.map((e) => [e.status, e.untested, e.route])).toEqual([
      ['notVerified', true, 'confirm'],
      ['notVerified', true, 'confirm'],
      ['notVerified', true, 'copyableSetup'],
    ]);
  });

  it('an enabled codex-cli grant makes the ChatGPT desktop app Connected → result', () => {
    const entries = deriveAssistantEntries({
      rows: darwinRows,
      grants: [grant('codex-cli', 'enabled')],
    });
    expect(entries[1]).toMatchObject({ status: 'connected', route: 'result' });
    expect(entries[0].status).toBe('supported');
  });

  it.each(['pending', 'revoked', 'none'])(
    'a %s grant is not Connected',
    (state) => {
      const entries = deriveAssistantEntries({
        rows: darwinRows,
        grants: [grant('codex-cli', state)],
      });
      expect(entries[1].status).toBe('supported');
    }
  );

  it('a grant on the label id (chatgpt-desktop) does not connect the row', () => {
    const entries = deriveAssistantEntries({
      rows: darwinRows,
      grants: [grant('chatgpt-desktop', 'enabled')],
    });
    expect(entries[1].status).toBe('supported');
  });

  it('Connected needs entry_present !== false (null counts, D2)', () => {
    const grants = [grant('claude-desktop', 'enabled')];
    const absent = deriveAssistantEntries({
      rows: [row('claude-desktop', 'claude-desktop', { entry_present: false })],
      grants,
    });
    const present = deriveAssistantEntries({
      rows: [row('claude-desktop', 'claude-desktop', { entry_present: true })],
      grants,
    });
    expect(absent[0].status).toBe('supported');
    expect(present[0].status).toBe('connected');
  });

  it('Connected wins over Manual setup and Not verified', () => {
    const entries = deriveAssistantEntries({
      rows: [
        row('codex-cli', 'chatgpt-desktop', {
          registration: 'manual',
          verification: 'not-verified',
        }),
      ],
      grants: [grant('codex-cli', 'enabled')],
    });
    expect(entries[0]).toMatchObject({ status: 'connected', route: 'result' });
    // A Connected entry carries no "not tested" note.
    expect(entries[0].untested).toBe(true);
    expect(hasNotTestedNote(entries[0])).toBe(false);
  });

  it('fixture row manual + not-verified: Manual setup wins, note kept, copyable setup (D3)', () => {
    const entries = deriveAssistantEntries({
      rows: [
        row('codex-cli', 'chatgpt-desktop', {
          registration: 'manual',
          verification: 'not-verified',
        }),
      ],
      grants: [],
    });
    expect(entries[0]).toMatchObject({
      status: 'manualSetup',
      untested: true,
      isManual: true,
      route: 'copyableSetup',
    });
    expect(hasNotTestedNote(entries[0])).toBe(true);
  });

  it('Linux ([] rows): only Other', () => {
    const entries = deriveAssistantEntries({ rows: [], grants: [] });
    expect(entries.map((e) => e.id)).toEqual([OTHER_ASSISTANT_ID]);
    expect(hasNotTestedNote(entries[0])).toBe(true);
  });
});

describe('assistantNeedsKey', () => {
  const [claude, chatgpt, other] = deriveAssistantEntries({
    rows: darwinRows,
    grants: [],
  });

  it('picks platform wording per entry', () => {
    expect(assistantNeedsKey(claude, 'darwin')).toBe(
      'onboarding.assistant.needs.claudeDesktop.mac'
    );
    expect(assistantNeedsKey(chatgpt, 'win32')).toBe(
      'onboarding.assistant.needs.chatgptDesktop.windows'
    );
    expect(assistantNeedsKey(other, 'darwin')).toBe(
      'onboarding.assistant.needs.other'
    );
    expect(assistantNeedsKey(claude, 'linux')).toBe(
      'onboarding.assistant.needs.generic'
    );
  });

  it('the ChatGPT macOS line says the Free plan works; Windows states no plan', () => {
    const mac = lookup(en, assistantNeedsKey(chatgpt, 'darwin'));
    const win = lookup(en, assistantNeedsKey(chatgpt, 'win32'));
    expect(mac).toMatch(/Free plan/);
    expect(win).toEqual(expect.any(String));
    expect(win).not.toMatch(/plan/i);
    expect(lookup(fr, assistantNeedsKey(chatgpt, 'darwin'))).toMatch(
      /offre gratuite/
    );
    expect(lookup(fr, assistantNeedsKey(chatgpt, 'win32'))).not.toMatch(
      /offre|forfait|abonnement/i
    );
  });

  it('every key it can return exists in en and fr', () => {
    const keys = [claude, chatgpt, other].flatMap((entry) =>
      ['darwin', 'win32', 'linux'].map((p) => assistantNeedsKey(entry, p))
    );
    for (const key of keys) {
      expect(lookup(en, key), key).toEqual(expect.any(String));
      expect(lookup(fr, key), key).toEqual(expect.any(String));
    }
  });
});
