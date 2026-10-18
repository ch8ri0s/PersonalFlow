// SPDX-License-Identifier: EUPL-1.2
/**
 * ReconnectSuggestionsList — slice 1-reconnect-ui (AC-002, AC-003, AC-004,
 * AC-006). Translates with a real i18next instance loaded from en.json so a
 * missing key shows up as a raw key.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EngagementSuggestion } from '../../../../src/renderer/src/components/intelligence/types/connectionRecommendationTypes';

vi.mock('react-i18next', async () => {
  const i18next = (await import('i18next')).default;
  const en = (await import('../../../../src/renderer/src/i18n/locales/en.json'))
    .default;
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  const t = i18n.t.bind(i18n);
  return {
    useTranslation: () => ({ t, i18n }),
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
});

const { mockNavigate, mockHook } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  mockHook: vi.fn(),
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useReconnectSuggestions',
  () => ({ useReconnectSuggestions: (...a: unknown[]) => mockHook(...a) })
);

import { ReconnectSuggestionsList } from '../../../../src/renderer/src/components/ContactIntelligence/ReconnectSuggestionsList';

function make(
  id: string,
  name: string,
  urgency: EngagementSuggestion['urgency'],
  days: number
): EngagementSuggestion {
  return {
    id,
    contactId: `contact-${id}`,
    contactName: name,
    suggestionType: 'reconnect',
    urgency,
    titleKey: 'suggestions.reconnect.title',
    descriptionKey: 'suggestions.reconnect.description',
    descriptionParams: { name, days },
    context: { daysSinceContact: days, recencySource: 'verification' },
    recommendedActions: [
      { actionKey: 'suggestions.action.email', channel: 'email' },
      { actionKey: 'suggestions.action.phone', channel: 'phone' },
    ],
  };
}

beforeEach(() => {
  mockNavigate.mockReset();
  mockHook.mockReset();
});

describe('ReconnectSuggestionsList', () => {
  it('renders localized title, description, urgency text and first action', () => {
    mockHook.mockReturnValue({
      suggestions: [make('s1', 'Ada Lovelace', 'high', 400)],
      loading: false,
      error: null,
    });

    render(<ReconnectSuggestionsList />);

    const row = screen.getByTestId('reconnect-suggestion-s1');
    expect(within(row).getByText('Reconnect with Ada Lovelace')).toBeTruthy();
    expect(
      within(row).getByText(
        "It's been 400 days since you last connected with Ada Lovelace."
      )
    ).toBeTruthy();
    expect(within(row).getByText('High priority')).toBeTruthy();
    expect(within(row).getByText('Send a follow-up email')).toBeTruthy();
    expect(within(row).queryByText('Give them a call')).toBeNull();
  });

  it('keeps each row bound to its suggestion id when the order changes', () => {
    const a = make('a', 'Ann', 'high', 400);
    const b = make('b', 'Bob', 'low', 100);
    mockHook.mockReturnValue({
      suggestions: [a, b],
      loading: false,
      error: null,
    });
    const { rerender } = render(<ReconnectSuggestionsList />);
    const before = screen.getByTestId('reconnect-suggestion-a');

    mockHook.mockReturnValue({
      suggestions: [b, a],
      loading: false,
      error: null,
    });
    rerender(<ReconnectSuggestionsList />);

    expect(screen.getByTestId('reconnect-suggestion-a')).toBe(before);
  });

  it('opens the contact from a keyboard-operable named button', async () => {
    mockHook.mockReturnValue({
      suggestions: [make('s1', 'Ada Lovelace', 'medium', 200)],
      loading: false,
      error: null,
    });
    render(<ReconnectSuggestionsList />);

    const button = screen.getByRole('button', {
      name: 'Open Ada Lovelace to reconnect',
    });
    button.focus();
    await userEvent.keyboard('{Enter}');

    expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-s1');
  });

  it('falls back to a generic label when the contact has no name', () => {
    const s = make('s1', 'x', 'low', 10);
    s.contactName = null;
    s.descriptionParams = { name: null, days: 10 };
    mockHook.mockReturnValue({ suggestions: [s], loading: false, error: null });
    render(<ReconnectSuggestionsList />);

    expect(
      screen.getByRole('button', { name: 'Open Unnamed contact to reconnect' })
    ).toBeTruthy();
  });

  it('shows a loading state', () => {
    mockHook.mockReturnValue({ suggestions: [], loading: true, error: null });
    render(<ReconnectSuggestionsList />);
    expect(screen.getByTestId('reconnect-loading')).toBeTruthy();
  });

  it('shows an error, never the empty state, when the call failed', () => {
    mockHook.mockReturnValue({
      suggestions: [],
      loading: false,
      error: 'boom',
    });
    render(<ReconnectSuggestionsList />);
    expect(screen.getByRole('alert').textContent).toContain('boom');
    expect(screen.queryByTestId('reconnect-empty')).toBeNull();
  });

  it('shows the empty state when there is nothing to reconnect', () => {
    mockHook.mockReturnValue({ suggestions: [], loading: false, error: null });
    render(<ReconnectSuggestionsList />);
    expect(screen.getByTestId('reconnect-empty').textContent).toBe(
      'No contacts need reconnecting right now.'
    );
  });
});

describe('recheckQueue reconnect locale keys', () => {
  const load = (l: string) =>
    JSON.parse(
      fs.readFileSync(
        path.resolve(
          __dirname,
          `../../../../src/renderer/src/i18n/locales/${l}.json`
        ),
        'utf8'
      )
    ).recheckQueue;

  it('has identical key sets in en and fr', () => {
    const keys = (o: Record<string, unknown>, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null
          ? keys(v as Record<string, unknown>, `${p}${k}.`)
          : [`${p}${k}`]
      );
    const en = keys(load('en')).sort();
    expect(en).toContain('reconnect.empty');
    expect(en).toContain('tabs.reconnect');
    expect(keys(load('fr')).sort()).toEqual(en);
  });
});
