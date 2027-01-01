/**
 * Tests for useAllPaths hook
 *
 * Story 3.7 (alternate paths), reworked by Story 95.4: the search starts at
 * the target, origins are optional, and the hook carries the ask-first,
 * already-known and no-origin answers.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockFindAllPaths = vi.fn();
const mockGetBatch = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    findAllPaths: (...args: unknown[]) => mockFindAllPaths(...args),
  },
  entityDirectClient: {
    getBatch: (...args: unknown[]) => mockGetBatch(...args),
  },
}));

import { useAllPaths } from '../../../src/renderer/src/hooks/domain/useAllPaths';
import { deepTransformKeysToCamel } from '../../../src/renderer/src/ipc/transforms';
import type {
  IntroPath,
  IntroPathsResult,
} from '../../../src/services/kg/SearchService.types';

// Fixtures are typed as the main-side result and go through the same
// snake→camel transform the typed client applies, so a renamed backend key
// fails here.
const employerPath: IntroPath = {
  path: ['contact-1', 'company-1', 'contact-2'],
  relations: [
    {
      id: 'rel-1',
      from_entity_id: 'contact-1',
      to_entity_id: 'company-1',
      relation_type: 'works_at',
    },
    {
      id: 'rel-2',
      from_entity_id: 'contact-2',
      to_entity_id: 'company-1',
      relation_type: 'works_at',
    },
  ],
  introductions: 1,
  weight: 3,
};

const directPath: IntroPath = {
  path: ['contact-3', 'contact-2'],
  relations: [
    {
      id: 'rel-3',
      from_entity_id: 'contact-3',
      to_entity_id: 'contact-2',
      relation_type: 'knows',
    },
  ],
  introductions: 1,
  weight: 2,
};

const answer = (overrides: Partial<IntroPathsResult> = {}) => {
  const result: IntroPathsResult = {
    found: true,
    paths: [employerPath, directPath],
    totalPathsFound: 2,
    ask_first_id: 'contact-1',
    already_known: false,
    no_origins: false,
    target_kind: 'contact',
    known_employee_ids: [],
    no_employees: false,
    ...overrides,
  };
  return { success: true, data: deepTransformKeysToCamel(result) };
};

beforeEach(() => {
  vi.clearAllMocks();
  // `kg:entity:getBatch` projects contacts (displayName, firstName) and
  // companies (name), without an entity type.
  mockGetBatch.mockImplementation(({ ids }: { ids: string[] }) =>
    Promise.resolve({
      success: true,
      data: ids
        .map(
          (id) =>
            ({
              'contact-1': {
                id,
                displayName: 'John Doe',
                firstName: 'John',
                lastName: 'Doe',
              },
              'company-1': { id, name: 'Acme Corp' },
              'contact-2': { id, firstName: 'Jane', lastName: 'Smith' },
              'contact-3': { id, displayName: 'Cleo Park', firstName: 'Cleo' },
            })[id]
        )
        .filter(Boolean),
    })
  );
});

describe('useAllPaths', () => {
  it('initializes empty', () => {
    const { result } = renderHook(() => useAllPaths());

    expect(result.current).toMatchObject({
      allPaths: [],
      selectedPathIndex: 0,
      totalPathsFound: 0,
      found: false,
      askFirstId: null,
      alreadyKnown: false,
      noOrigins: false,
      targetKind: 'contact',
      knownEmployees: [],
      noEmployees: false,
      searched: false,
      isLoading: false,
      error: null,
      entities: [],
      relations: [],
      degreeOfSeparation: 0,
      pathLengths: [],
    });
  });

  it('searches from the target with depth 4 and 5 paths by default', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() => useAllPaths());

    await act(() => result.current.searchPaths('contact-2'));

    expect(mockFindAllPaths).toHaveBeenCalledWith({
      from_entity_id: undefined,
      to_entity_id: 'contact-2',
      max_depth: 4,
      max_paths: 5,
    });
    expect(result.current).toMatchObject({
      found: true,
      searched: true,
      askFirstId: 'contact-1',
      totalPathsFound: 2,
      pathLengths: [1, 1],
      degreeOfSeparation: 1,
    });
  });

  it('passes a given origin', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() =>
      useAllPaths({ maxDepth: 2, maxPaths: 3 })
    );

    await act(() => result.current.searchPaths('contact-2', 'contact-1'));

    expect(mockFindAllPaths).toHaveBeenCalledWith({
      from_entity_id: 'contact-1',
      to_entity_id: 'contact-2',
      max_depth: 2,
      max_paths: 3,
    });
  });

  it('resolves the first path, companies from works_at, given names kept', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() => useAllPaths());

    await act(() => result.current.searchPaths('contact-2'));

    expect(result.current.entities).toEqual([
      { id: 'contact-1', type: 'Contact', name: 'John Doe', firstName: 'John' },
      {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        firstName: undefined,
      },
      {
        id: 'contact-2',
        type: 'Contact',
        name: 'Jane Smith',
        firstName: 'Jane',
      },
    ]);
    expect(result.current.relations.map((r) => r.id)).toEqual([
      'rel-1',
      'rel-2',
    ]);
  });

  it('switches to an alternative and resolves it once', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() => useAllPaths());
    await act(() => result.current.searchPaths('contact-2'));

    await act(() => result.current.selectPath(1));

    expect(result.current.selectedPathIndex).toBe(1);
    expect(result.current.entities.map((e) => e.name)).toEqual([
      'Cleo Park',
      'Jane Smith',
    ]);
    expect(mockGetBatch).toHaveBeenCalledTimes(2);

    await act(() => result.current.selectPath(0));
    await act(() => result.current.selectPath(9));
    expect(mockGetBatch).toHaveBeenCalledTimes(2);
    expect(result.current.selectedPathIndex).toBe(0);
  });

  it('uses placeholders when the batch read fails', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    mockGetBatch.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useAllPaths());

    await act(() => result.current.searchPaths('contact-2'));

    expect(result.current.entities.map((e) => [e.type, e.name])).toEqual([
      ['Contact', 'Unnamed'],
      ['Company', 'Unnamed'],
      ['Contact', 'Unnamed'],
    ]);
  });

  it('carries already-known and no-origin answers', async () => {
    mockFindAllPaths.mockResolvedValueOnce(
      answer({
        found: false,
        paths: [],
        already_known: true,
        ask_first_id: null,
      })
    );
    const { result } = renderHook(() => useAllPaths());
    await act(() => result.current.searchPaths('contact-2'));
    expect(result.current).toMatchObject({ alreadyKnown: true, found: false });

    mockFindAllPaths.mockResolvedValueOnce(
      answer({
        found: false,
        paths: [],
        no_origins: true,
        ask_first_id: null,
      })
    );
    await act(() => result.current.searchPaths('contact-2'));
    expect(result.current).toMatchObject({
      alreadyKnown: false,
      noOrigins: true,
      entities: [],
    });
  });

  it('reports translated errors', async () => {
    const { result } = renderHook(() => useAllPaths());

    await act(() => result.current.searchPaths(''));
    expect(result.current.error).toBe('Choose a contact to reach.');

    await act(() => result.current.searchPaths('contact-2', 'contact-2'));
    expect(result.current.error).toBe(
      'The start and the contact to reach must differ.'
    );
    expect(mockFindAllPaths).not.toHaveBeenCalled();

    mockFindAllPaths.mockResolvedValueOnce({ success: false, error: 'x' });
    await act(() => result.current.searchPaths('contact-2'));
    expect(result.current.error).toBe('Could not find a way. Try again.');
    expect(result.current.searched).toBe(true);

    mockFindAllPaths.mockRejectedValueOnce(new Error('ipc'));
    await act(() => result.current.searchPaths('contact-2'));
    expect(result.current.error).toBe('Could not find a way. Try again.');
  });

  it('keeps only the latest answer', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    mockFindAllPaths
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveFirst = resolve))
      )
      .mockResolvedValueOnce(
        answer({ paths: [directPath], ask_first_id: 'contact-3' })
      );
    const { result } = renderHook(() => useAllPaths());

    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.searchPaths('contact-2');
    });
    await act(() => result.current.searchPaths('contact-2'));
    await act(async () => {
      resolveFirst(answer());
      await first;
    });

    expect(result.current.askFirstId).toBe('contact-3');
    expect(result.current.isLoading).toBe(false);
  });

  it('drops a path resolve that settles after a newer search', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() => useAllPaths());
    await act(() => result.current.searchPaths('contact-2'));

    let releaseResolve: (value: unknown) => void = () => {};
    const realBatch = mockGetBatch.getMockImplementation()!;
    mockGetBatch.mockImplementationOnce(
      (args: { ids: string[] }) =>
        new Promise((resolve) => {
          releaseResolve = () => resolve(realBatch(args));
        })
    );
    let selecting: Promise<void> = Promise.resolve();
    act(() => {
      selecting = result.current.selectPath(1);
    });
    // A newer search lands with a different path at index 1.
    mockFindAllPaths.mockResolvedValue(
      answer({ paths: [directPath, employerPath], ask_first_id: 'contact-3' })
    );
    await act(() => result.current.searchPaths('contact-2'));
    await act(async () => {
      releaseResolve(undefined);
      await selecting;
    });

    expect(result.current.selectedPathIndex).toBe(0);
    await act(() => result.current.selectPath(1));
    // Index 1 is resolved from the new result, not the stale resolve.
    expect(result.current.entities.map((e) => e.id)).toEqual([
      'contact-1',
      'company-1',
      'contact-2',
    ]);
  });

  it('drops a path resolve started while a kg:change refresh was in flight', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() => useAllPaths());
    await act(() => result.current.searchPaths('contact-2'));

    // The refresh starts first, so the switch below sees the refresh's seq.
    let releaseRefresh: (value: unknown) => void = () => {};
    mockFindAllPaths.mockImplementationOnce(
      () => new Promise((resolve) => (releaseRefresh = resolve))
    );
    let refreshing: Promise<void> = Promise.resolve();
    act(() => {
      refreshing = result.current.searchPaths('contact-2');
    });

    let releaseResolve: (value: unknown) => void = () => {};
    const realBatch = mockGetBatch.getMockImplementation()!;
    mockGetBatch.mockImplementationOnce(
      (args: { ids: string[] }) =>
        new Promise((resolve) => {
          releaseResolve = () => resolve(realBatch(args));
        })
    );
    let selecting: Promise<void> = Promise.resolve();
    act(() => {
      // Picked from the old paths: index 1 is directPath.
      selecting = result.current.selectPath(1);
    });

    // The refresh lands with another path at index 1.
    const thirdPath: IntroPath = {
      path: ['contact-1', 'contact-2'],
      relations: [
        {
          id: 'rel-4',
          from_entity_id: 'contact-1',
          to_entity_id: 'contact-2',
          relation_type: 'knows',
        },
      ],
      introductions: 1,
      weight: 1,
    };
    await act(async () => {
      releaseRefresh(answer({ paths: [employerPath, thirdPath] }));
      await refreshing;
    });
    await act(async () => {
      releaseResolve(undefined);
      await selecting;
    });

    await act(() => result.current.selectPath(1));
    // Index 1 shows the new path, not the old path's late resolve.
    expect(result.current.entities.map((e) => e.id)).toEqual([
      'contact-1',
      'contact-2',
    ]);
  });

  it('clears results', async () => {
    mockFindAllPaths.mockResolvedValue(answer());
    const { result } = renderHook(() => useAllPaths());
    await act(() => result.current.searchPaths('contact-2'));

    act(() => result.current.clear());

    await waitFor(() =>
      expect(result.current).toMatchObject({
        allPaths: [],
        found: false,
        searched: false,
        entities: [],
      })
    );
  });

  describe('company target (Story 95.5)', () => {
    it('resolves known employees in the same batch read as the first path', async () => {
      mockFindAllPaths.mockResolvedValue(
        answer({
          paths: [directPath],
          target_kind: 'company',
          known_employee_ids: ['contact-1'],
        })
      );
      const { result } = renderHook(() => useAllPaths());

      await act(() => result.current.searchPaths('company-9'));

      expect(mockGetBatch).toHaveBeenCalledTimes(1);
      expect(mockGetBatch).toHaveBeenCalledWith({
        ids: ['contact-3', 'contact-2', 'contact-1'],
      });
      expect(result.current.targetKind).toBe('company');
      expect(result.current.knownEmployees).toEqual([
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          firstName: 'John',
        },
      ]);
      expect(result.current.entities.map((e) => e.id)).toEqual([
        'contact-3',
        'contact-2',
      ]);
    });

    it('carries no_employees', async () => {
      mockFindAllPaths.mockResolvedValue(
        answer({
          paths: [],
          found: false,
          totalPathsFound: 0,
          ask_first_id: null,
          target_kind: 'company',
          no_employees: true,
        })
      );
      const { result } = renderHook(() => useAllPaths());

      await act(() => result.current.searchPaths('company-9'));

      expect(result.current).toMatchObject({
        targetKind: 'company',
        noEmployees: true,
        knownEmployees: [],
        found: false,
      });
      expect(mockGetBatch).not.toHaveBeenCalled();
    });
  });
});
