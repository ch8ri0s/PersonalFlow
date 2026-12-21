// SPDX-License-Identifier: EUPL-1.2
/**
 * The graph pane's helpers (Story 93.8): one case per I/O matrix row. Nodes
 * come from the outcome (not step 2's row state); every drawn helper also has
 * a caption sentence; a helper being set up has a sentence and no node.
 */
import { describe, it, expect } from 'vitest';
import type { LocalAIStatus } from '../../../../ipc/events/aiEvents';
import type { AssistantGuideOutcome } from '../../../../components/assistant/assistantGuideOutcome';
import type { HostGrantState } from '../../../../components/assistant/useHostGrantState';
import type { AiChoiceSession } from '../aiChoiceSession';
import { deriveGraphHelpers } from '../graphHelpers';

const status = (state: LocalAIStatus['state']): LocalAIStatus => ({
  state,
  model: 'qwen3.5:4b-q4_K_M',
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

const derive = ({
  assistant = null,
  visited = false,
  localAiStatus = null,
  grant = null,
}: {
  assistant?: AssistantGuideOutcome | null;
  visited?: boolean;
  localAiStatus?: LocalAIStatus | null;
  grant?: HostGrantState | null;
}) => {
  const session: AiChoiceSession = { localAi: { visited }, assistant };
  return deriveGraphHelpers({ session, localAiStatus, grant });
};

const NAME = { name: 'Claude Desktop' };
const ASSISTANT_NODE = {
  id: 'assistant',
  name: { key: 'onboarding.graph.helperAssistantName', values: NAME },
};
const OLLAMA_NODE = {
  id: 'localAi',
  name: { key: 'onboarding.graph.helperOllama' },
};
const CONNECTED = {
  id: 'assistant',
  text: { key: 'onboarding.graph.helperConnected', values: NAME },
};
const MODEL_IN_USE_TEXT = {
  key: 'localAiStatus.modelInUse',
  values: { model: 'qwen3.5:4b-q4_K_M' },
};
const MODEL_IN_USE = { id: 'localAi', text: MODEL_IN_USE_TEXT };

describe('deriveGraphHelpers', () => {
  it('nothing chosen: no node, no sentence', () => {
    expect(derive({ localAiStatus: status('not_installed') })).toEqual({
      nodes: [],
      sentences: [],
    });
  });

  it('assistant worked: a node with the full name, joined sentence "{name} is connected."', () => {
    expect(derive({ assistant: outcome(), grant: 'enabled' })).toEqual({
      nodes: [ASSISTANT_NODE],
      sentences: [CONNECTED],
    });
  });

  it('a grant not read yet keeps a connected assistant drawn', () => {
    expect(derive({ assistant: outcome() }).nodes).toEqual([ASSISTANT_NODE]);
  });

  it('skills failed: still drawn', () => {
    expect(
      derive({ assistant: outcome({ skillsFailed: true }) }).nodes
    ).toEqual([ASSISTANT_NODE]);
  });

  it.each(['revoked', 'none'] as const)(
    'connected then %s: no node, no sentence',
    (grant) => {
      expect(derive({ assistant: outcome(), grant })).toEqual({
        nodes: [],
        sentences: [],
      });
    }
  );

  it('hand setup waiting: no node; "{name} needs your approval."', () => {
    expect(
      derive({ assistant: outcome({ kind: 'handSetup' }), grant: 'pending' })
    ).toEqual({
      nodes: [],
      sentences: [
        {
          id: 'assistant',
          text: { key: 'onboarding.graph.helperNeedsApproval', values: NAME },
        },
      ],
    });
  });

  it.each([null, 'none', 'revoked'] as const)(
    'hand setup with grant %s: no node; "{name} is not connected yet."',
    (grant) => {
      expect(
        derive({ assistant: outcome({ kind: 'handSetup' }), grant })
      ).toEqual({
        nodes: [],
        sentences: [
          {
            id: 'assistant',
            text: {
              key: 'onboarding.graph.helperNotConnectedYet',
              values: NAME,
            },
          },
        ],
      });
    }
  );

  it('hand setup approved: drawn', () => {
    expect(
      derive({ assistant: outcome({ kind: 'handSetup' }), grant: 'enabled' })
    ).toEqual({ nodes: [ASSISTANT_NODE], sentences: [CONNECTED] });
  });

  it('a failed registration adds nothing', () => {
    expect(
      derive({ assistant: outcome({ kind: 'failed' }), grant: 'enabled' })
    ).toEqual({ nodes: [], sentences: [] });
  });

  it('Ollama in progress: no node; the shared not_running sentence', () => {
    const helpers = derive({
      visited: true,
      localAiStatus: status('not_running'),
    });
    expect(helpers.nodes).toEqual([]);
    expect(helpers.sentences).toEqual([
      {
        id: 'localAi',
        text: expect.objectContaining({
          key: 'localAiStatus.sentence.not_running',
        }),
      },
    ]);
  });

  it('Ollama ready after a visit: node "Ollama"; the modelInUse sentence', () => {
    expect(derive({ visited: true, localAiStatus: status('ready') })).toEqual({
      nodes: [OLLAMA_NODE],
      sentences: [MODEL_IN_USE],
    });
  });

  it('ready but never visited: nothing', () => {
    expect(derive({ localAiStatus: status('ready') })).toEqual({
      nodes: [],
      sentences: [],
    });
  });

  it.each(['os_unsupported', 'below_memory_floor'] as const)(
    'unavailable (%s), even after a visit: nothing',
    (state) => {
      expect(derive({ visited: true, localAiStatus: status(state) })).toEqual({
        nodes: [],
        sentences: [],
      });
    }
  );

  it('both set up: two nodes keyed by helper id, assistant first', () => {
    const helpers = derive({
      assistant: outcome(),
      grant: 'enabled',
      visited: true,
      localAiStatus: status('ready'),
    });
    expect(helpers.nodes.map((node) => node.id)).toEqual([
      'assistant',
      'localAi',
    ]);
    expect(helpers.sentences).toEqual([CONNECTED, MODEL_IN_USE]);
  });

  it('status read fails (null): Ollama contributes nothing', () => {
    expect(derive({ visited: true, localAiStatus: null })).toEqual({
      nodes: [],
      sentences: [],
    });
  });
});
