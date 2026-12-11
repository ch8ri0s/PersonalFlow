// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Step 2's session store (Story 93.7, UX-DR35).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  getAiChoiceSession,
  markLocalAiVisited,
  resetAiChoiceSession,
  setAssistantOutcome,
  useAiChoiceSession,
} from '../aiChoiceSession';

const connected = {
  kind: 'connected' as const,
  hostId: 'claude-desktop',
  name: 'Claude Desktop',
  skillsFailed: false,
  sharesWithCodex: false,
  untested: false,
};

describe('aiChoiceSession', () => {
  beforeEach(() => {
    resetAiChoiceSession();
  });

  it('starts with nothing visited', () => {
    expect(getAiChoiceSession()).toEqual({
      localAi: { visited: false },
      assistant: null,
    });
  });

  it('keeps writes until reset; a hand setup or connection replaces an earlier outcome', () => {
    markLocalAiVisited();
    setAssistantOutcome({ ...connected, kind: 'failed' });
    setAssistantOutcome({
      ...connected,
      kind: 'handSetup',
      hostId: 'other-assistant',
    });
    expect(getAiChoiceSession().localAi.visited).toBe(true);
    expect(getAiChoiceSession().assistant?.kind).toBe('handSetup');
    setAssistantOutcome(connected);
    expect(getAiChoiceSession().assistant?.kind).toBe('connected');

    resetAiChoiceSession();
    expect(getAiChoiceSession().assistant).toBeNull();
  });

  it('a failure is recorded only when nothing was reached before', () => {
    setAssistantOutcome({ ...connected, kind: 'failed' });
    expect(getAiChoiceSession().assistant?.kind).toBe('failed');
  });

  it('a failure never replaces a pending hand setup (Approve stays)', () => {
    const handSetup = {
      ...connected,
      kind: 'handSetup' as const,
      hostId: 'other-assistant',
      name: 'Other assistant',
    };
    setAssistantOutcome(handSetup);
    setAssistantOutcome({ ...connected, kind: 'failed' });
    expect(getAiChoiceSession().assistant).toEqual(handSetup);
  });

  it('a connection is never undone by a later hand setup or failure; another connection replaces it', () => {
    setAssistantOutcome(connected);
    setAssistantOutcome({
      ...connected,
      kind: 'handSetup',
      hostId: 'other-assistant',
      name: 'Other assistant',
    });
    setAssistantOutcome({ ...connected, kind: 'failed', hostId: 'codex-cli' });
    expect(getAiChoiceSession().assistant).toEqual(connected);

    const codex = { ...connected, hostId: 'codex-cli', name: 'ChatGPT' };
    setAssistantOutcome(codex);
    expect(getAiChoiceSession().assistant).toEqual(codex);
  });

  it('re-renders subscribers on a write; a repeat visit writes nothing', () => {
    const { result } = renderHook(() => useAiChoiceSession());
    act(() => markLocalAiVisited());
    const afterVisit = result.current;
    expect(afterVisit.localAi.visited).toBe(true);
    act(() => markLocalAiVisited());
    expect(result.current).toBe(afterVisit);
  });
});
