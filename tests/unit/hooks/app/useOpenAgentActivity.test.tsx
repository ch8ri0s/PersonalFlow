// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 70.6 — the tray's Agent Activity: the root listener receives
 * `app:open-agent-activity` and routes to Settings through `navigateClassic`
 * (the one way to a shell route, AD-116) with router state the Settings page
 * reads once mounted, which opens Agent Activity (71.6). Real uiStore and
 * router registration.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';
import { useOpenAgentActivity } from '../../../../src/renderer/src/hooks/app/useOpenAgentActivity';
import { useClassicRouterRegistration } from '../../../../src/renderer/src/layout/useClassicRouterRegistration';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { isAgentActivityRouterState } from '../../../../src/renderer/src/pages/settings/settingsNavigation';
import { OPEN_AGENT_ACTIVITY_EVENT } from '../../../../src/shared/ipcChannelAllowlist';

type Callback = (data?: unknown) => void;

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return (
    <div data-testid="location">
      {location.pathname}|
      {isAgentActivityRouterState(location.state) ? 'agentActivity' : 'none'}
    </div>
  );
};

const Root: React.FC = () => {
  useClassicRouterRegistration();
  useOpenAgentActivity();
  return <LocationProbe />;
};

describe('useOpenAgentActivity (Story 70.6)', () => {
  let listeners: Map<string, Callback>;

  beforeEach(() => {
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, callback: Callback) => {
        listeners.set(channel, callback);
        return () => listeners.delete(channel);
      }
    );
    useUIStore.setState({ viewMode: 'classic' });
  });

  it('routes to Settings with the Agent Activity router state (Story 71.6)', () => {
    render(
      <MemoryRouter initialEntries={['/contacts']}>
        <Root />
      </MemoryRouter>
    );
    expect(screen.getByTestId('location')).toHaveTextContent('/contacts|none');

    act(() => listeners.get(OPEN_AGENT_ACTIVITY_EVENT)?.());

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/settings|agentActivity'
    );
  });

  it('leaves Graph mode on the way', () => {
    useUIStore.getState().switchToGraph();
    render(
      <MemoryRouter initialEntries={['/network']}>
        <Root />
      </MemoryRouter>
    );
    act(() => listeners.get(OPEN_AGENT_ACTIVITY_EVENT)?.());
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/settings|agentActivity'
    );
  });
});
