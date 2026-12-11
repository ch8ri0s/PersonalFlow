// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * The two guides inside the onboarding frame (Story 93.7): the pane shows the
 * opener step with the guide title as its h1, Back returns to the opener, the
 * footer result follows what the guide reached, and each guide writes step
 * 2's session. The local AI status client is mocked; the assistant flow runs
 * through the mocked IPC bridge.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import type { LocalAIStatus } from '../../../../src/renderer/src/ipc/events/aiEvents';
import { OnboardingFrameContext } from '../../../../src/renderer/src/pages/onboarding/frame/onboardingFrameContext';
import {
  getAiChoiceSession,
  resetAiChoiceSession,
  setAssistantOutcome,
} from '../../../../src/renderer/src/pages/onboarding/step2/aiChoiceSession';
import { OnboardingLocalAiGuide } from '../../../../src/renderer/src/pages/onboarding/OnboardingLocalAiGuide';
import {
  OnboardingAssistantGuide,
  assistantGuideResult,
} from '../../../../src/renderer/src/pages/onboarding/OnboardingAssistantGuide';

const { getLocalAIStatus } = vi.hoisted(() => ({
  getLocalAIStatus: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../../src/renderer/src/ipc/clients')
  >()),
  aiClient: { getLocalAIStatus, adoptFoundLocalModel: vi.fn() },
  localAIStatusEvents: { on: vi.fn(() => () => undefined) },
}));

const assistantCopy = en.onboarding.assistant;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const announce = vi.fn();

const makeStatus = (state: LocalAIStatus['state']): LocalAIStatus => ({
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

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return (
    <div data-testid="location" data-state={JSON.stringify(location.state)}>
      {location.pathname}
    </div>
  );
};

const renderGuide = (pathname: string, state?: unknown) =>
  render(
    <OnboardingFrameContext.Provider value={{ announce }}>
      <MemoryRouter initialEntries={[{ pathname, state }]}>
        <Routes>
          <Route
            path="/onboarding/local-ai"
            element={<OnboardingLocalAiGuide />}
          />
          <Route
            path="/onboarding/assistant"
            element={<OnboardingAssistantGuide />}
          />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </OnboardingFrameContext.Provider>
  );

const heading = () => screen.getByRole('heading', { level: 1 });
const location = () => screen.getByTestId('location');
const proceed = () => screen.getByTestId('onboarding-continue');

describe('OnboardingLocalAiGuide (Story 93.7)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAiChoiceSession();
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus('not_running'),
    });
  });

  it('shows the opener step with the guide title, the body, and marks local AI visited', async () => {
    renderGuide('/onboarding/local-ai', { openerStep: 2 });
    expect(heading()).toHaveTextContent(
      `Step 2 of 3: ${en.onboarding.localAi.title}`
    );
    expect(
      await screen.findByTestId('local-ai-guide-body')
    ).toBeInTheDocument();
    expect(getAiChoiceSession().localAi.visited).toBe(true);
    // The guide's rows are named by the frame's h1.
    expect(
      screen.getByRole('list', {
        name: new RegExp(en.onboarding.localAi.title),
      })
    ).toBeInTheDocument();
  });

  it('result none: outline Continue until local AI is ready', async () => {
    renderGuide('/onboarding/local-ai');
    await screen.findByTestId('local-ai-guide-body');
    expect(proceed()).toHaveAttribute('data-variant', 'outline');
    expect(proceed()).toHaveTextContent('Continue');
  });

  it('result success: primary Continue once ready, to step 3', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus('ready'),
    });
    renderGuide('/onboarding/local-ai');
    await waitFor(() =>
      expect(proceed()).toHaveAttribute('data-variant', 'default')
    );
    fireEvent.click(proceed());
    expect(location()).toHaveTextContent('/onboarding/complete');
  });

  it.each([
    [{ openerStep: 3 }, 'Step 3 of 3', '/onboarding/complete'],
    [undefined, 'Step 2 of 3', '/onboarding/ai'],
  ])('opener %j: shows %s and Back returns to %s', (state, label, back) => {
    renderGuide('/onboarding/local-ai', state);
    expect(heading()).toHaveTextContent(label);
    fireEvent.click(screen.getByTestId('onboarding-back'));
    expect(location()).toHaveTextContent(back);
  });
});

const darwinRows = [
  {
    host_id: 'claude-desktop',
    label_host_id: 'claude-desktop',
    verification: 'verified',
    registration: 'self',
    entry_present: null,
  },
];

const registration = (skills: unknown) => ({
  host_id: 'claude-desktop',
  server: { status: 'registered', path: '/h/c.json', backup_path: null },
  skills,
  restart_required: false,
});

const connected = (skills: unknown = { status: 'installed' }) => ({
  success: true,
  data: {
    consent: { status: 'granted', outcome: 'created' },
    access: { status: 'turned_on' },
    registration: registration(skills),
  },
});

const CONSENT_FAILED = {
  success: true,
  data: {
    consent: { status: 'failed' },
    access: { status: 'skipped' },
    registration: null,
  },
};

function mockIpc(connect: unknown, grants: unknown[] = []) {
  mockInvoke.mockImplementation(async (channel: string) => {
    switch (channel) {
      case 'kg:settings:listAssistants':
        return { success: true, data: darwinRows };
      case 'kg:privacy:listAgentHostGrants':
        return { success: true, data: grants };
      case 'kg:settings:get':
        return { success: true, data: true };
      case 'kg:settings:connectAssistant':
        return connect;
      default:
        return { success: true, data: null };
    }
  });
}

const originalElectron = window.electron;

async function connectClaude() {
  fireEvent.click(
    await screen.findByRole('button', { name: /^Claude Desktop/ })
  );
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.click(
    within(dialog).getByRole('button', { name: assistantCopy.confirm.connect })
  );
}

describe('OnboardingAssistantGuide (Story 93.7)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockReset();
    resetAiChoiceSession();
    Object.defineProperty(window, 'electron', {
      value: { platform: 'darwin' },
      configurable: true,
      writable: true,
    });
    mockIpc(connected());
  });

  afterEach(() => {
    Object.defineProperty(window, 'electron', {
      value: originalElectron,
      configurable: true,
      writable: true,
    });
  });

  it('embedded under the frame h1: no h2, lede or own Back; the picker is named by the h1', async () => {
    renderGuide('/onboarding/assistant', { openerStep: 2 });
    expect(heading()).toHaveTextContent(`Step 2 of 3: ${assistantCopy.title}`);
    expect(
      await screen.findByRole('list', { name: new RegExp(assistantCopy.title) })
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.queryByTestId('assistant-guide-footer')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Back' })).toHaveLength(1);
    // One polite region: the frame's (stubbed here), none of the guide's own.
    expect(screen.queryByTestId('assistant-announce-polite')).toBeNull();
    expect(proceed()).toHaveAttribute('data-variant', 'outline');
  });

  it('a connect writes the connected outcome, announces through the frame and makes Continue primary', async () => {
    renderGuide('/onboarding/assistant');
    await connectClaude();
    await waitFor(() =>
      expect(getAiChoiceSession().assistant).toMatchObject({
        kind: 'connected',
        hostId: 'claude-desktop',
        name: 'Claude Desktop',
        skillsFailed: false,
      })
    );
    await waitFor(() =>
      expect(proceed()).toHaveAttribute('data-variant', 'default')
    );
    expect(announce).toHaveBeenCalledWith(
      assistantCopy.result.announce.connected.replace(
        '{{name}}',
        'Claude Desktop'
      )
    );
  });

  it('a skills failure is recorded as connected with skills failed', async () => {
    mockIpc(
      connected({
        status: 'failed',
        code: 'WRITE_FAILED',
        path: '/s',
        retryable: true,
      })
    );
    renderGuide('/onboarding/assistant');
    await connectClaude();
    await waitFor(() =>
      expect(getAiChoiceSession().assistant).toMatchObject({
        kind: 'connected',
        skillsFailed: true,
      })
    );
  });

  it('a failed registration: footer "Continue without AI", outcome failed', async () => {
    mockIpc(CONSENT_FAILED);
    renderGuide('/onboarding/assistant');
    await connectClaude();
    await waitFor(() =>
      expect(proceed()).toHaveTextContent(en.onboarding.steps.continueWithoutAi)
    );
    expect(proceed()).toHaveAttribute('data-variant', 'outline');
    expect(getAiChoiceSession().assistant?.kind).toBe('failed');
    // A failure is assertive, in the guide's own region; never through the frame.
    const failure = assistantCopy.result.announce.failed.replace(
      '{{name}}',
      'Claude Desktop'
    );
    await waitFor(() =>
      expect(
        screen.getByTestId('assistant-announce-assertive')
      ).toHaveTextContent(failure)
    );
    expect(announce).not.toHaveBeenCalledWith(failure);
  });

  it('a hand setup whose grant is enabled makes Continue primary', async () => {
    setAssistantOutcome({
      kind: 'handSetup',
      hostId: 'other-assistant',
      name: 'Other assistant',
      skillsFailed: false,
      sharesWithCodex: false,
      untested: true,
    });
    mockIpc(connected(), [
      {
        host_id: 'other-assistant',
        state: 'enabled',
        display_name: null,
        tool_modes: [],
        merge_mode: 'off',
        redacted_fields: [],
        summaries_only: false,
      },
    ]);
    renderGuide('/onboarding/assistant');
    await waitFor(() =>
      expect(proceed()).toHaveAttribute('data-variant', 'default')
    );
  });

  it('"Set up local AI" opens the local AI guide with the same opener', async () => {
    mockIpc(CONSENT_FAILED);
    renderGuide('/onboarding/assistant', { openerStep: 3 });
    await connectClaude();
    fireEvent.click(
      await screen.findByRole('button', { name: assistantCopy.result.localAi })
    );
    expect(location()).toHaveTextContent('/onboarding/local-ai');
    expect(location()).toHaveAttribute(
      'data-state',
      JSON.stringify({ openerStep: 3 })
    );
  });

  it('opening "Other assistant" records a hand setup watched under other-assistant', async () => {
    renderGuide('/onboarding/assistant');
    fireEvent.click(
      await screen.findByRole('button', { name: /^Other assistant/ })
    );
    await screen.findByTestId('assistant-copyable-setup');
    expect(getAiChoiceSession().assistant).toEqual({
      kind: 'handSetup',
      hostId: 'other-assistant',
      name: 'Other assistant',
      skillsFailed: false,
      sharesWithCodex: false,
      untested: true,
    });
  });

  it('a later hand setup does not undo a connection', async () => {
    renderGuide('/onboarding/assistant');
    await connectClaude();
    await waitFor(() =>
      expect(getAiChoiceSession().assistant?.kind).toBe('connected')
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: assistantCopy.result.backToList,
      })
    );
    fireEvent.click(
      await screen.findByRole('button', { name: /^Other assistant/ })
    );
    await screen.findByTestId('assistant-copyable-setup');
    expect(getAiChoiceSession().assistant?.kind).toBe('connected');
    expect(proceed()).toHaveAttribute('data-variant', 'default');
  });

  it('Back returns to the opener', async () => {
    renderGuide('/onboarding/assistant', { openerStep: 3 });
    fireEvent.click(screen.getByTestId('onboarding-back'));
    expect(location()).toHaveTextContent('/onboarding/complete');
  });
});

describe('assistantGuideResult', () => {
  const base = {
    hostId: 'other-assistant',
    name: 'Other assistant',
    skillsFailed: false,
    sharesWithCodex: false,
    untested: true,
  };

  it.each([
    [null, null, 'none'],
    [{ ...base, kind: 'connected' as const }, null, 'success'],
    [
      { ...base, kind: 'connected' as const, skillsFailed: true },
      null,
      'success',
    ],
    [{ ...base, kind: 'failed' as const }, null, 'failed'],
    [{ ...base, kind: 'handSetup' as const }, 'pending', 'none'],
    [{ ...base, kind: 'handSetup' as const }, 'enabled', 'success'],
  ])('%j with grant %s → %s', (outcome, grant, result) => {
    expect(assistantGuideResult(outcome, grant)).toBe(result);
  });
});
