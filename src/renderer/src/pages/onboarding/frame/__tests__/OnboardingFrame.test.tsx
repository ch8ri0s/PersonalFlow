// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * The onboarding frame end to end through the real routes (Story 93.1):
 * pane parts and order, focus to the `h1`, the sr-only step prefix, the
 * document title, the one polite live region, the guides and step 3's exits.
 * Story 93.2: the graph pane region (wide) or its text closing the left
 * column (narrow), from the frame's one graph read (stubbed here).
 */
import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';
import { spyOnNavigateClassic } from '../../../../../../../tests/unit/renderer/components/helpers/shellStore';
import { onboardingRoutes } from '../../../../layout/onboardingRoutes';
// Loaded up front: step 1's lazy route chunk (now with the Apple consent
// dialog, Story 93.4) otherwise outlasts the first `waitFor` in a cold run.
import '../../../Welcome';
import { _resetOnboardingCache } from '../../../../hooks/app/useOnboarding';
import { changeLanguage } from '../../../../i18n';
import { OnboardingFrame } from '../OnboardingFrame';
import { useOnboardingFrame } from '../onboardingFrameContext';
import { HIDDEN_SOURCES } from '../../../../../../shared/hiddenSources';
import {
  markLocalAiVisited,
  resetAiChoiceSession,
  setAssistantOutcome,
} from '../../step2/aiChoiceSession';

const mockUseOnboardingGraph = vi.fn();
vi.mock('../../../../components/onboarding/graph/useOnboardingGraph', () => ({
  useOnboardingGraph: () => mockUseOnboardingGraph(),
}));

const EMPTY_GRAPH = {
  snapshot: null,
  drawn: null,
  positions: new Map(),
  transition: 0,
  batch: 0,
};

/** Viewport width as the frame's media queries see it. */
const setViewportWide = (wide: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: wide && query === '(min-width: 800px)',
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
};

const renderAt = (
  entry: string | { pathname: string; state?: unknown },
  options: { isCompleted?: boolean; resumeStep?: number } = {}
) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        {onboardingRoutes({
          isCompleted: options.isCompleted ?? false,
          devBypass: false,
          resumeStep: options.resumeStep ?? 1,
        })}
        <Route path="/dashboard" element={<div data-testid="dashboard" />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

const heading = () => screen.getByRole('heading', { level: 1 });
const politeRegions = () =>
  document.querySelectorAll('[aria-live="polite"], [role="status"]');

const expectStep = async (step: number, title: string) => {
  // Routes are lazy: a page's first (cold) import can take over a second.
  await waitFor(
    () => expect(heading()).toHaveTextContent(`Step ${step} of 3: ${title}`),
    { timeout: 5000 }
  );
  await waitFor(() => expect(heading()).toHaveFocus());
  expect(heading()).toHaveAttribute('tabindex', '-1');
  expect(heading().querySelector('.sr-only')).toHaveTextContent(
    `Step ${step} of 3:`
  );
  expect(document.title).toBe(`Step ${step} of 3: ${title} — PersonalFLOW`);
  expect(screen.getByTestId('step-indicator')).toHaveTextContent(
    `Step ${step} of 3`
  );
  expect(screen.getAllByTestId('onboarding-frame')).toHaveLength(1);
  expect(document.querySelectorAll('[data-onboarding-pane]')).toHaveLength(1);
  expect(politeRegions()).toHaveLength(1);
};

describe('OnboardingFrame', () => {
  // The routes are lazy: load their modules once up front, so a cold import
  // (slow on a busy machine) never eats into a test's own timeout.
  beforeAll(async () => {
    await Promise.all([
      import('../../../Welcome'),
      import('../../AskYourContacts'),
      import('../../OnboardingComplete'),
      import('../../OnboardingLocalAiGuide'),
      import('../../OnboardingAssistantGuide'),
    ]);
  }, 60_000);

  beforeEach(async () => {
    vi.clearAllMocks();
    _resetOnboardingCache();
    await changeLanguage('en');
    mockNavigateClassic = spyOnNavigateClassic();
    mockUseOnboardingGraph.mockReturnValue(EMPTY_GRAPH);
    resetAiChoiceSession();
    // `clearAllMocks` keeps implementations: restore the setup default so a
    // test's IPC wiring (e.g. the graph-helper grants) never leaks into the
    // next (step 3's tiles read the same channels).
    vi.mocked(window.kg.invoke).mockResolvedValue({
      success: true,
      data: null,
    });
    setViewportWide(false);
    window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
      success: true,
      data: { state: 'not_started', step: 1, completed: false },
    });
    // Step 1's stored contact count (Story 93.3): a fresh install.
    window.kg.entity.getByType = vi.fn().mockResolvedValue({
      success: true,
      data: { entities: [], total: 0 },
    });
    window.kg.user.updateOnboarding = vi.fn(
      async (step: number, completed: boolean) => ({
        success: true,
        data: {
          state: completed ? 'completed' : 'in_progress',
          step: completed ? 3 : step,
          completed,
        },
      })
    );
  });

  it('renders the pane parts in UX-DR13 order on step 1', async () => {
    renderAt('/welcome');
    await expectStep(1, 'Bring your contacts in');

    const pane = document.querySelector('[data-onboarding-pane]')!;
    expect(pane.tagName).toBe('MAIN');
    const order = [
      screen.getByTestId('onboarding-brand'),
      screen.getByTestId('step-indicator'),
      heading(),
      screen.getByText(
        'Choose a way in. You can add more ways later from Settings.'
      ),
      screen.getByRole('list', { name: /Bring your contacts in/ }),
      screen.getByTestId('onboarding-privacy'),
      pane.querySelector('hr')!,
      screen.getByTestId('onboarding-footer'),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
    expect(screen.getByTestId('onboarding-brand')).toHaveTextContent(
      'PersonalFLOW'
    );
  });

  describe('graph pane (Story 93.2)', () => {
    it('wide: exactly one labelled graph region, nothing tabbable, legend not live', async () => {
      setViewportWide(true);
      renderAt('/welcome');
      await expectStep(1, 'Bring your contacts in');

      const regions = screen.getAllByRole('region', { name: 'Your graph' });
      expect(regions).toHaveLength(1);
      const [region] = regions;
      expect(region).not.toHaveAttribute('aria-hidden');
      expect(
        region.querySelectorAll(
          'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).toHaveLength(0);
      expect(
        screen.getByTestId('onboarding-graph-legend').closest('[aria-live]')
      ).toBeNull();
      expect(screen.getByTestId('onboarding-graph-caption')).toHaveTextContent(
        'Waiting for contacts'
      );
      expect(
        screen.queryByTestId('onboarding-graph-text-column')
      ).not.toBeInTheDocument();
      // The graph pane follows the left column (main) in reading order.
      const pane = document.querySelector('[data-onboarding-pane]')!;
      expect(
        pane.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it('narrow: no pane; the one graph region, with its text, closes the left column', async () => {
      renderAt('/onboarding/ai');
      await expectStep(2, 'Ask your contacts');

      expect(
        screen.queryByTestId('onboarding-graph-pane')
      ).not.toBeInTheDocument();
      const regions = screen.getAllByRole('region', { name: 'Your graph' });
      expect(regions).toHaveLength(1);
      const [column] = regions;
      expect(column).toBe(screen.getByTestId('onboarding-graph-text-column'));
      const main = document.querySelector('[data-onboarding-pane]')!;
      expect(main.lastElementChild).toBe(column);
      expect(
        column.querySelectorAll(
          'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).toHaveLength(0);
      expect(
        column.querySelectorAll('[aria-live], [role="status"]')
      ).toHaveLength(0);
      expect(column.className).toMatch(/min-\[800px\]:hidden/);
      expect(column).toHaveTextContent('Your graph fills in as you go');
      expect(column).toHaveTextContent('0 contacts');
      expect(column).toHaveTextContent('Waiting for contacts');
    });
  });

  describe('graph helpers (Story 93.8)', () => {
    /** Step 2 set up both: Claude Desktop connected, Ollama ready after a visit. */
    const setUpBoth = () => {
      setAssistantOutcome({
        kind: 'connected',
        hostId: 'claude-desktop',
        name: 'Claude Desktop',
        skillsFailed: false,
        sharesWithCodex: false,
        untested: false,
      });
      markLocalAiVisited();
      vi.mocked(window.kg.invoke).mockImplementation(
        async (channel: string) => {
          switch (channel) {
            case 'ai:getLocalAIStatus':
              return {
                success: true,
                data: {
                  state: 'ready',
                  model: 'qwen3.5:4b-q4_K_M',
                  found_model: null,
                  ollama_version: '0.12.0',
                  min_version: '0.11.0',
                  total_memory_gb: 16,
                  memory_floor_gb: 8,
                  base_url: 'http://127.0.0.1:11434',
                  host_override_ignored: null,
                  checked_at: '2026-12-11T10:00:00.000Z',
                },
              };
            case 'kg:privacy:listAgentHostGrants':
              return {
                success: true,
                data: [
                  {
                    host_id: 'claude-desktop',
                    state: 'enabled',
                    display_name: null,
                    tool_modes: [],
                    merge_mode: 'off',
                    redacted_fields: [],
                    summaries_only: false,
                  },
                ],
              };
            default:
              return { success: true, data: null };
          }
        }
      );
    };

    /** Every `window.kg` call whose name or channel looks like a write. */
    const kgWrites = () => {
      const writes: string[] = [];
      const visit = (value: unknown, path: string, depth: number) => {
        if (depth > 3 || value === null) return;
        if (vi.isMockFunction(value)) {
          const calls = value.mock.calls as unknown[][];
          const names =
            path === 'kg.invoke'
              ? calls.map((call) => String(call[0]))
              : calls.length > 0
                ? [path]
                : [];
          writes.push(
            ...names.filter((name) =>
              /create|update|delete|remove|merge|upsert|write|approve|set(?!tings:get)/i.test(
                name.replace(/^kg\.user\.updateOnboarding$/, '')
              )
            )
          );
          return;
        }
        if (typeof value === 'object') {
          for (const [key, child] of Object.entries(value)) {
            visit(child, `${path}.${key}`, depth + 1);
          }
        }
      };
      visit(window.kg, 'kg', 0);
      return writes;
    };

    it('wide: both helpers drawn as pills joined to You, with their sentences; no KG write', async () => {
      setViewportWide(true);
      setUpBoth();
      renderAt('/onboarding/ai');
      await expectStep(2, 'Ask your contacts');

      const region = screen.getByRole('region', { name: 'Your graph' });
      const assistant = await screen.findByTestId(
        'onboarding-graph-helper-assistant'
      );
      expect(assistant).toHaveTextContent('Claude Desktop');
      expect(
        await screen.findByTestId('onboarding-graph-helper-localAi')
      ).toHaveTextContent('Ollama');
      expect(region).toContainElement(assistant);
      expect(
        screen.getByTestId('onboarding-graph-helper-edge-assistant')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('onboarding-graph-helper-edge-localAi')
      ).toBeInTheDocument();
      const captions = screen.getByTestId('onboarding-graph-captions');
      expect(captions).toHaveTextContent('Claude Desktop is connected.');
      expect(captions).toHaveTextContent(
        'Local AI is ready, using qwen3.5:4b-q4_K_M.'
      );
      expect(
        region.querySelectorAll(
          'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).toHaveLength(0);
      expect(
        region.querySelectorAll('[aria-live], [role="status"]')
      ).toHaveLength(0);
      // Nothing is announced for nodes.
      expect(screen.getByTestId('onboarding-live-region').textContent).toBe('');
      expect(kgWrites()).toEqual([]);
    });

    it('narrow: the same sentences close the left column', async () => {
      setUpBoth();
      renderAt('/onboarding/ai');
      await expectStep(2, 'Ask your contacts');
      const column = screen.getByTestId('onboarding-graph-text-column');
      await waitFor(() =>
        expect(column).toHaveTextContent('Claude Desktop is connected.')
      );
      await waitFor(() =>
        expect(column).toHaveTextContent(
          'Local AI is ready, using qwen3.5:4b-q4_K_M.'
        )
      );
      expect(screen.queryByTestId('onboarding-graph-helpers')).toBeNull();
    });
  });

  it('records step 1 on entry', async () => {
    renderAt('/welcome');
    await expectStep(1, 'Bring your contacts in');
    await waitFor(() =>
      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(1, false)
    );
  });

  it('walks step 1 → 2 → guide → 3 with focus, title and one live region throughout', async () => {
    renderAt('/welcome');
    await expectStep(1, 'Bring your contacts in');
    const region = screen.getByTestId('onboarding-live-region');
    expect(screen.getByTestId('onboarding-privacy')).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-back')).not.toBeInTheDocument();

    // Step 1 Skip → step 2 (Skip shows once the count read resolves)
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await expectStep(2, 'Ask your contacts');
    expect(screen.getByTestId('location')).toHaveTextContent('/onboarding/ai');
    expect(screen.queryByTestId('onboarding-privacy')).not.toBeInTheDocument();
    expect(screen.getByTestId('onboarding-live-region')).toBe(region);
    await waitFor(() =>
      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(2, false)
    );

    // Open the local AI guide from step 2: it shows step 2
    const writesBeforeGuide = vi.mocked(window.kg.user.updateOnboarding).mock
      .calls.length;
    fireEvent.click(
      screen.getByRole('button', { name: 'Fully local with Ollama' })
    );
    await expectStep(2, 'Set up local AI');
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/onboarding/local-ai'
    );
    expect(screen.queryByTestId('onboarding-skip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-privacy')).not.toBeInTheDocument();
    expect(screen.getByTestId('onboarding-live-region')).toBe(region);

    // Guide Continue → step 3
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await expectStep(3, 'Setup complete');
    expect(screen.getByTestId('onboarding-privacy')).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-live-region')).toBe(region);
    // The guide recorded nothing; step 3 recorded itself
    const calls = vi
      .mocked(window.kg.user.updateOnboarding)
      .mock.calls.slice(writesBeforeGuide);
    expect(calls).toEqual([[3, false]]);

    // Step 3 has Back only, to step 2
    expect(screen.queryByTestId('onboarding-skip')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await expectStep(2, 'Ask your contacts');
  });

  it('step 2 Back returns to step 1 and Skip goes to step 3', async () => {
    renderAt('/onboarding/ai');
    await expectStep(2, 'Ask your contacts');

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await expectStep(1, 'Bring your contacts in');

    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await expectStep(2, 'Ask your contacts');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await expectStep(3, 'Setup complete');
  });

  describe('guides', () => {
    it.each([
      ['/onboarding/assistant', 'Connect an assistant'],
      ['/onboarding/local-ai', 'Set up local AI'],
    ])(
      '%s opened from step 3 shows step 3 and Back returns to step 3',
      async (pathname, title) => {
        renderAt({ pathname, state: { openerStep: 3 } });
        await expectStep(3, title);

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        await expectStep(3, 'Setup complete');
      }
    );

    it.each([
      ['Connect an assistant', 'Back'],
      ['Set up local AI', 'Continue'],
    ])(
      'step 3\'s "%s" tile button opens its guide as step 3; %s returns to step 3',
      async (button, exit) => {
        // Story 93.9 (FR-L31): the option not chosen stays available.
        renderAt('/onboarding/complete');
        await expectStep(3, 'Setup complete');

        fireEvent.click(await screen.findByRole('button', { name: button }));
        await expectStep(3, button);

        fireEvent.click(screen.getByRole('button', { name: exit }));
        await expectStep(3, 'Setup complete');
        expect(window.kg.user.updateOnboarding).not.toHaveBeenCalledWith(
          3,
          true
        );
      }
    );

    it('defaults to step 2 without router state, Back returns to step 2', async () => {
      renderAt('/onboarding/assistant');
      await expectStep(2, 'Connect an assistant');
      expect(window.kg.user.updateOnboarding).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      await expectStep(2, 'Ask your contacts');
    });

    it('opens the assistant guide from step 2 with the opener in router state', async () => {
      renderAt('/onboarding/ai');
      await expectStep(2, 'Ask your contacts');

      // Story 93.7: the assistant row opens the guide.
      fireEvent.click(
        screen.getByRole('button', { name: 'An assistant you already have' })
      );
      await expectStep(2, 'Connect an assistant');
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      await expectStep(3, 'Setup complete');
    });
  });

  describe('step 3 exits', () => {
    it.each([
      ['Open the graph', '/network'],
      ['Open contacts', '/contacts'],
    ])(
      '"%s" sets onboarding_completed and opens %s',
      async (label, route) => {
        renderAt('/onboarding/complete');
        await expectStep(3, 'Setup complete');

        fireEvent.click(screen.getByRole('button', { name: label }));

        // Navigate first (DW-1205). The spied navigateClassic never leaves
        // step 3, so the completion lands through the fallback timer.
        expect(mockNavigateClassic).toHaveBeenCalledWith(route);
        expect(window.kg.user.updateOnboarding).not.toHaveBeenCalledWith(
          3,
          true
        );
        await waitFor(
          () =>
            expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(
              3,
              true
            ),
          { timeout: 6000 }
        );
      },
      15_000
    );

    it('renders "Open the graph" primary and "Open contacts" outline', async () => {
      renderAt('/onboarding/complete');
      await expectStep(3, 'Setup complete');
      expect(screen.getByTestId('onboarding-open-graph').className).toMatch(
        /bg-setup-accent-orange/
      );
      expect(screen.getByTestId('onboarding-open-contacts').className).toMatch(
        /border/
      );
    });
  });

  it('names no hidden source anywhere in the step-1 frame (Story 93.3)', async () => {
    renderAt('/welcome');
    await expectStep(1, 'Bring your contacts in');
    await screen.findByRole('button', { name: 'Skip' });

    const pattern = new RegExp(HIDDEN_SOURCES.join('|'), 'i');
    expect(document.body.textContent).not.toMatch(pattern);
  });

  it('feeds the stored contact count to the step-1 footer (Story 93.3)', async () => {
    window.kg.entity.getByType = vi.fn().mockResolvedValue({
      success: true,
      data: { entities: [], total: 3 },
    });
    renderAt('/welcome');
    await expectStep(1, 'Bring your contacts in');

    const proceed = await screen.findByTestId('onboarding-continue');
    expect(proceed).toHaveTextContent('Continue with 3 contacts');
    expect(screen.queryByTestId('onboarding-skip')).not.toBeInTheDocument();
    expect(window.kg.entity.getByType).toHaveBeenCalledWith({
      type: 'Contact',
      lightweight: true,
      limit: 1,
    });
  });

  describe('hidden legacy routes (AD-31, Story 93.3)', () => {
    it.each(['/onboarding/gmail', '/onboarding/linkedin'])(
      '%s redirects to step 1 while its source is hidden',
      async (path) => {
        renderAt(path);
        await expectStep(1, 'Bring your contacts in');
        expect(screen.getByTestId('location')).toHaveTextContent('/welcome');
      }
    );

    it.each(['/onboarding/gmail', '/onboarding/linkedin'])(
      '%s redirects to the dashboard once onboarding is completed',
      async (path) => {
        renderAt(path, { isCompleted: true, resumeStep: 3 });
        expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
      }
    );
  });

  it('redirects every onboarding route to the dashboard once completed', async () => {
    renderAt('/onboarding/ai', { isCompleted: true, resumeStep: 3 });
    expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-frame')).not.toBeInTheDocument();
  });

  describe('language control (step 1)', () => {
    it('is labelled, lists each language in its own language with lang, and sets <html lang> live', async () => {
      renderAt('/welcome');
      await expectStep(1, 'Bring your contacts in');

      const select = screen.getByRole('combobox', { name: 'Language' });
      const options = Array.from(
        select.querySelectorAll('option')
      ) as HTMLOptionElement[];
      expect(options.map((o) => [o.value, o.lang, o.textContent])).toEqual([
        ['en', 'en', 'English'],
        ['fr', 'fr', 'Français'],
      ]);
      expect(document.documentElement.lang).toBe('en');

      select.focus();
      fireEvent.change(select, { target: { value: 'fr' } });

      await waitFor(() => expect(document.documentElement.lang).toBe('fr'));
      await waitFor(() =>
        expect(document.title).toBe(
          'Étape 1 sur 3 : Importez vos contacts — PersonalFLOW'
        )
      );
      // A language change does not pull focus off the control
      expect(select).toHaveFocus();

      await changeLanguage('en');
      expect(document.documentElement.lang).toBe('en');
    });

    it('is shown on step 1 only', async () => {
      renderAt('/onboarding/ai');
      await expectStep(2, 'Ask your contacts');
      expect(screen.queryByTestId('language-selector')).not.toBeInTheDocument();
    });
  });

  describe('live region', () => {
    const Announcer: React.FC<{ message: string }> = ({ message }) => {
      const { announce } = useOnboardingFrame();
      return (
        <button type="button" onClick={() => announce(message)}>
          announce
        </button>
      );
    };

    const Step: React.FC = () => (
      <Announcer message="12 contacts added. Continue is available." />
    );

    it('announces one message per outcome through the single polite region', () => {
      render(
        <MemoryRouter initialEntries={['/x']}>
          <Routes>
            <Route element={<OnboardingFrame />}>
              <Route path="/x" element={<Step />} />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      const region = screen.getByTestId('onboarding-live-region');
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toHaveTextContent('');

      fireEvent.click(screen.getByRole('button', { name: 'announce' }));
      expect(region.textContent).toBe(
        '12 contacts added. Continue is available.'
      );

      // The same outcome again still changes the text, so it is re-announced
      fireEvent.click(screen.getByRole('button', { name: 'announce' }));
      expect(region.textContent).not.toBe(
        '12 contacts added. Continue is available.'
      );
      expect(region.textContent?.trim()).toBe(
        '12 contacts added. Continue is available.'
      );
      expect(politeRegions()).toHaveLength(1);
    });
  });
});
