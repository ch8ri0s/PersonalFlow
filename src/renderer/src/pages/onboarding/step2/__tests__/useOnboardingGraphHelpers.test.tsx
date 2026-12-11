// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * The frame's helpers read (Story 93.8): session + status + watched grant →
 * translated nodes and sentences, the grant watched only for a connection
 * or hand setup, and the same object kept while the words are unchanged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { changeLanguage } from '../../../../i18n';
import type { LocalAIStatus } from '../../../../ipc/events/aiEvents';
import type { HostGrantState } from '../../../../components/assistant/useHostGrantState';

let status: LocalAIStatus | null = null;
let grant: HostGrantState | null = null;
const watchedHosts: Array<string | null> = [];

vi.mock('../../../../hooks/ai/useLocalAIStatus', () => ({
  useLocalAIStatus: () => ({
    status,
    recheck: vi.fn(),
    applyStatus: vi.fn(),
  }),
}));

vi.mock('../../../../components/assistant/useHostGrantState', () => ({
  useHostGrantState: (hostId: string | null) => {
    watchedHosts.push(hostId);
    return { state: hostId ? grant : null, reload: vi.fn() };
  },
}));

import {
  markLocalAiVisited,
  resetAiChoiceSession,
  setAssistantOutcome,
} from '../aiChoiceSession';
import { useOnboardingGraphHelpers } from '../useOnboardingGraphHelpers';

const ready: LocalAIStatus = {
  state: 'ready',
  model: 'qwen3.5:4b-q4_K_M',
  foundModel: null,
  ollamaVersion: '0.12.0',
  minVersion: '0.11.0',
  totalMemoryGb: 16,
  memoryFloorGb: 8,
  baseUrl: 'http://127.0.0.1:11434',
  hostOverrideIgnored: null,
  checkedAt: '2026-12-11T10:00:00.000Z',
};

const connect = (kind: 'connected' | 'handSetup' | 'failed') =>
  setAssistantOutcome({
    kind,
    hostId: 'claude-desktop',
    name: 'Claude Desktop',
    skillsFailed: false,
    sharesWithCodex: false,
    untested: false,
  });

describe('useOnboardingGraphHelpers', () => {
  beforeEach(async () => {
    await changeLanguage('en');
    resetAiChoiceSession();
    status = null;
    grant = null;
    watchedHosts.length = 0;
  });

  afterEach(async () => {
    await changeLanguage('en');
  });

  it('a fresh session: nothing, and no grant watched', () => {
    const { result } = renderHook(() => useOnboardingGraphHelpers());
    expect(result.current).toEqual({ nodes: [], sentences: [] });
    expect(watchedHosts.every((host) => host === null)).toBe(true);
  });

  it('translates both helpers once set up, assistant first', () => {
    connect('connected');
    markLocalAiVisited();
    status = ready;
    grant = 'enabled';
    const { result } = renderHook(() => useOnboardingGraphHelpers());
    expect(result.current).toEqual({
      nodes: [
        { id: 'assistant', name: 'Claude Desktop' },
        { id: 'localAi', name: 'Ollama' },
      ],
      sentences: [
        { id: 'assistant', text: 'Claude Desktop is connected.' },
        {
          id: 'localAi',
          text: 'Local AI is ready, using qwen3.5:4b-q4_K_M.',
        },
      ],
    });
    expect(watchedHosts).toContain('claude-desktop');
  });

  it('a pending hand setup: the approval sentence, no node', () => {
    connect('handSetup');
    grant = 'pending';
    const { result } = renderHook(() => useOnboardingGraphHelpers());
    expect(result.current).toEqual({
      nodes: [],
      sentences: [
        { id: 'assistant', text: 'Claude Desktop needs your approval.' },
      ],
    });
  });

  it('a failed outcome watches no grant and adds nothing', () => {
    connect('failed');
    grant = 'enabled';
    const { result } = renderHook(() => useOnboardingGraphHelpers());
    expect(result.current).toEqual({ nodes: [], sentences: [] });
    expect(watchedHosts.every((host) => host === null)).toBe(true);
  });

  it('keeps the same object while the words are unchanged, and a new one when they change', () => {
    connect('connected');
    grant = 'enabled';
    const { result, rerender } = renderHook(() => useOnboardingGraphHelpers());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    act(() => markLocalAiVisited());
    // Visited but no status yet: the words are the same.
    expect(result.current).toBe(first);
    status = ready;
    rerender();
    expect(result.current).not.toBe(first);
    expect(result.current.nodes.map((node) => node.id)).toEqual([
      'assistant',
      'localAi',
    ]);
  });

  it('follows the language: French sentences', async () => {
    await changeLanguage('fr');
    connect('handSetup');
    const { result } = renderHook(() => useOnboardingGraphHelpers());
    expect(result.current.sentences).toEqual([
      { id: 'assistant', text: 'Claude Desktop n’est pas encore connecté.' },
    ]);
  });
});
