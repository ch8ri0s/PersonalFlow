// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — RelationProposalService: the same-fact read over the
 * repository's pair-narrowed rows, and the capped / headless write.
 */
import { describe, it, expect, vi } from 'vitest';
import { RelationProposalService } from '../../../../../src/services/kg/agentSurface/RelationProposalService';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
} from '../../../../../src/shared/agentSurface/agentProposal';

function setup(rows: unknown[] = []) {
  const repository = {
    findNewRelationsBetween: vi.fn().mockResolvedValue(rows),
    create: vi.fn().mockResolvedValue({ id: 'sug-headless' }),
    createWithinPendingCap: vi.fn().mockResolvedValue({ id: 'sug-capped' }),
  };
  const service = new RelationProposalService({
    suggestionRepository: repository as never,
  });
  return { repository, service };
}

const FACT = {
  from_id: 'ana',
  to_id: 'ben',
  relation_type: 'reports_to' as const,
};

describe('RelationProposalService.findQueuedProposal', () => {
  it('reads the pair once, over the queued and dismissed statuses', async () => {
    const { repository, service } = setup();
    expect(await service.findQueuedProposal(FACT)).toBeNull();
    expect(repository.findNewRelationsBetween).toHaveBeenCalledWith(
      ['ana', 'ben'],
      ['pending', 'deferred', 'dismissed']
    );
  });

  it('prefers a waiting proposal of the same fact over a dismissed one', async () => {
    const { service } = setup([
      {
        id: 'dismissed-1',
        status: 'dismissed',
        payload: { from_id: 'ana', to_id: 'ben', relation_type: 'reports_to' },
      },
      {
        id: 'pending-1',
        status: 'pending',
        payload: { from_id: 'ben', to_id: 'ana', relation_type: 'manages' },
      },
    ]);
    expect(await service.findQueuedProposal(FACT)).toEqual({
      status: 'already_pending',
      suggestion_id: 'pending-1',
    });
  });

  it('answers dismissed only for the same fact', async () => {
    const { service } = setup([
      {
        id: 'pending-other',
        status: 'pending',
        // The reverse of a directed type is another fact.
        payload: { from_id: 'ben', to_id: 'ana', relation_type: 'reports_to' },
      },
      {
        id: 'dismissed-1',
        status: 'dismissed',
        payload: { from_id: 'ana', to_id: 'ben', relation_type: 'reports_to' },
      },
    ]);
    expect(await service.findQueuedProposal(FACT)).toEqual({
      status: 'dismissed',
    });
  });
});

describe('RelationProposalService.propose', () => {
  const payload = { ...FACT, context: 'Same team' };

  it('creates headless proposals uncapped, with the agent confidence', async () => {
    const { repository, service } = setup();
    expect(
      await service.propose(payload, { sourceContext: 'mcp-agent' })
    ).toEqual({ status: 'created', suggestion_id: 'sug-headless' });
    expect(repository.create).toHaveBeenCalledWith({
      suggestionType: 'new_relation',
      payload,
      confidence: AGENT_PROPOSAL_CONFIDENCE,
      sourceContext: 'mcp-agent',
    });
    expect(repository.createWithinPendingCap).not.toHaveBeenCalled();
  });

  it('stamps provenance and creates through the session cap', async () => {
    const { repository, service } = setup();
    const provenance = {
      host_id: 'claude-desktop',
      session_id: 'sess-1',
      tool: 'link-contacts',
      origin: 'user_request' as const,
      at: '2026-12-30T10:00:00.000Z',
    };
    repository.createWithinPendingCap.mockResolvedValueOnce(null);
    expect(
      await service.propose(payload, {
        sourceContext: 'agent:claude-desktop',
        agent: { provenance },
      })
    ).toEqual({ status: 'pending_cap' });
    expect(repository.createWithinPendingCap).toHaveBeenCalledWith(
      {
        suggestionType: 'new_relation',
        payload: { ...payload, provenance },
        confidence: AGENT_PROPOSAL_CONFIDENCE,
        sourceContext: 'agent:claude-desktop',
      },
      {
        sourceContext: 'agent:claude-desktop',
        sessionId: 'sess-1',
        limit: AGENT_PENDING_CAP,
      }
    );
    expect(repository.create).not.toHaveBeenCalled();
  });
});
