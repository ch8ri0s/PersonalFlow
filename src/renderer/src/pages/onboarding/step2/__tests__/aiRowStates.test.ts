// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2's row derivation (Story 93.7): one case per I/O matrix row, plus
 * the footer rule (an unavailable row is not a result status).
 */
import { describe, it, expect } from 'vitest';
import type { LocalAIStatus } from '../../../../ipc/events/aiEvents';
import type { AssistantGuideOutcome } from '../../../../components/assistant/assistantGuideOutcome';
import type { AiChoiceSession } from '../aiChoiceSession';
import { deriveAiRows } from '../aiRowStates';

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

const PRIVACY = { key: 'onboarding.ai.privacy' };

describe('deriveAiRows', () => {
  it('fresh step 2: two idle rows, the privacy note on the assistant, no status', () => {
    const rows = deriveAiRows({
      session: session(),
      localAiStatus: status('not_installed'),
      grant: null,
    });
    expect(rows.assistant).toMatchObject({ state: 'idle', note: PRIVACY });
    expect(rows.assistant.status).toBeUndefined();
    expect(rows.localAi.state).toBe('idle');
    expect(rows.localAi.status).toBeUndefined();
    expect(rows.hasStatus).toBe(false);
  });

  it.each(['os_unsupported', 'below_memory_floor'] as const)(
    '%s: Ollama unavailable on first render with the reason note; Skip stays',
    (state) => {
      const rows = deriveAiRows({
        session: session(),
        localAiStatus: status(state),
        grant: null,
      });
      expect(rows.localAi).toMatchObject({
        state: 'unavailable',
        note: { key: `localAiStatus.sentence.${state}` },
        hasStatus: false,
      });
      expect(rows.hasStatus).toBe(false);
    }
  );

  it('a visit does not make an unavailable row count', () => {
    const rows = deriveAiRows({
      session: session({ localAi: { visited: true } }),
      localAiStatus: status('os_unsupported'),
      grant: null,
    });
    expect(rows.localAi.state).toBe('unavailable');
    expect(rows.hasStatus).toBe(false);
  });

  it.each([false, true])(
    'a null status reads idle, never unavailable (visited: %s)',
    (visited) => {
      const rows = deriveAiRows({
        session: session({ localAi: { visited } }),
        localAiStatus: null,
        grant: null,
      });
      expect(rows.localAi.state).toBe('idle');
      expect(rows.localAi.hasStatus).toBe(false);
    }
  );

  it('not visited: a ready status shows no result yet', () => {
    const rows = deriveAiRows({
      session: session(),
      localAiStatus: status('ready'),
      grant: null,
    });
    expect(rows.localAi.status).toBeUndefined();
    expect(rows.hasStatus).toBe(false);
  });

  it('back from local AI, ready: Done with the model in use; Continue', () => {
    const rows = deriveAiRows({
      session: session({ localAi: { visited: true } }),
      localAiStatus: status('ready', 'qwen3.5:9b-q4_K_M'),
      grant: null,
    });
    expect(rows.localAi).toMatchObject({
      state: 'done',
      status: {
        words: {
          key: 'localAiStatus.modelInUse',
          values: { model: 'qwen3.5:9b-q4_K_M' },
        },
      },
    });
    expect(rows.hasStatus).toBe(true);
  });

  it('back from local AI, not running: activatable with the In progress mark; Continue', () => {
    const rows = deriveAiRows({
      session: session({ localAi: { visited: true } }),
      localAiStatus: status('not_running'),
      grant: null,
    });
    expect(rows.localAi.state).toBe('idle');
    expect(rows.localAi.status).toMatchObject({
      mark: 'inProgress',
      words: { key: 'localAiStatus.sentence.not_running' },
    });
    expect(rows.hasStatus).toBe(true);
  });

  it('back from the assistant, connected: Done "Connected · {name}"; Continue', () => {
    const rows = deriveAiRows({
      session: session({ assistant: outcome() }),
      localAiStatus: null,
      grant: null,
    });
    expect(rows.assistant).toMatchObject({
      state: 'done',
      note: PRIVACY,
      status: {
        words: {
          key: 'onboarding.ai.connected',
          values: { name: 'Claude Desktop' },
        },
      },
    });
    expect(rows.hasStatus).toBe(true);
  });

  it.each(['revoked', 'none'] as const)(
    'connected, then the grant reads %s: the row is idle again, no status',
    (grant) => {
      const rows = deriveAiRows({
        session: session({ assistant: outcome() }),
        localAiStatus: null,
        grant,
      });
      expect(rows.assistant).toMatchObject({ state: 'idle', note: PRIVACY });
      expect(rows.assistant.status).toBeUndefined();
      expect(rows.hasStatus).toBe(false);
    }
  );

  it.each([null, 'enabled'] as const)(
    'connected with the grant %s keeps Connected',
    (grant) => {
      const rows = deriveAiRows({
        session: session({ assistant: outcome() }),
        localAiStatus: null,
        grant,
      });
      expect(rows.assistant.state).toBe('done');
      expect(rows.hasStatus).toBe(true);
    }
  );

  it('connected with skills failed, then revoked: idle', () => {
    const rows = deriveAiRows({
      session: session({ assistant: outcome({ skillsFailed: true }) }),
      localAiStatus: null,
      grant: 'revoked',
    });
    expect(rows.assistant.state).toBe('idle');
    expect(rows.hasStatus).toBe(false);
  });

  it('skills failed: Needs attention "Connected; skills not added"', () => {
    const rows = deriveAiRows({
      session: session({ assistant: outcome({ skillsFailed: true }) }),
      localAiStatus: null,
      grant: null,
    });
    expect(rows.assistant.status).toMatchObject({
      mark: 'needsAttention',
      words: { key: 'onboarding.ai.skillsNotAdded' },
    });
    expect(rows.hasStatus).toBe(true);
  });

  it.each([
    [null, 'notConnectedYet', 'onboarding.ai.notConnectedYet', false],
    ['none', 'notConnectedYet', 'onboarding.ai.notConnectedYet', false],
    ['revoked', 'notConnectedYet', 'onboarding.ai.notConnectedYet', false],
    ['pending', 'needsYourApproval', 'onboarding.ai.needsApproval', true],
    ['enabled', 'done', 'onboarding.ai.connected', false],
  ] as const)(
    'hand setup, grant %s → %s',
    (grant, state, wordsKey, approve) => {
      const rows = deriveAiRows({
        session: session({
          assistant: outcome({ kind: 'handSetup', hostId: 'other-assistant' }),
        }),
        localAiStatus: null,
        grant,
      });
      expect(rows.assistant.state).toBe(state);
      expect(rows.assistant.status?.words.key).toBe(wordsKey);
      expect(rows.assistant.approve).toBe(approve);
      expect(rows.hasStatus).toBe(true);
    }
  );

  it('registration failed: the assistant row is idle and does not count', () => {
    const rows = deriveAiRows({
      session: session({ assistant: outcome({ kind: 'failed' }) }),
      localAiStatus: null,
      grant: null,
    });
    expect(rows.assistant).toMatchObject({ state: 'idle', note: PRIVACY });
    expect(rows.hasStatus).toBe(false);
  });
});
