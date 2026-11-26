// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 71.9 — a pending host's first-call notice: the root listener
 * receives `app:open-agent-access` and routes to Settings through
 * `navigateClassic` with router state; the Settings page then opens
 * Integrations (clearing any search) once per location entry and scrolls
 * the AI Agent Access card into view. Real uiStore and router registration.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';
import { useOpenAgentAccess } from '../../../../src/renderer/src/hooks/app/useOpenAgentAccess';
import { useClassicRouterRegistration } from '../../../../src/renderer/src/layout/useClassicRouterRegistration';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import {
  AGENT_ACCESS_SECTION_TEST_ID,
  isAgentAccessRouterState,
} from '../../../../src/renderer/src/pages/settings/agentAccessNavigation';
import { useAgentAccessRouterTarget } from '../../../../src/renderer/src/pages/settings/useAgentAccessRouterTarget';
import { OPEN_AGENT_ACCESS_EVENT } from '../../../../src/shared/ipcChannelAllowlist';

type Callback = (data?: unknown) => void;

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return (
    <div data-testid="location">
      {location.pathname}|
      {isAgentAccessRouterState(location.state) ? 'agent-access' : 'none'}
    </div>
  );
};

interface ProbeProps {
  setActiveTab: (tab: string) => void;
  clearSearch: () => void;
  /** False while the page is still on its loading skeleton. */
  showCard?: boolean;
}

const SettingsProbe: React.FC<ProbeProps> = ({
  setActiveTab,
  clearSearch,
  showCard = true,
}) => {
  useAgentAccessRouterTarget({ setActiveTab, clearSearch });
  return showCard ? <div data-testid={AGENT_ACCESS_SECTION_TEST_ID} /> : null;
};

const Root: React.FC<ProbeProps & { mounted?: boolean }> = ({
  mounted = true,
  ...props
}) => {
  useClassicRouterRegistration();
  useOpenAgentAccess();
  const location = useLocation();
  return (
    <>
      <LocationProbe />
      {mounted && location.pathname === '/settings' && (
        <SettingsProbe {...props} />
      )}
    </>
  );
};

describe('useOpenAgentAccess (Story 71.9)', () => {
  let listeners: Map<string, Callback>;
  let setActiveTab: ReturnType<typeof vi.fn>;
  let clearSearch: ReturnType<typeof vi.fn>;
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, callback: Callback) => {
        listeners.set(channel, callback);
        return () => listeners.delete(channel);
      }
    );
    useUIStore.setState({ viewMode: 'classic' });
    setActiveTab = vi.fn();
    clearSearch = vi.fn();
    scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView =
      scrollIntoView as unknown as HTMLElement['scrollIntoView'];
  });

  it('routes to Settings, opens Integrations once and scrolls to AI Agent Access', () => {
    render(
      <MemoryRouter initialEntries={['/contacts']}>
        <Root setActiveTab={setActiveTab} clearSearch={clearSearch} />
      </MemoryRouter>
    );
    expect(screen.getByTestId('location')).toHaveTextContent('/contacts|none');

    act(() => listeners.get(OPEN_AGENT_ACCESS_EVENT)?.());

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/settings|agent-access'
    );
    expect(clearSearch).toHaveBeenCalledTimes(1);
    expect(setActiveTab).toHaveBeenCalledWith('integrations');
    expect(setActiveTab).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  describe('the card renders late (a fresh window still loading)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps retrying and scrolls once the card appears in a later render', () => {
      const props = { setActiveTab, clearSearch };
      const { rerender } = render(
        <MemoryRouter initialEntries={['/contacts']}>
          <Root {...props} showCard={false} />
        </MemoryRouter>
      );
      act(() => listeners.get(OPEN_AGENT_ACCESS_EVENT)?.());
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(setActiveTab).toHaveBeenCalledWith('integrations');

      rerender(
        <MemoryRouter initialEntries={['/contacts']}>
          <Root {...props} showCard />
        </MemoryRouter>
      );
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('unmounting Settings cancels the pending retry', () => {
      const props = { setActiveTab, clearSearch };
      const { rerender } = render(
        <MemoryRouter initialEntries={['/contacts']}>
          <Root {...props} showCard={false} />
        </MemoryRouter>
      );
      act(() => listeners.get(OPEN_AGENT_ACCESS_EVENT)?.());
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      rerender(
        <MemoryRouter initialEntries={['/contacts']}>
          <Root {...props} showCard={false} mounted={false} />
        </MemoryRouter>
      );
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('leaves Graph mode on the way', () => {
    useUIStore.getState().switchToGraph();
    render(
      <MemoryRouter initialEntries={['/network']}>
        <Root setActiveTab={setActiveTab} clearSearch={clearSearch} />
      </MemoryRouter>
    );
    act(() => listeners.get(OPEN_AGENT_ACCESS_EVENT)?.());
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/settings|agent-access'
    );
  });

  it('a Settings visit without the router state opens no tab', () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Root setActiveTab={setActiveTab} clearSearch={clearSearch} />
      </MemoryRouter>
    );
    expect(setActiveTab).not.toHaveBeenCalled();
    expect(clearSearch).not.toHaveBeenCalled();
  });
});
