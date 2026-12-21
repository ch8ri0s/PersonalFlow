// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 3's tile derivation (Story 93.9): one case per I/O matrix row, the
 * hidden-source wording (FR-L6), the announce identity and the privacy line.
 */
import { describe, it, expect } from 'vitest';
import type { LocalAIStatus } from '../../../../ipc/events/aiEvents';
import type { AssistantGuideOutcome } from '../../../../components/assistant/assistantGuideOutcome';
import type { AiChoiceSession } from '../../step2/aiChoiceSession';
import type { WayInStates } from '../../step1/waysInSession';
import {
  deriveAssistantTile,
  deriveContactsTile,
  deriveLocalAiTile,
  privacyKey,
  type AssistantTileInput,
  type ContactsTileInput,
} from '../summaryTiles';

const S = 'onboarding.summary';

const status = (
  state: LocalAIStatus['state'],
  model = 'qwen3.5:4b-q4_K_M'
): LocalAIStatus => ({
  state,
  model,
  foundModel: null,
  ollamaVersion: '0.12.0',
  minVersion: '0.11.0',
  totalMemoryGb: 16,
  memoryFloorGb: 8,
  baseUrl: 'http://127.0.0.1:11434',
  hostOverrideIgnored: null,
  checkedAt: '2026-12-11T10:00:00.000Z',
});

const outcome = (
  overrides: Partial<AssistantGuideOutcome> = {}
): AssistantGuideOutcome => ({
  kind: 'connected',
  hostId: 'claude-desktop',
  name: 'Claude Desktop',
  skillsFailed: false,
  sharesWithCodex: false,
  untested: false,
  ...overrides,
});

const session = (
  overrides: Partial<AiChoiceSession> = {}
): AiChoiceSession => ({
  localAi: { visited: false },
  assistant: null,
  ...overrides,
});

const IDLE_WAYS: WayInStates = {
  appleContacts: { state: 'idle' },
  importFile: { state: 'idle' },
  createContact: { state: 'idle' },
};

const contacts = (overrides: Partial<ContactsTileInput> = {}) =>
  deriveContactsTile({
    count: 0,
    applePhase: 'idle',
    wayStates: IDLE_WAYS,
    isHidden: () => false,
    ...overrides,
  });

const assistant = (overrides: Partial<AssistantTileInput> = {}) =>
  deriveAssistantTile({
    session: session(),
    grant: null,
    enabledHost: null,
    enabledHostRead: true,
    ...overrides,
  });

describe('deriveContactsTile', () => {
  it('all skipped: Not set up, no button', () => {
    const tile = contacts();
    expect(tile.status).toEqual({
      mark: 'notAvailable',
      words: { key: `${S}.status.notSetUp` },
    });
    expect(tile.title.key).toBe(`${S}.contacts.noneTitle`);
    expect(tile.button).toBeUndefined();
    expect(tile.announceKey).toBe('contacts:notSetUp');
  });

  it('Apple import: Done, the stored count, from Apple Contacts', () => {
    const tile = contacts({ count: 512, applePhase: 'done' });
    expect(tile.status?.mark).toBe('done');
    expect(tile.status?.words.key).toBe(`${S}.status.done`);
    expect(tile.title).toEqual({
      key: `${S}.contacts.count`,
      values: { count: 512 },
    });
    expect(tile.detail?.key).toBe(`${S}.contacts.from.appleContacts`);
    expect(tile.button).toBeUndefined();
  });

  it('several ways: the generic "more than one way" detail', () => {
    const tile = contacts({
      count: 30,
      applePhase: 'done',
      wayStates: { ...IDLE_WAYS, importFile: { state: 'done' } },
    });
    expect(tile.detail?.key).toBe(`${S}.contacts.several`);
  });

  it('a file import alone is named by its own sentence', () => {
    const tile = contacts({
      count: 3,
      wayStates: { ...IDLE_WAYS, importFile: { state: 'done' } },
    });
    expect(tile.detail?.key).toBe(`${S}.contacts.from.importFile`);
  });

  it('relaunched step 3: Done with the generic stored detail', () => {
    const tile = contacts({ count: 40 });
    expect(tile.status?.mark).toBe('done');
    expect(tile.title.values).toEqual({ count: 40 });
    expect(tile.detail?.key).toBe(`${S}.contacts.stored`);
  });

  it('a hidden source is never named (FR-L6)', () => {
    const tile = contacts({
      count: 512,
      applePhase: 'done',
      isHidden: (source) => source === 'apple-contacts',
    });
    expect(tile.detail?.key).toBe(`${S}.contacts.stored`);
    const syncing = contacts({
      count: 12,
      applePhase: 'syncing',
      isHidden: (source) => source === 'apple-contacts',
    });
    expect(syncing.detail?.key).toBe(`${S}.contacts.adding`);
  });

  it('Apple still syncing: In progress with the live count, one identity across ticks', () => {
    const first = contacts({ count: 100, applePhase: 'syncing' });
    const later = contacts({ count: 300, applePhase: 'syncing' });
    expect(first.status?.mark).toBe('inProgress');
    expect(first.title.values).toEqual({ count: 100 });
    expect(later.title.values).toEqual({ count: 300 });
    expect(first.detail?.key).toBe(`${S}.contacts.appleSyncing`);
    expect(first.announceKey).toBe(later.announceKey);
    const done = contacts({ count: 512, applePhase: 'done' });
    expect(done.announceKey).not.toBe(first.announceKey);
  });

  it('Apple failed: Done or Not set up by the stored count', () => {
    expect(contacts({ count: 7, applePhase: 'failed' }).status?.mark).toBe(
      'done'
    );
    expect(contacts({ count: 7, applePhase: 'failed' }).detail?.key).toBe(
      `${S}.contacts.stored`
    );
    expect(contacts({ count: 0, applePhase: 'failed' }).status?.mark).toBe(
      'notAvailable'
    );
  });

  it('a count not read yet: no mark, no announce identity', () => {
    const tile = contacts({ count: null });
    expect(tile.status).toBeUndefined();
    expect(tile.announceKey).toBeNull();
  });
});

describe('deriveAssistantTile', () => {
  it('all skipped: Not set up + "Connect an assistant"', () => {
    const tile = assistant();
    expect(tile.status?.mark).toBe('notAvailable');
    expect(tile.status?.words.key).toBe(`${S}.status.notSetUp`);
    expect(tile.button).toBe('connectAssistant');
    expect(tile.connectedName).toBeUndefined();
  });

  it('relaunched (no session): an enabled host shows Connected with its name', () => {
    const tile = assistant({
      enabledHost: { hostId: 'claude-desktop', name: 'Claude' },
    });
    expect(tile.status?.words.key).toBe(`${S}.status.connected`);
    expect(tile.status?.mark).toBe('done');
    expect(tile.detail).toEqual({
      key: `${S}.assistant.askIn`,
      values: { name: 'Claude' },
    });
    expect(tile.connectedName).toBe('Claude');
    expect(tile.button).toBeUndefined();
  });

  it('the fallback not read yet has no announce identity', () => {
    expect(assistant({ enabledHostRead: false }).announceKey).toBeNull();
  });

  it('connected: Connected, ask in that assistant', () => {
    const tile = assistant({
      session: session({ assistant: outcome() }),
      grant: 'enabled',
    });
    expect(tile.status?.words.key).toBe(`${S}.status.connected`);
    expect(tile.detail?.values).toEqual({ name: 'Claude Desktop' });
    expect(tile.connectedName).toBe('Claude Desktop');
  });

  it.each(['revoked', 'none'] as const)(
    'connected, then grant %s: Not set up',
    (grant) => {
      const tile = assistant({
        session: session({ assistant: outcome() }),
        grant,
      });
      expect(tile.status?.words.key).toBe(`${S}.status.notSetUp`);
      expect(tile.connectedName).toBeUndefined();
    }
  );

  it('connected, then revoked, with another assistant enabled: that one shows Connected', () => {
    const tile = assistant({
      session: session({ assistant: outcome() }),
      grant: 'revoked',
      enabledHost: { hostId: 'cursor', name: 'Cursor' },
    });
    expect(tile.status?.words.key).toBe(`${S}.status.connected`);
    expect(tile.connectedName).toBe('Cursor');
  });

  it('skills failed: Needs attention, "Connected; skills not added", Connect button', () => {
    const tile = assistant({
      session: session({ assistant: outcome({ skillsFailed: true }) }),
      grant: 'enabled',
    });
    expect(tile.status).toEqual({
      mark: 'needsAttention',
      words: { key: `${S}.status.needsAttention` },
    });
    expect(tile.detail?.key).toBe(`${S}.assistant.skillsNotAdded`);
    expect(tile.button).toBe('connectAssistant');
    expect(tile.connectedName).toBe('Claude Desktop');
  });

  it('a failed connect: Not set up, or an assistant enabled before', () => {
    const failed = session({ assistant: outcome({ kind: 'failed' }) });
    const tile = assistant({ session: failed });
    expect(tile.status?.words.key).toBe(`${S}.status.notSetUp`);
    expect(tile.button).toBe('connectAssistant');
    const earlier = assistant({
      session: failed,
      enabledHost: { hostId: 'claude-desktop', name: 'Claude' },
    });
    expect(earlier.status?.words.key).toBe(`${S}.status.connected`);
    expect(privacyKey(earlier)).toEqual({
      key: `${S}.privacyConnected`,
      values: { name: 'Claude' },
    });
  });

  it('hand setup ignored in Settings (revoked): Not set up, or an assistant enabled before', () => {
    const hand = session({
      assistant: outcome({
        kind: 'handSetup',
        hostId: 'cursor',
        name: 'Cursor',
      }),
    });
    const revoked = assistant({ session: hand, grant: 'revoked' });
    expect(revoked.status?.words.key).toBe(`${S}.status.notSetUp`);
    expect(revoked.detail?.key).not.toBe(`${S}.notConnectedHint`);
    expect(revoked.button).toBe('connectAssistant');
    const earlier = assistant({
      session: hand,
      grant: 'revoked',
      enabledHost: { hostId: 'claude-desktop', name: 'Claude' },
    });
    expect(earlier.status?.words.key).toBe(`${S}.status.connected`);
    expect(earlier.connectedName).toBe('Claude');
  });

  it('a switch between connected assistants changes the announce identity', () => {
    const claude = assistant({
      enabledHost: { hostId: 'claude-desktop', name: 'Claude' },
    });
    const cursor = assistant({
      enabledHost: { hostId: 'cursor', name: 'Cursor' },
    });
    expect(claude.announceKey).not.toBeNull();
    expect(claude.announceKey).not.toBe(cursor.announceKey);
  });

  it('hand setup: Not connected yet → Needs your approval + Approve → Connected', () => {
    const hand = session({
      assistant: outcome({
        kind: 'handSetup',
        hostId: 'cursor',
        name: 'Cursor',
      }),
    });
    const unread = assistant({ session: hand, grant: null });
    expect(unread.status?.words.key).toBe(`${S}.notConnectedYet`);
    expect(unread.announceKey).toBeNull();

    const none = assistant({ session: hand, grant: 'none' });
    expect(none.status).toEqual({
      mark: 'needsAttention',
      words: { key: `${S}.notConnectedYet` },
    });
    expect(none.detail?.key).toBe(`${S}.notConnectedHint`);
    expect(none.button).toBeUndefined();

    const pending = assistant({ session: hand, grant: 'pending' });
    expect(pending.status?.words.key).toBe(`${S}.needsApproval`);
    expect(pending.button).toBe('approve');

    const enabled = assistant({ session: hand, grant: 'enabled' });
    expect(enabled.status?.words.key).toBe(`${S}.status.connected`);
    expect(enabled.connectedName).toBe('Cursor');

    const keys = new Set([
      none.announceKey,
      pending.announceKey,
      enabled.announceKey,
    ]);
    expect(keys.size).toBe(3);
  });
});

describe('deriveLocalAiTile', () => {
  it('all skipped: Not set up + "Set up local AI"', () => {
    const tile = deriveLocalAiTile({
      session: session(),
      status: status('not_installed'),
    });
    expect(tile.status?.words.key).toBe(`${S}.status.notSetUp`);
    expect(tile.button).toBe('setUpLocalAi');
  });

  it.each([true, false])(
    'ready (guide visited: %s): Ready, the model, ask in chat',
    (visited) => {
      const tile = deriveLocalAiTile({
        session: session({ localAi: { visited } }),
        status: status('ready', 'qwen3.5:9b-q4_K_M'),
      });
      expect(tile.status).toEqual({
        mark: 'done',
        words: { key: `${S}.status.ready` },
      });
      expect(tile.detail).toEqual({
        key: `${S}.localAi.readyDetail`,
        values: { model: 'qwen3.5:9b-q4_K_M' },
      });
      expect(tile.button).toBeUndefined();
    }
  );

  it('started, not running: In progress + the shared sentence + the button', () => {
    const tile = deriveLocalAiTile({
      session: session({ localAi: { visited: true } }),
      status: status('not_running'),
    });
    expect(tile.status?.mark).toBe('inProgress');
    expect(tile.detail?.key).toBe('localAiStatus.sentence.not_running');
    expect(tile.button).toBe('setUpLocalAi');
  });

  it('a null status: Not set up, no announce identity', () => {
    const tile = deriveLocalAiTile({
      session: session({ localAi: { visited: true } }),
      status: null,
    });
    expect(tile.status?.words.key).toBe(`${S}.status.notSetUp`);
    expect(tile.button).toBe('setUpLocalAi');
    expect(tile.announceKey).toBeNull();
  });

  it.each(['os_unsupported', 'below_memory_floor'] as const)(
    '%s: Not available with the reason, no button',
    (state) => {
      const tile = deriveLocalAiTile({
        session: session(),
        status: status(state),
      });
      expect(tile.status).toEqual({
        mark: 'notAvailable',
        words: { key: `${S}.status.notAvailable` },
      });
      expect(tile.detail?.key).toBe(`localAiStatus.sentence.${state}`);
      expect(tile.button).toBeUndefined();
    }
  );
});

describe('privacyKey', () => {
  it('names a Connected assistant, or else any enabled one', () => {
    expect(privacyKey(assistant())).toEqual({ key: `${S}.privacy` });
    expect(
      privacyKey(
        assistant({ enabledHost: { hostId: 'claude-desktop', name: 'Claude' } })
      )
    ).toEqual({ key: `${S}.privacyConnected`, values: { name: 'Claude' } });
    const hand = session({
      assistant: outcome({
        kind: 'handSetup',
        hostId: 'cursor',
        name: 'Cursor',
      }),
    });
    expect(privacyKey(assistant({ session: hand, grant: 'pending' }))).toEqual({
      key: `${S}.privacy`,
    });
    // A hand setup still waiting never hides an assistant that can read.
    const enabledHost = { hostId: 'claude-desktop', name: 'Claude' };
    expect(
      privacyKey(
        assistant({ session: hand, grant: 'pending', enabledHost }),
        enabledHost
      )
    ).toEqual({ key: `${S}.privacyConnected`, values: { name: 'Claude' } });
  });
});
