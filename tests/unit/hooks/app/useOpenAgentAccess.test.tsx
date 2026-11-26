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
import { describe, it, expect, vi, beforeEach } from 'vitest';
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

const SettingsProbe: React.FC<{
  setActiveTab: (tab: string) => void;
  clearSearch: () => void;
}> = ({ setActiveTab, clearSearch }) => {
  useAgentAccessRouterTarget({ setActiveTab, clearSearch });
  return <div data-testid={AGENT_ACCESS_SECTION_TEST_ID} />;
};

const Root: React.FC<{
  setActiveTab: (tab: string) => void;
  clearSearch: () => void;
}> = (props) => {
  useClassicRouterRegistration();
  useOpenAgentAccess();
  const location = useLocation();
  return (
    <>
      <LocationProbe />
      {location.pathname === '/settings' && <SettingsProbe {...props} />}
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
