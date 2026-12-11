// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Step 2 of 3, "Ask your contacts" (Story 93.7): the two rows from the step-2
 * session, the one AD-29 status and the watched assistant grant; the footer's
 * Skip → Continue; Approve with focus on the status line; one announcement
 * through the frame. The AD-29 status hook is stubbed; grants and the
 * approval go through the mocked IPC bridge.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import en from '../../../src/renderer/src/i18n/locales/en.json';
import type { LocalAIStatus } from '../../../src/renderer/src/ipc/events/aiEvents';
import type { AssistantGuideOutcome } from '../../../src/renderer/src/components/assistant/assistantGuideOutcome';
import { OnboardingFrameContext } from '../../../src/renderer/src/pages/onboarding/frame/onboardingFrameContext';
import {
  markLocalAiVisited,
  resetAiChoiceSession,
  setAssistantOutcome,
} from '../../../src/renderer/src/pages/onboarding/step2/aiChoiceSession';
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../src/shared/ipcChannelAllowlist';

const ai = en.onboarding.ai;
const mockNavigate = vi.fn();
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

const localAi = vi.hoisted(() => ({
  status: null as unknown,
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 2,
    status: { state: 'in_progress', step: 2, completed: false },
    loading: false,
    completeOnboarding: vi.fn(),
    updateStep: vi.fn(),
    recordStep: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../../src/renderer/src/hooks/ai/useLocalAIStatus', () => ({
  useLocalAIStatus: () => ({
    status: localAi.status,
    recheck: vi.fn(),
    applyStatus: vi.fn(),
  }),
}));

const { AskYourContacts } =
  await import('../../../src/renderer/src/pages/onboarding/AskYourContacts');

type Callback = (...args: unknown[]) => void;
let listeners: Map<string, Callback>;
let grantState: string | null;
let approveSucceeds: boolean;

const makeStatus = (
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

function wire() {
  mockInvoke.mockImplementation(async (channel: string) => {
    switch (channel) {
      case 'kg:privacy:listAgentHostGrants':
        return {
          success: true,
          data: grantState
            ? [
                {
                  host_id: 'other-assistant',
                  state: grantState,
                  display_name: null,
                  tool_modes: [],
                  merge_mode: 'off',
                  redacted_fields: [],
                  summaries_only: false,
                },
              ]
            : [],
        };
      case 'kg:settings:get':
        return { success: true, data: true };
      case 'kg:settings:approveAssistant':
        if (!approveSucceeds) return { success: false, error: 'boom' };
        grantState = 'enabled';
        return {
          success: true,
          data: {
            consent: { status: 'granted', outcome: 'created' },
            access: { status: 'already_on' },
          },
        };
      default:
        return { success: true, data: null };
    }
  });
}

const callsTo = (channel: string) =>
  mockInvoke.mock.calls.filter(([called]) => called === channel);

const announce = vi.fn();

const renderStep = () =>
  render(
    <OnboardingFrameContext.Provider value={{ announce }}>
      <MemoryRouter initialEntries={['/onboarding/ai']}>
        <AskYourContacts />
      </MemoryRouter>
    </OnboardingFrameContext.Provider>
  );

const assistantRow = () =>
  screen.getByRole('button', { name: ai.rows.assistant.title });
const localAiRow = () =>
  screen.getByRole('button', { name: ai.rows.localAi.title });
const rowOf = (button: HTMLElement) => button.closest('li') as HTMLElement;
const forward = () =>
  screen.getByTestId('onboarding-footer').querySelector('button:last-child');

const sentence = (key: string, values: Record<string, string> = {}) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{{${name}}}`, value),
    key
  );

describe('AskYourContacts (Story 93.7)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAiChoiceSession();
    localAi.status = makeStatus('not_installed');
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, cb: Callback) => {
        listeners.set(channel, cb);
        return () => listeners.delete(channel);
      }
    );
    grantState = null;
    approveSucceeds = true;
    wire();
  });

  it('fresh: two idle rows labelled by the h1, assistant first, privacy note first; Skip', () => {
    renderStep();
    const list = screen.getByRole('list', { name: /Ask your contacts/ });
    const buttons = within(list).getAllByRole('button');
    expect(buttons[0]).toBe(assistantRow());
    expect(buttons[1]).toBe(localAiRow());

    // The first focusable control is described by the privacy sentence,
    // which comes before it in DOM order and never names it.
    expect(assistantRow()).toHaveAccessibleDescription(
      expect.stringContaining(ai.privacy)
    );
    const note = screen.getByText(ai.privacy);
    expect(
      note.compareDocumentPosition(assistantRow()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(ai.privacy).not.toContain(ai.rows.assistant.title);

    expect(rowOf(assistantRow())).toHaveAttribute('data-state', 'idle');
    expect(rowOf(localAiRow())).toHaveAttribute('data-state', 'idle');
    expect(screen.getByTestId('onboarding-skip')).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-continue')).toBeNull();
  });

  it('old OS: Ollama unavailable with the reason note on first render; Skip stays', () => {
    localAi.status = makeStatus('os_unsupported');
    renderStep();
    expect(rowOf(localAiRow())).toHaveAttribute('data-state', 'unavailable');
    expect(localAiRow()).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByText(en.localAiStatus.sentence.os_unsupported)
    ).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-skip')).toBeInTheDocument();
  });

  it('a failed status read renders Ollama idle', () => {
    localAi.status = null;
    renderStep();
    expect(rowOf(localAiRow())).toHaveAttribute('data-state', 'idle');
    expect(localAiRow()).not.toHaveAttribute('aria-disabled');
  });

  it('back from local AI, ready: Done with the model in use; Continue', () => {
    markLocalAiVisited();
    localAi.status = makeStatus('ready', 'qwen3.5:9b-q4_K_M');
    renderStep();
    expect(rowOf(localAiRow())).toHaveAttribute('data-state', 'done');
    expect(localAiRow()).toHaveAccessibleDescription(
      expect.stringContaining('Local AI is ready, using qwen3.5:9b-q4_K_M.')
    );
    expect(forward()).toHaveTextContent('Continue');
  });

  it('back from local AI, not running: In progress words, still activatable; Continue', () => {
    markLocalAiVisited();
    localAi.status = makeStatus('not_running');
    renderStep();
    expect(localAiRow()).not.toHaveAttribute('aria-disabled');
    expect(localAiRow()).toHaveAccessibleDescription(
      expect.stringContaining(en.localAiStatus.sentence.not_running)
    );
    expect(forward()).toHaveTextContent('Continue');

    fireEvent.click(localAiRow());
    expect(mockNavigate).toHaveBeenCalledWith('/onboarding/local-ai', {
      state: { openerStep: 2 },
    });
  });

  it('an unavailable row does not turn Skip into Continue, even after a visit', () => {
    markLocalAiVisited();
    localAi.status = makeStatus('below_memory_floor');
    renderStep();
    expect(screen.getByTestId('onboarding-skip')).toBeInTheDocument();
  });

  it('back from the assistant, connected: Done "Connected · Claude Desktop"; Continue', () => {
    setAssistantOutcome(outcome());
    renderStep();
    expect(rowOf(assistantRow())).toHaveAttribute('data-state', 'done');
    expect(screen.getByText('Connected · Claude Desktop')).toBeInTheDocument();
    expect(forward()).toHaveTextContent('Continue');

    fireEvent.click(assistantRow());
    expect(mockNavigate).toHaveBeenCalledWith('/onboarding/assistant', {
      state: { openerStep: 2 },
    });
  });

  it('skills failed: Needs attention "Connected; skills not added"', () => {
    setAssistantOutcome(outcome({ skillsFailed: true }));
    renderStep();
    expect(screen.getByText(ai.skillsNotAdded)).toBeInTheDocument();
    expect(assistantRow()).not.toHaveAttribute('aria-disabled');
  });

  it('registration failed: the assistant row is idle; Skip', () => {
    setAssistantOutcome(outcome({ kind: 'failed' }));
    renderStep();
    expect(rowOf(assistantRow())).toHaveAttribute('data-state', 'idle');
    expect(screen.getByTestId('onboarding-skip')).toBeInTheDocument();
  });

  it('hand setup, then it connects: Not connected yet → Needs your approval + Approve, one announcement', async () => {
    setAssistantOutcome(
      outcome({
        kind: 'handSetup',
        hostId: 'other-assistant',
        name: 'Other assistant',
        untested: true,
      })
    );
    grantState = 'none';
    renderStep();
    await waitFor(() =>
      expect(screen.getByText(ai.notConnectedYet)).toBeInTheDocument()
    );
    expect(announce).not.toHaveBeenCalled();

    grantState = 'pending';
    listeners.get(AGENT_HOST_GRANTS_CHANGED_EVENT)?.();
    await waitFor(() =>
      expect(rowOf(assistantRow())).toHaveAttribute(
        'data-state',
        'needsYourApproval'
      )
    );
    expect(screen.getByText(ai.needsApproval)).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: sentence(ai.approveLabel, { name: 'Other assistant' }),
      })
    ).toBeInTheDocument();
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(announce).toHaveBeenCalledWith(
      sentence(ai.announce, { name: 'Other assistant' })
    );

    // A re-read with the same state announces nothing new.
    const reads = callsTo('kg:privacy:listAgentHostGrants').length;
    listeners.get(AGENT_HOST_GRANTS_CHANGED_EVENT)?.();
    await waitFor(() =>
      expect(callsTo('kg:privacy:listAgentHostGrants')).toHaveLength(reads + 1)
    );
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('a host already pending on the first read is not announced', async () => {
    setAssistantOutcome(
      outcome({ kind: 'handSetup', hostId: 'other-assistant' })
    );
    grantState = 'pending';
    renderStep();
    await waitFor(() =>
      expect(screen.getByText(ai.needsApproval)).toBeInTheDocument()
    );
    expect(announce).not.toHaveBeenCalled();
  });

  it('Approve cancelled: nothing written, focus back on Approve', async () => {
    setAssistantOutcome(
      outcome({
        kind: 'handSetup',
        hostId: 'other-assistant',
        name: 'Other assistant',
      })
    );
    grantState = 'pending';
    renderStep();
    const approve = await screen.findByRole('button', {
      name: sentence(ai.approveLabel, { name: 'Other assistant' }),
    });
    approve.focus();
    fireEvent.click(approve);
    await screen.findByRole('alertdialog');
    fireEvent.click(
      screen.getByRole('button', {
        name: en.onboarding.assistant.confirm.cancel,
      })
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(approve));
    expect(callsTo('kg:settings:approveAssistant')).toEqual([]);
    expect(rowOf(assistantRow())).toHaveAttribute(
      'data-state',
      'needsYourApproval'
    );
  });

  it('Approve confirmed: Connected, focus on the row status line', async () => {
    setAssistantOutcome(
      outcome({
        kind: 'handSetup',
        hostId: 'other-assistant',
        name: 'Other assistant',
      })
    );
    grantState = 'pending';
    renderStep();
    const approve = await screen.findByRole('button', {
      name: sentence(ai.approveLabel, { name: 'Other assistant' }),
    });
    fireEvent.click(approve);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-mode', 'approve');

    fireEvent.click(
      screen.getByRole('button', {
        name: en.onboarding.assistant.approve.confirm,
      })
    );
    await waitFor(() =>
      expect(callsTo('kg:settings:approveAssistant')).toHaveLength(1)
    );
    expect(callsTo('kg:settings:approveAssistant')[0][1]).toEqual({
      host_id: 'other-assistant',
    });
    await waitFor(() =>
      expect(rowOf(assistantRow())).toHaveAttribute('data-state', 'done')
    );
    const statusLine = document.getElementById(
      'ai-choice-assistant-status'
    ) as HTMLElement;
    expect(statusLine).toHaveTextContent('Connected · Other assistant');
    await waitFor(() => expect(document.activeElement).toBe(statusLine));
    expect(statusLine).toHaveAttribute('tabindex', '-1');
  });
  const openApprove = async () => {
    setAssistantOutcome(
      outcome({
        kind: 'handSetup',
        hostId: 'other-assistant',
        name: 'Other assistant',
      })
    );
    grantState = 'pending';
    renderStep();
    const approve = await screen.findByRole('button', {
      name: sentence(ai.approveLabel, { name: 'Other assistant' }),
    });
    approve.focus();
    fireEvent.click(approve);
    await screen.findByRole('alertdialog');
    return approve;
  };

  it('Approve fails: stays Needs your approval, reads "Couldn\'t approve", announced once, focus on Approve', async () => {
    approveSucceeds = false;
    const approve = await openApprove();
    fireEvent.click(
      screen.getByRole('button', {
        name: en.onboarding.assistant.approve.confirm,
      })
    );
    await waitFor(() =>
      expect(callsTo('kg:settings:approveAssistant')).toHaveLength(1)
    );
    const failedText = en.onboarding.assistant.copyable.status.approveFailed;
    const statusLine = document.getElementById(
      'ai-choice-assistant-status'
    ) as HTMLElement;
    await waitFor(() => expect(statusLine).toHaveTextContent(failedText));
    expect(rowOf(assistantRow())).toHaveAttribute(
      'data-state',
      'needsYourApproval'
    );
    expect(approve).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(approve));
    expect(
      announce.mock.calls.filter(([text]) => text === failedText)
    ).toHaveLength(1);
  });

  it('the host is approved elsewhere while the dialog is open: the dialog closes', async () => {
    await openApprove();
    grantState = 'enabled';
    listeners.get(AGENT_HOST_GRANTS_CHANGED_EVENT)?.();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() =>
      expect(rowOf(assistantRow())).toHaveAttribute('data-state', 'done')
    );
    expect(callsTo('kg:settings:approveAssistant')).toEqual([]);
  });
});
