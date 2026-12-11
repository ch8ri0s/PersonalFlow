/**
 * @vitest-environment happy-dom
 *
 * Step 3 of 3, "Setup complete" (Stories 93.1, 93.9): three summary tiles
 * from steps 1 and 2 (contacts, assistant, local AI), their guide buttons
 * (opener step 3), Approve, one announcement per tile state change, the
 * live privacy line, and the two exits that complete onboarding only once
 * the exit route committed (DW-1205). The stored count, the Apple runner
 * and the AD-29 status hook are stubbed; grants and the approval go through
 * the mocked IPC bridge.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import en from '../../../src/renderer/src/i18n/locales/en.json';
import { spyOnNavigateClassic } from '../renderer/components/helpers/shellStore';
import type { LocalAIStatus } from '../../../src/renderer/src/ipc/events/aiEvents';
import type { AssistantGuideOutcome } from '../../../src/renderer/src/components/assistant/assistantGuideOutcome';
import type { AppleSyncSnapshot } from '../../../src/renderer/src/pages/onboarding/step1/appleSync';
import { OnboardingFrameContext } from '../../../src/renderer/src/pages/onboarding/frame/onboardingFrameContext';
import {
  markLocalAiVisited,
  resetAiChoiceSession,
  setAssistantOutcome,
} from '../../../src/renderer/src/pages/onboarding/step2/aiChoiceSession';
import {
  resetWaysInSession,
  setWayInState,
} from '../../../src/renderer/src/pages/onboarding/step1/waysInSession';
import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
} from '../../../src/renderer/src/hooks/app/useHiddenSources';
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../src/shared/ipcChannelAllowlist';

const sum = en.onboarding.summary;
const mockNavigate = vi.fn();
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);
const mockRecordStep = vi.fn().mockResolvedValue(undefined);

const inputs = vi.hoisted(() => ({
  count: 0 as number | null,
  localAi: null as unknown,
  apple: {
    phase: 'idle',
    baseline: null,
    added: null,
    failure: null,
    outcomeId: 0,
    promptReturnId: 0,
  } as unknown,
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 3,
    status: { state: 'in_progress', step: 3, completed: false },
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: vi.fn(),
    recordStep: mockRecordStep,
  }),
}));

vi.mock('../../../src/renderer/src/hooks/ai/useLocalAIStatus', () => ({
  useLocalAIStatus: () => ({
    status: inputs.localAi,
    recheck: vi.fn(),
    applyStatus: vi.fn(),
  }),
}));

vi.mock(
  '../../../src/renderer/src/pages/onboarding/step1/useStoredContactCount',
  () => ({ useStoredContactCount: () => inputs.count })
);

vi.mock('../../../src/renderer/src/pages/onboarding/step1/appleSync', () => ({
  useAppleSync: () => inputs.apple,
}));

const { OnboardingComplete, EXIT_COMPLETE_FALLBACK_MS } =
  await import('../../../src/renderer/src/pages/onboarding/OnboardingComplete');

type Callback = (...args: unknown[]) => void;
// Several hooks subscribe to the same event (the watched grant and the
// enabled-assistant fallback): keep every subscriber.
let listeners: Map<string, Set<Callback>>;
let grant: { hostId: string; state: string; displayName: string | null } | null;
let approveSucceeds: boolean;
/** More grant rows, after `grant` (snake_case, as main sends them). */
let extraGrants: Record<string, unknown>[];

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

const apple = (phase: AppleSyncSnapshot['phase']): AppleSyncSnapshot => ({
  phase,
  baseline: 0,
  added: phase === 'done' ? 512 : null,
  failure: null,
  outcomeId: phase === 'done' ? 1 : 0,
  promptReturnId: 0,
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
          data: grant
            ? [
                {
                  host_id: grant.hostId,
                  state: grant.state,
                  display_name: grant.displayName,
                  tool_modes: [],
                  merge_mode: 'off',
                  redacted_fields: [],
                  summaries_only: false,
                },
                ...extraGrants,
              ]
            : extraGrants,
        };
      case 'kg:settings:get':
        return { success: true, data: true };
      case 'kg:settings:approveAssistant':
        if (!approveSucceeds) return { success: false, error: 'boom' };
        if (grant) grant = { ...grant, state: 'enabled' };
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

const announce = vi.fn();
const HIDDEN_NAMES = /gmail|linkedin|calendar|outlook/i;

const tree = () => (
  <OnboardingFrameContext.Provider value={{ announce }}>
    <MemoryRouter initialEntries={['/onboarding/complete']}>
      <OnboardingComplete />
    </MemoryRouter>
  </OnboardingFrameContext.Provider>
);

const renderStep3 = () => {
  const view = render(tree());
  return { ...view, rerenderStep3: () => view.rerender(tree()) };
};

const tile = (name: 'contacts' | 'assistant' | 'local-ai') =>
  screen.getByTestId(`summary-tile-${name}`);

const fill = (template: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{{${key}}}`, String(value)),
    template
  );

const announced = (title: string, status: string) =>
  fill(sum.announce, { title, status });

const fireGrantsChanged = () =>
  act(() => {
    listeners.get(AGENT_HOST_GRANTS_CHANGED_EVENT)?.forEach((cb) => cb());
  });

describe('OnboardingComplete (step 3 of 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
    resetAiChoiceSession();
    resetWaysInSession();
    setHiddenSourcesForTests([]);
    inputs.count = 0;
    inputs.localAi = makeStatus('not_installed');
    inputs.apple = apple('idle');
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, cb: Callback) => {
        const subscribers = listeners.get(channel) ?? new Set<Callback>();
        subscribers.add(cb);
        listeners.set(channel, subscribers);
        return () => {
          subscribers.delete(cb);
        };
      }
    );
    grant = null;
    approveSucceeds = true;
    extraGrants = [];
    wire();
  });

  afterEach(() => {
    // FR-L6: whatever state a test left, no rendered text names a hidden
    // source (the repo's existing pattern; WAYS_IN sources are never hidden).
    const pane = screen.queryByTestId('onboarding-pane');
    if (pane) expect(pane).not.toHaveTextContent(HIDDEN_NAMES);
    vi.useRealTimers();
    resetHiddenSourcesForTests();
  });

  it('all skipped: three tiles in order, each Not set up, a state-neutral lede and the plain privacy line', async () => {
    renderStep3();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Step 3 of 3: Setup complete'
    );
    expect(screen.getByText(sum.lede)).toBeInTheDocument();
    const list = screen.getByRole('list', { name: /Setup complete/ });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.id)
    ).toEqual([
      'summary-tile-contacts',
      'summary-tile-assistant',
      'summary-tile-local-ai',
    ]);

    expect(tile('contacts')).toHaveTextContent(sum.contacts.noneTitle);
    expect(tile('contacts')).toHaveTextContent(sum.status.notSetUp);
    expect(within(tile('contacts')).queryByRole('button')).toBeNull();

    expect(tile('assistant')).toHaveTextContent(sum.status.notSetUp);
    expect(
      within(tile('assistant')).getByRole('button', {
        name: sum.connectAssistant,
      })
    ).toBeInTheDocument();
    expect(tile('local-ai')).toHaveTextContent(sum.status.notSetUp);
    expect(
      within(tile('local-ai')).getByRole('button', { name: sum.setUpLocalAi })
    ).toBeInTheDocument();

    // "Open the graph" stays the screen's only primary; the tile buttons are outline.
    const primaries = screen
      .getByTestId('onboarding-pane')
      .querySelectorAll('button[class*="bg-setup-accent-orange"]');
    expect(primaries).toHaveLength(1);
    expect(primaries[0]).toBe(screen.getByTestId('onboarding-open-graph'));
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      sum.privacy
    );
    await waitFor(() =>
      expect(
        mockInvoke.mock.calls.some(
          ([channel]) => channel === 'kg:privacy:listAgentHostGrants'
        )
      ).toBe(true)
    );
    expect(announce).not.toHaveBeenCalled();
  });

  it('Apple import: Done, the stored count, from Apple Contacts', () => {
    inputs.count = 512;
    inputs.apple = apple('done');
    renderStep3();
    expect(tile('contacts')).toHaveTextContent('512 contacts');
    expect(tile('contacts')).toHaveTextContent(sum.status.done);
    expect(tile('contacts')).toHaveTextContent(sum.contacts.from.appleContacts);
  });

  it('several ways: the generic "more than one way" detail', () => {
    inputs.count = 520;
    inputs.apple = apple('done');
    setWayInState('importFile', { state: 'done' });
    renderStep3();
    expect(tile('contacts')).toHaveTextContent(sum.contacts.several);
  });

  it('no tile names a hidden source, whatever its state', async () => {
    const scan = () =>
      expect(screen.getByTestId('onboarding-pane')).not.toHaveTextContent(
        HIDDEN_NAMES
      );
    setHiddenSourcesForTests(['apple-contacts']);
    inputs.count = 12;
    inputs.apple = apple('syncing');
    const { rerenderStep3 } = renderStep3();
    expect(tile('contacts')).not.toHaveTextContent(/apple/i);
    expect(tile('contacts')).toHaveTextContent(sum.contacts.adding);
    scan();
    inputs.apple = apple('done');
    rerenderStep3();
    expect(tile('contacts')).not.toHaveTextContent(/apple/i);
    expect(tile('contacts')).toHaveTextContent(sum.contacts.stored);
    scan();
  });

  it('relaunched: count 40, no session, an enabled grant → Done and Connected · its name; privacy names it', async () => {
    inputs.count = 40;
    grant = {
      hostId: 'claude-desktop',
      state: 'enabled',
      displayName: 'Claude',
    };
    renderStep3();
    expect(tile('contacts')).toHaveTextContent('40 contacts');
    expect(tile('contacts')).toHaveTextContent(sum.contacts.stored);
    await waitFor(() =>
      expect(tile('assistant')).toHaveTextContent(sum.status.connected)
    );
    expect(tile('assistant')).toHaveTextContent(
      fill(sum.assistant.askIn, { name: 'Claude' })
    );
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      fill(sum.privacyConnected, { name: 'Claude' })
    );
    // The fallback's first read is not a change.
    expect(announce).not.toHaveBeenCalled();
  });

  it('Apple still syncing: In progress with the live count; its end is announced once, count ticks never', () => {
    inputs.count = 100;
    inputs.apple = apple('syncing');
    const { rerenderStep3 } = renderStep3();
    expect(tile('contacts')).toHaveTextContent(sum.status.inProgress);
    expect(tile('contacts')).toHaveTextContent('100 contacts');

    inputs.count = 300;
    rerenderStep3();
    expect(tile('contacts')).toHaveTextContent('300 contacts');
    expect(announce).not.toHaveBeenCalled();

    inputs.count = 512;
    inputs.apple = apple('done');
    rerenderStep3();
    expect(tile('contacts')).toHaveTextContent(sum.status.done);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(
      announced('512 contacts', sum.status.done)
    );
    rerenderStep3();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('local AI ready: Ready, the model from the status, ask in chat', () => {
    inputs.localAi = makeStatus('ready', 'qwen3.5:9b-q4_K_M');
    renderStep3();
    expect(tile('local-ai')).toHaveTextContent(sum.status.ready);
    expect(tile('local-ai')).toHaveTextContent(
      fill(sum.localAi.readyDetail, { model: 'qwen3.5:9b-q4_K_M' })
    );
    expect(within(tile('local-ai')).queryByRole('button')).toBeNull();
  });

  it('local AI: not running → ready is announced once, never on first render', () => {
    markLocalAiVisited();
    inputs.localAi = makeStatus('not_running');
    const { rerenderStep3 } = renderStep3();
    expect(announce).not.toHaveBeenCalled();

    inputs.localAi = makeStatus('ready', 'qwen3.5:9b-q4_K_M');
    rerenderStep3();
    expect(tile('local-ai')).toHaveTextContent(sum.status.ready);
    rerenderStep3();
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(
      announced(sum.localAi.readyTitle, sum.status.ready)
    );
  });

  it('local AI started: In progress with the shared sentence and "Set up local AI"', () => {
    markLocalAiVisited();
    inputs.localAi = makeStatus('not_running');
    renderStep3();
    expect(tile('local-ai')).toHaveTextContent(sum.status.inProgress);
    expect(tile('local-ai')).toHaveTextContent(
      en.localAiStatus.sentence.not_running
    );
    expect(
      within(tile('local-ai')).getByRole('button', { name: sum.setUpLocalAi })
    ).toBeInTheDocument();
  });

  it('unavailable: Not available with the reason, no button', () => {
    inputs.localAi = makeStatus('os_unsupported');
    renderStep3();
    expect(tile('local-ai')).toHaveTextContent(sum.status.notAvailable);
    expect(tile('local-ai')).toHaveTextContent(
      en.localAiStatus.sentence.os_unsupported
    );
    expect(within(tile('local-ai')).queryByRole('button')).toBeNull();
  });

  it('connected this session: Connected, ask in it; a revoke elsewhere → Not set up, announced once', async () => {
    setAssistantOutcome(outcome());
    grant = { hostId: 'claude-desktop', state: 'enabled', displayName: null };
    renderStep3();
    await waitFor(() =>
      expect(tile('assistant')).toHaveTextContent(sum.status.connected)
    );
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      fill(sum.privacyConnected, { name: 'Claude Desktop' })
    );
    expect(announce).not.toHaveBeenCalled();

    grant = { ...grant, state: 'revoked' };
    fireGrantsChanged();
    await waitFor(() =>
      expect(tile('assistant')).toHaveTextContent(sum.status.notSetUp)
    );
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      sum.privacy
    );
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(
      announced(sum.assistant.notSetUpTitle, sum.status.notSetUp)
    );
  });

  it('a failed connect with another assistant enabled before: Connected · that one; privacy names it', async () => {
    setAssistantOutcome(
      outcome({ kind: 'failed', hostId: 'cursor', name: 'Cursor' })
    );
    grant = {
      hostId: 'claude-desktop',
      state: 'enabled',
      displayName: 'Claude',
    };
    renderStep3();
    await waitFor(() =>
      expect(tile('assistant')).toHaveTextContent(sum.status.connected)
    );
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      fill(sum.privacyConnected, { name: 'Claude' })
    );
  });

  it('skills failed: Needs attention with "Connect an assistant"', async () => {
    setAssistantOutcome(outcome({ skillsFailed: true }));
    grant = { hostId: 'claude-desktop', state: 'enabled', displayName: null };
    renderStep3();
    await waitFor(() =>
      expect(tile('assistant')).toHaveTextContent(sum.status.needsAttention)
    );
    expect(tile('assistant')).toHaveTextContent(sum.assistant.skillsNotAdded);
    expect(
      within(tile('assistant')).getByRole('button', {
        name: sum.connectAssistant,
      })
    ).toBeInTheDocument();
  });

  describe('hand setup and Approve', () => {
    const handSetup = () =>
      setAssistantOutcome(
        outcome({
          kind: 'handSetup',
          hostId: 'other-assistant',
          name: 'Other assistant',
          untested: true,
        })
      );
    const approveName = fill(sum.approveLabel, { name: 'Other assistant' });

    it('Not connected yet (Settings hint) → Needs your approval + Approve, each change announced once', async () => {
      handSetup();
      grant = { hostId: 'other-assistant', state: 'none', displayName: null };
      renderStep3();
      await waitFor(() =>
        expect(tile('assistant')).toHaveTextContent(sum.notConnectedYet)
      );
      expect(tile('assistant')).toHaveTextContent(sum.notConnectedHint);
      expect(within(tile('assistant')).queryByRole('button')).toBeNull();
      expect(announce).not.toHaveBeenCalled();

      grant = { ...grant, state: 'pending' };
      fireGrantsChanged();
      expect(
        await screen.findByRole('button', { name: approveName })
      ).toBeInTheDocument();
      expect(tile('assistant')).toHaveTextContent(sum.needsApproval);
      await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));

      fireGrantsChanged();
      await waitFor(() =>
        expect(tile('assistant')).toHaveTextContent(sum.needsApproval)
      );
      expect(announce).toHaveBeenCalledTimes(1);
    });

    it('waiting at pending while another assistant is enabled: the privacy line names the enabled one', async () => {
      handSetup();
      grant = {
        hostId: 'other-assistant',
        state: 'pending',
        displayName: null,
      };
      extraGrants = [
        {
          host_id: 'claude-desktop',
          state: 'enabled',
          display_name: 'Claude',
          tool_modes: [],
          merge_mode: 'off',
          redacted_fields: [],
          summaries_only: false,
        },
      ];
      renderStep3();
      expect(
        await screen.findByRole('button', { name: approveName })
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
          fill(sum.privacyConnected, { name: 'Claude' })
        )
      );
    });

    it('Approve confirmed: Connected, focus on the tile status', async () => {
      handSetup();
      grant = {
        hostId: 'other-assistant',
        state: 'pending',
        displayName: null,
      };
      renderStep3();
      fireEvent.click(await screen.findByRole('button', { name: approveName }));
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveAttribute('data-mode', 'approve');
      fireEvent.click(
        screen.getByRole('button', {
          name: en.onboarding.assistant.approve.confirm,
        })
      );
      await waitFor(() =>
        expect(tile('assistant')).toHaveTextContent(sum.status.connected)
      );
      const status = screen.getByTestId('summary-tile-assistant-status');
      expect(status).toHaveAttribute('tabindex', '-1');
      await waitFor(() => expect(document.activeElement).toBe(status));
      expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
        fill(sum.privacyConnected, { name: 'Other assistant' })
      );
    });

    it('Approve fails: stays, reads "Couldn\'t approve. Try again.", focus back on Approve', async () => {
      approveSucceeds = false;
      handSetup();
      grant = {
        hostId: 'other-assistant',
        state: 'pending',
        displayName: null,
      };
      renderStep3();
      const approve = await screen.findByRole('button', { name: approveName });
      approve.focus();
      fireEvent.click(approve);
      await screen.findByRole('alertdialog');
      fireEvent.click(
        screen.getByRole('button', {
          name: en.onboarding.assistant.approve.confirm,
        })
      );
      const failedText = en.onboarding.assistant.copyable.status.approveFailed;
      await waitFor(() =>
        expect(
          screen.getByTestId('summary-tile-assistant-status')
        ).toHaveTextContent(failedText)
      );
      await waitFor(() => expect(document.activeElement).toBe(approve));
      expect(
        announce.mock.calls.filter(([text]) => text === failedText)
      ).toHaveLength(1);
    });
  });

  it.each([
    [sum.connectAssistant, '/onboarding/assistant'],
    [sum.setUpLocalAi, '/onboarding/local-ai'],
  ])(
    '"%s" opens its guide with opener step 3 and never completes',
    (label, route) => {
      const { unmount } = renderStep3();
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(mockNavigate).toHaveBeenCalledWith(route, {
        state: { openerStep: 3 },
      });
      unmount();
      expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    }
  );

  it('records step 3 on entry', () => {
    renderStep3();
    expect(mockRecordStep).toHaveBeenCalledWith(3);
  });

  describe('exits (DW-1205)', () => {
    it.each([
      ['onboarding-open-graph', 'Open the graph', '/network'],
      ['onboarding-open-contacts', 'Open contacts', '/contacts'],
    ])(
      '%s ("%s") navigates to %s first, then completes once step 3 unmounts',
      (testId, label, route) => {
        const { unmount } = renderStep3();
        const button = screen.getByTestId(testId);
        expect(button).toHaveTextContent(label);

        fireEvent.click(button);
        expect(mockNavigateClassic).toHaveBeenCalledWith(route);
        expect(mockCompleteOnboarding).not.toHaveBeenCalled();

        unmount();
        expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
      }
    );

    it('completes after the fallback when step 3 never unmounts; one write per exit', () => {
      vi.useFakeTimers();
      const { unmount } = renderStep3();
      fireEvent.click(screen.getByTestId('onboarding-open-contacts'));
      fireEvent.click(screen.getByTestId('onboarding-open-graph'));
      expect(mockNavigateClassic).toHaveBeenCalledTimes(1);
      expect(mockCompleteOnboarding).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(EXIT_COMPLETE_FALLBACK_MS);
      });
      expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
      unmount();
      expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
    });

    it('an unmount clears the fallback timer (no second write)', () => {
      vi.useFakeTimers();
      const { unmount } = renderStep3();
      fireEvent.click(screen.getByTestId('onboarding-open-contacts'));
      unmount();
      act(() => {
        vi.advanceTimersByTime(EXIT_COMPLETE_FALLBACK_MS * 2);
      });
      expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
    });

    it('has a Back-only footer that returns to step 2 and never completes', () => {
      const { unmount } = renderStep3();
      expect(screen.queryByTestId('onboarding-skip')).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('onboarding-continue')
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('onboarding-back'));
      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/ai');
      unmount();
      expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    });
  });
});
