// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.6 — find-path maps the app's intro paths (`findAllPaths`) to
 * ids-only paths, unchanged in order, with `ask_first` and the flags.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { catalogRegistrar } from '../../contacts/mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';
import type { IntroPathsResult } from '../../../../../../src/services/kg/SearchService.types';
import { HANDLER_FAILED_MESSAGE } from '../../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { FIND_PATH } from '../../../../../../src/mcp/catalog/entries';
import { FIND_PATH_MAX_DEPTH } from '../../../../../../src/mcp/catalog/vocabularies';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerFindPath = catalogRegistrar('find-path');

const rel = (id: string, from: string, to: string, type: string) => ({
  id,
  from_entity_id: from,
  to_entity_id: to,
  relation_type: type,
  properties: {},
});

function result(overrides: Partial<IntroPathsResult> = {}): IntroPathsResult {
  return {
    paths: [],
    found: false,
    totalPathsFound: 0,
    ask_first_id: null,
    already_known: false,
    no_origins: false,
    target_kind: 'contact',
    known_employee_ids: [],
    no_employees: false,
    ...overrides,
  };
}

describe('find-path tool', () => {
  let mock_server: any;
  let findAllPaths: ReturnType<typeof vi.fn>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };
    findAllPaths = vi.fn().mockResolvedValue({ success: true, data: result() });
    registerFindPath(mock_server, {
      searchService: { findAllPaths },
    } as unknown as ServiceContainer);
  });

  it('maps each ranked path to entities, hops and introductions, in order', async () => {
    findAllPaths.mockResolvedValue({
      success: true,
      data: result({
        found: true,
        ask_first_id: 'ana',
        totalPathsFound: 2,
        paths: [
          {
            path: ['ana', 'acme', 'ben'],
            relations: [
              rel('r1', 'ana', 'acme', 'works_at'),
              rel('r2', 'ben', 'acme', 'works_at'),
            ],
            introductions: 1,
            weight: 3,
          },
          {
            path: ['dan', 'cleo', 'ben'],
            relations: [
              rel('r3', 'cleo', 'dan', 'knows'),
              rel('r4', 'cleo', 'ben', 'family_of'),
            ],
            introductions: 2,
            weight: 3,
          },
        ],
      }),
    });

    const res = await tool_handler({ to_id: 'ben' });
    expect(findAllPaths).toHaveBeenCalledWith({ to_entity_id: 'ben' });
    const {
      via,
      entity_refs,
      omitted_fields: _omitted,
      summaries_only: _summaries,
      ...payload
    } = JSON.parse(res.content[0].text);
    expect(via).toBe('PersonalFLOW');
    expect(entity_refs.map((r: { id: string }) => r.id).sort()).toEqual(
      ['acme', 'ana', 'ben', 'cleo', 'dan'].sort()
    );
    expect(payload).toEqual({
      paths: [
        {
          entities: ['ana', 'acme', 'ben'],
          hops: [
            { type: 'works_at', from: 'ana', to: 'acme' },
            { type: 'works_at', from: 'ben', to: 'acme' },
          ],
          introductions: 1,
        },
        {
          entities: ['dan', 'cleo', 'ben'],
          hops: [
            { type: 'knows', from: 'cleo', to: 'dan' },
            { type: 'family_of', from: 'cleo', to: 'ben' },
          ],
          introductions: 2,
        },
      ],
      ask_first: 'ana',
      found: true,
      already_known: false,
      no_origins: false,
      target_kind: 'contact',
      known_employee_ids: [],
      no_employees: false,
    });
  });

  it('passes from_id and max_depth through for the finder to clamp', async () => {
    await tool_handler({ from_id: 'ana', to_id: 'ben', max_depth: 99 });
    expect(findAllPaths).toHaveBeenCalledWith({
      to_entity_id: 'ben',
      from_entity_id: 'ana',
      max_depth: 99,
    });
  });

  it('accepts only a whole max_depth from 1 to FIND_PATH_MAX_DEPTH', () => {
    const parse = (max_depth: unknown) =>
      FIND_PATH.input.safeParse({ to_id: 'ben', max_depth }).success;
    expect(FIND_PATH_MAX_DEPTH).toBe(4);
    for (const ok of [1, 2, FIND_PATH_MAX_DEPTH, undefined]) {
      expect(parse(ok), String(ok)).toBe(true);
    }
    for (const bad of [0, FIND_PATH_MAX_DEPTH + 1, 2.5, -1]) {
      expect(parse(bad), String(bad)).toBe(false);
    }
  });

  it('carries the company flags and known employees', async () => {
    findAllPaths.mockResolvedValue({
      success: true,
      data: result({
        target_kind: 'company',
        known_employee_ids: ['cleo'],
        no_origins: true,
      }),
    });
    const data = JSON.parse(
      (await tool_handler({ to_id: 'acme' })).content[0].text
    );
    expect(data).toMatchObject({
      paths: [],
      ask_first: null,
      found: false,
      no_origins: true,
      target_kind: 'company',
      known_employee_ids: ['cleo'],
    });
  });

  it('answers an error when the search fails', async () => {
    findAllPaths.mockResolvedValue({ success: false, error: 'SQL boom' });
    const res = await tool_handler({ to_id: 'ben' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toBe('Error: Path search failed');
  });

  it('answers the generic failure when the search throws, logging only the error name', async () => {
    findAllPaths.mockRejectedValue(new TypeError('Ana Ruiz db closed'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await tool_handler({ to_id: 'ben' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain(HANDLER_FAILED_MESSAGE);
    expect(res.content[0].text).not.toContain('Ana Ruiz');
    expect(spy).toHaveBeenCalledWith('[agent] find-path failed: TypeError');
    spy.mockRestore();
  });
});
