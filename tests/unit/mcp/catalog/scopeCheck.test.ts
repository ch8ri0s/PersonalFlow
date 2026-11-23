// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — the pre-tool id check shared by both agent paths.
 */
import { describe, it, expect, vi } from 'vitest';
import { checkScopedArguments } from '../../../../src/mcp/catalog/scopeCheck';
import { AGENT_CATALOG } from '../../../../src/mcp/catalog';
import { recordNotFoundResponse } from '../../../../src/mcp/utils';
import { createAgentReadScope } from '../../../../src/types/kg/agentReadScope';

const scope = createAgentReadScope();

function reads(hidden: string[]) {
  return {
    filterInScope: vi.fn(
      async (_s: unknown, ids: readonly string[]) =>
        new Set(ids.filter((id) => !hidden.includes(id)))
    ),
    relationInScope: vi.fn(
      async (_s: unknown, id: string) => !hidden.includes(id)
    ),
  };
}

describe('checkScopedArguments', () => {
  it('passes when every declared id is in scope', async () => {
    const r = reads([]);
    expect(
      await checkScopedArguments(
        { entity_id_args: ['from_id', 'to_id'] },
        { from_id: 'a', to_id: 'b', type: 'knows' },
        r,
        scope
      )
    ).toBeNull();
    expect(r.filterInScope).toHaveBeenCalledWith(scope, ['a', 'b']);
  });

  it('answers the not-found text for the first out-of-scope id', async () => {
    expect(
      await checkScopedArguments(
        { entity_id_args: ['from_id', 'to_id'] },
        { from_id: 'a', to_id: 'secret' },
        reads(['secret']),
        scope
      )
    ).toEqual({
      content: [
        {
          type: 'text',
          text: 'No PersonalFLOW record with id `secret` was found.',
        },
      ],
      isError: true,
    });
  });

  it('ignores absent or non-string optional ids and undeclared arguments', async () => {
    const r = reads(['secret']);
    expect(
      await checkScopedArguments(
        { entity_id_args: ['contact_id'] },
        { threshold: 0.5, other: 'secret' },
        r,
        scope
      )
    ).toBeNull();
    expect(r.filterInScope).not.toHaveBeenCalled();
    expect(await checkScopedArguments({}, null, r, scope)).toBeNull();
  });

  it('checks relation ids for currency and both endpoints', async () => {
    const r = reads(['rel-secret']);
    expect(
      await checkScopedArguments(
        { relation_id_args: ['relation_id'] },
        { relation_id: 'rel-ok' },
        r,
        scope
      )
    ).toBeNull();
    expect(
      await checkScopedArguments(
        { relation_id_args: ['relation_id'] },
        { relation_id: 'rel-secret' },
        r,
        scope
      )
    ).toEqual(recordNotFoundResponse('rel-secret'));
  });

  it('is applied by every catalog entry that names an id', () => {
    const declared = Object.fromEntries(
      AGENT_CATALOG.map((e) => [
        e.name,
        [
          ...((e as { entity_id_args?: readonly string[] }).entity_id_args ??
            []),
          ...((e as { relation_id_args?: readonly string[] })
            .relation_id_args ?? []),
        ],
      ])
    );
    expect(declared['remove-relation']).toEqual(['relation_id']);
    expect(declared['common-connections']).toEqual([
      'entity_id_a',
      'entity_id_b',
    ]);
  });

  it('keeps an id containing replacement patterns verbatim', () => {
    expect(recordNotFoundResponse('$&$1').content[0].text).toBe(
      'No PersonalFLOW record with id `$&$1` was found.'
    );
  });
});
