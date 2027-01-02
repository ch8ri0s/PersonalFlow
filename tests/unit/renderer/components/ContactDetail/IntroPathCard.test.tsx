// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.4 — "How can I reach {name}?" on the contact profile: the search
 * runs only on "Find a way", the best path shows "Ask {first} first" with
 * linked steps (a shared employer as its own step), alternatives switch,
 * and the already-known, no-origin and no-path states. Results are
 * announced politely; a matching `kg:change` searches again.
 *
 * Story 95.5 — the company kind: known employees first ("You already know
 * {name} there"), "Ask {first} first to reach {employee}", the
 * no-employees state, and no "I know them" read.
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
  subscribedTypes: [] as string[],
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
    subscribe: (type: string, cb: Listener) => {
      mocks.subscribedTypes.push(type);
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
  'contact-cleo': { displayName: 'Cleo Diaz', firstName: 'Cleo' },
  'contact-eve': { displayName: 'Eve Lund', firstName: 'Eve' },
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
    target_kind: 'contact',
    known_employee_ids: [],
    no_employees: false,
    ...overrides,
  };
  return { success: true, data: deepTransformKeysToCamel(result) };
};

function renderCard() {
  return render(
    <MemoryRouter>
      <IntroPathCard target={{ kind: 'contact', id: BEN, name: 'Ben Ortiz' }} />
    </MemoryRouter>
  );
}

const status = () => screen.getByRole('status');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listeners.clear();
  mocks.subscribedTypes = [];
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

  it('says there is no path within 4 introductions and offers "Mark people you know"', async () => {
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
    expect(
      screen.getByRole('link', { name: 'Mark people you know' })
    ).toHaveAttribute('href', '/contacts');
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

  it('moves focus to the card heading when "Find a way" and "Try again" start a search', async () => {
    mocks.findAllPaths.mockResolvedValue({ success: false, error: 'boom' });
    renderCard();
    const heading = screen.getByRole('heading', {
      name: 'How can I reach Ben Ortiz?',
    });
    const find = await screen.findByRole('button', { name: 'Find a way' });
    find.focus();
    fireEvent.click(find);
    // The pressed button is gone; focus is on the heading, not the page.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Find a way' })).toBeNull()
    );
    expect(document.activeElement).toBe(heading);
    expect(heading).toHaveAttribute('tabindex', '-1');

    const retry = await screen.findByRole('button', { name: 'Try again' });
    retry.focus();
    mocks.findAllPaths.mockReturnValue(new Promise(() => {}));
    fireEvent.click(retry);
    await screen.findByText('Finding connection path...');
    expect(document.activeElement).toBe(heading);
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
    expect(mocks.subscribedTypes).toContain('contact');
    expect(mocks.subscribedTypes).not.toContain('company');
  });
});

describe('IntroPathCard — company target (Story 95.5)', () => {
  const ACME = 'company-acme';
  const anaToBen: IntroPath = {
    path: ['contact-ana', BEN],
    relations: [
      {
        id: 'r-col',
        from_entity_id: 'contact-ana',
        to_entity_id: BEN,
        relation_type: 'colleague_of',
      },
    ],
    introductions: 1,
    weight: 1,
  };
  const danToEve: IntroPath = {
    path: ['contact-dan', 'contact-eve'],
    relations: [
      {
        id: 'r-dan',
        from_entity_id: 'contact-dan',
        to_entity_id: 'contact-eve',
        relation_type: 'knows',
      },
    ],
    introductions: 1,
    weight: 2,
  };
  const companyAnswer = (overrides: Partial<IntroPathsResult> = {}) =>
    answer({
      paths: [anaToBen, danToEve],
      target_kind: 'company',
      known_employee_ids: [],
      ...overrides,
    });

  function renderCompanyCard() {
    return render(
      <MemoryRouter>
        <IntroPathCard target={{ kind: 'company', id: ACME, name: 'Acme' }} />
      </MemoryRouter>
    );
  }

  it('waits for "Find a way" and never reads "I know them"', async () => {
    renderCompanyCard();

    expect(
      screen.getByRole('heading', {
        name: 'How can I reach someone at Acme?',
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find a way' })).toBeVisible();
    expect(mocks.findAllPaths).not.toHaveBeenCalled();
    expect(mocks.getKnownPersonally).not.toHaveBeenCalled();
  });

  it('shows "Ask {first} first to reach {employee}" and switches employee', async () => {
    mocks.findAllPaths.mockResolvedValue(companyAnswer());
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('Ask Ana first to reach Ben Ortiz')
    ).toBeInTheDocument();
    expect(mocks.findAllPaths).toHaveBeenCalledWith(
      expect.objectContaining({ to_entity_id: ACME })
    );
    expect(
      screen.getByRole('link', { name: 'Open Ben Ortiz' })
    ).toHaveAttribute('href', `/contacts/${BEN}`);
    expect(status()).toHaveTextContent(
      'Ask Ana Ruiz first to reach Ben Ortiz.'
    );

    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Select a path' }),
      { button: 0, ctrlKey: false }
    );
    fireEvent.click(await screen.findByText('Alternative 1'));
    expect(
      await screen.findByText('Ask Dan first to reach Eve Lund')
    ).toBeInTheDocument();
    expect(mocks.getKnownPersonally).not.toHaveBeenCalled();
  });

  it('lists known employees first, each a link, then the paths', async () => {
    mocks.findAllPaths.mockResolvedValue(
      companyAnswer({ known_employee_ids: ['contact-cleo'] })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    const known = await screen.findByRole('link', {
      name: 'You already know Cleo Diaz there',
    });
    expect(known).toHaveAttribute('href', '/contacts/contact-cleo');
    const askFirst = await screen.findByTestId('intro-ask-first');
    expect(
      known.compareDocumentPosition(askFirst) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(status()).toHaveTextContent(
      'You already know Cleo Diaz there. Ask Ana Ruiz first to reach Ben Ortiz.'
    );
  });

  it('shows only the known employees when no path is left', async () => {
    mocks.findAllPaths.mockResolvedValue(
      companyAnswer({
        paths: [],
        found: false,
        totalPathsFound: 0,
        ask_first_id: null,
        known_employee_ids: ['contact-cleo'],
      })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByRole('link', {
        name: 'You already know Cleo Diaz there',
      })
    ).toBeInTheDocument();
    expect(screen.queryByText(/No path within/)).toBeNull();
  });

  it('says the company has no current employees', async () => {
    mocks.findAllPaths.mockResolvedValue(
      companyAnswer({
        paths: [],
        found: false,
        totalPathsFound: 0,
        ask_first_id: null,
        no_employees: true,
      })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('Acme has no current employees.', {
        selector: 'p',
      })
    ).toBeInTheDocument();
    expect(status()).toHaveTextContent('Acme has no current employees.');
  });

  it('offers "Mark people you know" when nobody is marked', async () => {
    mocks.findAllPaths.mockResolvedValue(
      companyAnswer({
        paths: [],
        found: false,
        ask_first_id: null,
        no_origins: true,
      })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByRole('link', { name: 'Mark people you know' })
    ).toHaveAttribute('href', '/contacts');
  });

  it('searches again on a change to the company, only after a search', async () => {
    mocks.findAllPaths.mockResolvedValue(companyAnswer());
    renderCompanyCard();
    await waitFor(() => expect(mocks.listeners.size).toBeGreaterThan(0));
    const touchAcme = () =>
      act(() => {
        for (const listener of mocks.listeners) {
          listener([{ entityId: ACME, operation: 'updated' }]);
        }
      });

    touchAcme();
    await new Promise((r) => setTimeout(r, RECORD_REFRESH_DEBOUNCE_MS + 50));
    expect(mocks.findAllPaths).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));
    await screen.findByText('Ask Ana first to reach Ben Ortiz');
    touchAcme();
    await waitFor(() => expect(mocks.findAllPaths).toHaveBeenCalledTimes(2));
    expect(mocks.subscribedTypes).toContain('company');
    expect(mocks.subscribedTypes).not.toContain('contact');
  });

  const noPathAnswer = (overrides: Partial<IntroPathsResult> = {}) =>
    companyAnswer({
      paths: [],
      found: false,
      totalPathsFound: 0,
      ask_first_id: null,
      ...overrides,
    });

  it('says there is no path when employees exist but none is reachable', async () => {
    mocks.findAllPaths.mockResolvedValue(noPathAnswer());
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('No path within 4 introductions.', {
        selector: 'p',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Mark people you know' })
    ).toHaveAttribute('href', '/contacts');
    expect(screen.queryByTestId('intro-known-employees')).toBeNull();
  });

  it('reports a failed search and retries', async () => {
    mocks.findAllPaths.mockResolvedValue({ success: false, error: 'boom' });
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('Could not find a way. Try again.', {
        selector: 'p',
      })
    ).toBeInTheDocument();
    mocks.findAllPaths.mockResolvedValue(companyAnswer());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('Ask Ana first to reach Ben Ortiz')
    ).toBeInTheDocument();
  });

  it('moves focus to the card heading when "Find a way" and "Try again" start a search', async () => {
    mocks.findAllPaths.mockResolvedValue({ success: false, error: 'boom' });
    renderCompanyCard();
    const heading = screen.getByRole('heading', {
      name: 'How can I reach someone at Acme?',
    });
    const find = screen.getByRole('button', { name: 'Find a way' });
    find.focus();
    fireEvent.click(find);
    expect(document.activeElement).toBe(heading);

    const retry = await screen.findByRole('button', { name: 'Try again' });
    retry.focus();
    mocks.findAllPaths.mockReturnValue(new Promise(() => {}));
    fireEvent.click(retry);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    );
    expect(document.activeElement).toBe(heading);
  });

  it('keeps a known-only answer on screen while a refresh runs', async () => {
    mocks.findAllPaths.mockResolvedValue(
      noPathAnswer({ known_employee_ids: ['contact-cleo'] })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));
    await screen.findByRole('link', {
      name: 'You already know Cleo Diaz there',
    });

    mocks.findAllPaths.mockImplementation(() => new Promise(() => {}));
    act(() => {
      for (const listener of mocks.listeners) {
        listener([{ entityId: ACME, operation: 'updated' }]);
      }
    });
    await waitFor(() => expect(mocks.findAllPaths).toHaveBeenCalledTimes(2));

    expect(
      screen.getByRole('link', { name: 'You already know Cleo Diaz there' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Finding connection path...')).toBeNull();
  });

  it('shows "no current employees", not "Mark people you know", when both apply', async () => {
    mocks.findAllPaths.mockResolvedValue(
      noPathAnswer({ no_employees: true, no_origins: true })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(
      await screen.findByText('Acme has no current employees.', {
        selector: 'p',
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Mark people you know' })
    ).toBeNull();
  });

  it('shows at most 5 known employees, "and N more", and resolves only those', async () => {
    const known = Array.from({ length: 7 }, (_, i) => `contact-k${i}`);
    for (const id of known)
      people[id] = { displayName: `Known ${id.slice(-1)}` };
    mocks.findAllPaths.mockResolvedValue(
      companyAnswer({ paths: [anaToBen], known_employee_ids: known })
    );
    renderCompanyCard();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));

    expect(await screen.findByText('and 2 more')).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: /^You already know Known \d there$/ })
    ).toHaveLength(5);
    expect(mocks.getBatch).toHaveBeenCalledTimes(1);
    expect(mocks.getBatch).toHaveBeenCalledWith({
      ids: ['contact-ana', BEN, ...known.slice(0, 5)],
    });
    expect(status()).toHaveTextContent(
      'You already know 7 people at Acme. Ask Ana Ruiz first to reach Ben Ortiz.'
    );
  });
});
