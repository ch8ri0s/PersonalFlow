// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.4 — "How can I reach {name}?" on the contact profile: the search
 * runs only on "Find a way", the best path shows "Ask {first} first" with
 * linked steps (a shared employer as its own step), alternatives switch,
 * and the already-known, no-origin and no-path states. Results are
 * announced politely; a matching `kg:change` searches again.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

type Listener = (
  changes: Array<{ entityId: string; entityIds?: string[]; operation: string }>
) => void;

const mocks = vi.hoisted(() => ({
  findAllPaths: vi.fn(),
  getBatch: vi.fn(),
  getKnownPersonally: vi.fn(),
  listeners: new Set<Listener>(),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  searchClient: { findAllPaths: mocks.findAllPaths },
  entityDirectClient: { getBatch: mocks.getBatch },
  kgRelationClient: {
    getKnownPersonally: mocks.getKnownPersonally,
    setKnownPersonally: vi.fn(),
  },
}));
vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (_type: string, cb: Listener) => {
      mocks.listeners.add(cb);
      return () => mocks.listeners.delete(cb);
    },
  },
}));

import { IntroPathCard } from '../../../../../src/renderer/src/components/ContactDetail/introPaths/IntroPathCard';
import { RECORD_REFRESH_DEBOUNCE_MS } from '../../../../../src/renderer/src/hooks/domain/useRecordChangeRefresh';
import { deepTransformKeysToCamel } from '../../../../../src/renderer/src/ipc/transforms';
import type {
  IntroPath,
  IntroPathsResult,
} from '../../../../../src/services/kg/SearchService.types';

const BEN = 'contact-ben';

const people: Record<string, Record<string, string>> = {
  'contact-ana': { displayName: 'Ana Ruiz', firstName: 'Ana' },
  'contact-dan': { displayName: 'Dan Moss', firstName: 'Dan' },
  'company-acme': { name: 'Acme' },
  [BEN]: { displayName: 'Ben Ortiz', firstName: 'Ben' },
};

const viaAcme: IntroPath = {
  path: ['contact-ana', 'company-acme', BEN],
  relations: [
    {
      id: 'w-ana',
      from_entity_id: 'contact-ana',
      to_entity_id: 'company-acme',
      relation_type: 'works_at',
    },
    {
      id: 'w-ben',
      from_entity_id: BEN,
      to_entity_id: 'company-acme',
      relation_type: 'works_at',
    },
  ],
  introductions: 1,
  weight: 3,
};
const danManagesBen: IntroPath = {
  path: ['contact-dan', BEN],
  relations: [
    {
      id: 'r-dan',
      from_entity_id: BEN,
      to_entity_id: 'contact-dan',
      relation_type: 'reports_to',
    },
  ],
  introductions: 1,
  weight: 1,
};

// Typed as the main-side result and passed through the typed client's
// snake→camel transform, so a renamed backend key fails here.
const answer = (overrides: Partial<IntroPathsResult> = {}) => {
  const result: IntroPathsResult = {
    found: true,
    paths: [viaAcme, danManagesBen],
    totalPathsFound: 2,
    ask_first_id: 'contact-ana',
    already_known: false,
    no_origins: false,
    ...overrides,
  };
  return { success: true, data: deepTransformKeysToCamel(result) };
};

function renderCard() {
  return render(
    <MemoryRouter>
      <IntroPathCard contactId={BEN} contactName="Ben Ortiz" />
    </MemoryRouter>
  );
}

const status = () => screen.getByRole('status');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listeners.clear();
  mocks.getKnownPersonally.mockResolvedValue({
    success: true,
    data: { contactId: BEN, knownPersonally: false },
  });
  mocks.getBatch.mockImplementation(({ ids }: { ids: string[] }) =>
    Promise.resolve({
      success: true,
      data: ids.map((id) => ({ id, ...people[id] })),
    })
  );
  mocks.findAllPaths.mockResolvedValue(answer());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('IntroPathCard', () => {
  it('waits for "Find a way" before searching', async () => {
    renderCard();

    expect(
      screen.getByRole('heading', { name: 'How can I reach Ben Ortiz?' })
    ).toBeInTheDocument();
    await waitFor(() => expect(mocks.getKnownPersonally).toHaveBeenCalled());
    expect(mocks.findAllPaths).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Find a way' })).toBeVisible();
  });

  it('shows the best path with "Ask {first} first" and linked steps', async () => {
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));

    expect(await screen.findByText('Ask Ana first')).toBeInTheDocument();
    expect(mocks.findAllPaths).toHaveBeenCalledWith({
      from_entity_id: undefined,
      to_entity_id: BEN,
      max_depth: 4,
      max_paths: 5,
    });
    const first = screen.getByRole('link', {
      name: 'Ask Ana Ruiz first. Ana Ruiz works at Acme.',
    });
    expect(first).toHaveAttribute('href', '/contacts/contact-ana');
    expect(
      screen.getByRole('link', { name: 'Open Acme, shared employer' })
    ).toHaveAttribute('href', '/companies/company-acme');
    expect(
      screen.getByRole('link', { name: 'Open Ben Ortiz' })
    ).toHaveAttribute('href', `/contacts/${BEN}`);
    expect(screen.getByText('employs')).toBeInTheDocument();
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(status()).toHaveTextContent(
      'Ask Ana Ruiz first. Ana Ruiz works at Acme.'
    );
  });

  it('switches to an alternative path', async () => {
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));
    await screen.findByText('Ask Ana first');

    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Select a path' }),
      { button: 0, ctrlKey: false }
    );
    fireEvent.click(await screen.findByText('Alternative 1'));

    expect(await screen.findByText('Ask Dan first')).toBeInTheDocument();
    // reports_to(Ben, Dan) read from Dan's side.
    expect(screen.getByText('manages')).toBeInTheDocument();
  });

  it('says so when the user already knows the contact, without searching', async () => {
    mocks.getKnownPersonally.mockResolvedValue({
      success: true,
      data: { contactId: BEN, knownPersonally: true },
    });
    renderCard();

    expect(
      await screen.findByText('You already know Ben Ortiz.', { selector: 'p' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find a way' })).toBeNull();
    expect(mocks.findAllPaths).not.toHaveBeenCalled();
    // A profile load announces nothing: the user did not ask.
    expect(status()).toHaveTextContent('');
  });

  it('offers "Mark people you know" when nobody is marked', async () => {
    mocks.findAllPaths.mockResolvedValue(
      answer({ found: false, paths: [], no_origins: true, ask_first_id: null })
    );
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByRole('link', { name: 'Mark people you know' })
    ).toHaveAttribute('href', '/contacts');
    expect(status()).toHaveTextContent(
      'Mark the people you know to find who could introduce you.'
    );
  });

  it('says there is no path within 4 introductions', async () => {
    mocks.findAllPaths.mockResolvedValue(
      answer({ found: false, paths: [], ask_first_id: null })
    );
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('No path within 4 introductions.', {
        selector: 'p',
      })
    ).toBeInTheDocument();
  });

  it('reports a failed search', async () => {
    mocks.findAllPaths.mockResolvedValue({ success: false, error: 'boom' });
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('Could not find a way. Try again.', {
        selector: 'p',
      })
    ).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: 'Find a way' })).toBeNull();

    mocks.findAllPaths.mockResolvedValue(answer());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ask Ana first')).toBeInTheDocument();
    expect(mocks.findAllPaths).toHaveBeenCalledTimes(2);
  });

  it('shows loading, not a stale "no path", while a retry runs', async () => {
    mocks.findAllPaths.mockResolvedValue({ success: false, error: 'boom' });
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));
    await screen.findByRole('button', { name: 'Try again' });

    let settle: (value: unknown) => void = () => {};
    mocks.findAllPaths.mockImplementation(
      () => new Promise((resolve) => (settle = resolve))
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText('Finding connection path...')
    ).toBeInTheDocument();
    expect(screen.queryByText('No path within 4 introductions.')).toBeNull();
    expect(status()).not.toHaveTextContent('No path');
    expect(status()).not.toHaveTextContent('Could not find a way');

    await act(async () => settle(answer()));
    expect(await screen.findByText('Ask Ana first')).toBeInTheDocument();
  });

  it('words person relations as a sentence in the accessible name', async () => {
    mocks.findAllPaths.mockResolvedValue(
      answer({
        paths: [
          {
            path: ['contact-ana', BEN],
            relations: [
              {
                id: 'r-col',
                from_entity_id: BEN,
                to_entity_id: 'contact-ana',
                relation_type: 'colleague_of',
              },
            ],
            introductions: 1,
            weight: 1,
          },
        ],
      })
    );
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByRole('link', {
        name: 'Ask Ana Ruiz first. Ana Ruiz is a colleague of Ben Ortiz.',
      })
    ).toBeInTheDocument();
    // The arrow keeps the short label.
    expect(screen.getByText('colleague of')).toBeInTheDocument();
  });

  it('searches again on a change to the contact, only after a search', async () => {
    renderCard();
    await waitFor(() => expect(mocks.listeners.size).toBeGreaterThan(0));
    const touchBen = () =>
      act(() => {
        for (const listener of mocks.listeners) {
          listener([{ entityId: BEN, operation: 'updated' }]);
        }
      });

    touchBen();
    await new Promise((r) => setTimeout(r, RECORD_REFRESH_DEBOUNCE_MS + 50));
    expect(mocks.findAllPaths).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));
    await screen.findByText('Ask Ana first');
    expect(mocks.findAllPaths).toHaveBeenCalledTimes(1);

    touchBen();
    await waitFor(() => expect(mocks.findAllPaths).toHaveBeenCalledTimes(2));
  });
});
