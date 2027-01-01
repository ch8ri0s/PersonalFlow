// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — every approvable suggestion resolves to exactly one kind with
 * one applier; everything else throws instead of creating a Contact.
 */
import { describe, it, expect } from 'vitest';
import type { AISuggestion } from '../../../../../../src/repositories/AISuggestionRepository';
import type { SuggestionType } from '../../../../../../src/repositories/AISuggestionRepository';
import { SUGGESTION_TYPE_VALUES } from '../../../../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';
import {
  AGENT_MAY_PROPOSE,
  AgentKindNotAllowedError,
  SUGGESTION_KINDS,
  type SuggestionKind,
  UnknownSuggestionKindError,
  resolveSuggestionKind,
} from '../../../../../../src/services/kg/workflows/suggestionApproval/suggestionKinds';
import { SUGGESTION_APPLIERS } from '../../../../../../src/services/kg/workflows/suggestionApproval/suggestionAppliers';
import { approvalActor } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService';

function suggestion(
  suggestionType: string,
  payload: Record<string, unknown> = {},
  sourceContext?: string
): AISuggestion {
  return {
    id: 's-1',
    suggestionType: suggestionType as AISuggestion['suggestionType'],
    payload,
    confidence: 0.8,
    status: 'pending',
    sourceContext,
    createdAt: '2026-11-24T00:00:00.000Z',
    updatedAt: '2026-11-24T00:00:00.000Z',
  };
}

describe('resolveSuggestionKind', () => {
  it.each([
    ['contact', {}, 'contact'],
    ['company', {}, 'company'],
    ['email', {}, 'email'],
    ['phone', {}, 'phone'],
    ['relationship', { kind: 'tag_link' }, 'tag_link'],
    ['contact', { kind: 'linkedin_field_conflict' }, 'linkedin_field_conflict'],
    ['relationship', { kind: 'employment_conflict' }, 'employment_conflict'],
    [
      'job_change',
      { linkedin_dma: { new_company: 'Acme' } },
      'linkedin_dma_job_change',
    ],
    ['job_change', { linkedin_dma: { new_company: '  ' } }, 'job_change_hint'],
    ['job_change', { contact_id: 'c1' }, 'job_change_hint'],
    ['new_relation', { from_id: 'a', to_id: 'b' }, 'new_relation'],
  ])('%s %j → %s', (type, payload, expected) => {
    expect(resolveSuggestionKind(suggestion(type, payload))).toBe(expected);
  });

  it.each([
    'new_contact',
    'update_contact',
    'add_observation',
    'end_relation',
    'interaction',
    'merge_duplicate',
    'enrich_data',
  ])('throws for %s, which has no applier yet', (type) => {
    expect(() => resolveSuggestionKind(suggestion(type))).toThrow(
      UnknownSuggestionKindError
    );
  });

  it('throws for a relationship with no known payload kind, naming the kind', () => {
    expect(() =>
      resolveSuggestionKind(suggestion('relationship', { kind: 'mystery' }))
    ).toThrow(
      'No applier for suggestion type "relationship" with kind "mystery"; it stays pending'
    );
    expect(() => resolveSuggestionKind(suggestion('relationship'))).toThrow(
      'No applier for suggestion type "relationship"; it stays pending'
    );
  });

  it.each(['contact', 'company', 'email', 'phone', 'new_relation'])(
    'throws for a %s row carrying an unknown payload kind instead of creating it',
    (type) => {
      expect(() =>
        resolveSuggestionKind(suggestion(type, { kind: 'new_contact' }))
      ).toThrow(UnknownSuggestionKindError);
    }
  );
});

describe('agent proposals (strict side, AD-23)', () => {
  /**
   * One stored row per kind, and the decision for an agent source. Typed as
   * Record<SuggestionKind, …>, so adding a kind without deciding here fails
   * to compile; the runtime loop below also proves the guard follows it.
   */
  const AGENT_DECISIONS: Record<
    SuggestionKind,
    { type: string; payload: Record<string, unknown>; allowed: boolean }
  > = {
    contact: { type: 'contact', payload: {}, allowed: true },
    tag_link: {
      type: 'relationship',
      payload: { kind: 'tag_link' },
      allowed: true,
    },
    job_change_hint: {
      type: 'job_change',
      payload: { contact_id: 'c1' },
      allowed: true,
    },
    // Story 95.7: `link-contacts` proposes person relations.
    new_relation: {
      type: 'new_relation',
      payload: { from_id: 'a', to_id: 'b', relation_type: 'knows' },
      allowed: true,
    },
    company: { type: 'company', payload: {}, allowed: false },
    email: { type: 'email', payload: {}, allowed: false },
    phone: { type: 'phone', payload: {}, allowed: false },
    linkedin_field_conflict: {
      type: 'contact',
      payload: { kind: 'linkedin_field_conflict', entity_id: 'c1' },
      allowed: false,
    },
    employment_conflict: {
      type: 'relationship',
      payload: { kind: 'employment_conflict', contact_id: 'c1' },
      allowed: false,
    },
    linkedin_dma_job_change: {
      type: 'job_change',
      payload: { contact_id: 'c1', linkedin_dma: { new_company: 'Acme' } },
      allowed: false,
    },
  };

  it('decides every kind, matching AGENT_MAY_PROPOSE', () => {
    expect(Object.keys(AGENT_DECISIONS).sort()).toEqual(
      [...SUGGESTION_KINDS].sort()
    );
    for (const kind of SUGGESTION_KINDS) {
      expect(AGENT_MAY_PROPOSE[kind]).toBe(AGENT_DECISIONS[kind].allowed);
    }
  });

  it.each([...SUGGESTION_KINDS])('enforces the decision for %s', (kind) => {
    const { type, payload, allowed } = AGENT_DECISIONS[kind];
    // The fixture really is that kind when no agent is involved.
    expect(resolveSuggestionKind(suggestion(type, payload, 'gmail_scan'))).toBe(
      kind
    );
    const fromAgent = () =>
      resolveSuggestionKind(suggestion(type, payload, 'agent:claude-desktop'));
    if (allowed) {
      expect(fromAgent()).toBe(kind);
    } else {
      expect(fromAgent).toThrow(AgentKindNotAllowedError);
      expect(fromAgent).toThrow(
        `An agent proposal cannot be a ${kind} suggestion; it stays pending`
      );
    }
  });

  it('still lets a legacy mcp-agent row carry a conflict kind (not an agent source)', () => {
    expect(
      resolveSuggestionKind(
        suggestion('contact', { kind: 'linkedin_field_conflict' }, 'mcp-agent')
      )
    ).toBe('linkedin_field_conflict');
  });
});

describe('SuggestionType', () => {
  it('lists exactly the values the ai_suggestions CHECK accepts', () => {
    // Compile-time: every CHECK value is a SuggestionType and vice versa.
    const fromCheck: readonly SuggestionType[] = SUGGESTION_TYPE_VALUES;
    const all: Record<SuggestionType, true> = {
      contact: true,
      company: true,
      relationship: true,
      email: true,
      phone: true,
      job_change: true,
      new_contact: true,
      update_contact: true,
      new_relation: true,
      add_observation: true,
      end_relation: true,
      interaction: true,
      merge_duplicate: true,
      enrich_data: true,
    };
    expect([...fromCheck].sort()).toEqual(Object.keys(all).sort());
  });
});

describe('SUGGESTION_APPLIERS', () => {
  it('has exactly one applier per kind', () => {
    expect(Object.keys(SUGGESTION_APPLIERS).sort()).toEqual(
      [...SUGGESTION_KINDS].sort()
    );
    for (const kind of SUGGESTION_KINDS) {
      expect(typeof SUGGESTION_APPLIERS[kind]).toBe('function');
    }
  });
});

describe('approvalActor', () => {
  it('attributes an agent proposal to agent:<host_id>', () => {
    expect(
      approvalActor(suggestion('contact', {}, 'agent:claude-desktop'), 'u1')
    ).toBe('agent:claude-desktop');
  });

  it.each([undefined, 'mcp-agent', 'gmail_scan', 'agent:', 'agent: spaced'])(
    'keeps the reviewer for source %s',
    (source) => {
      expect(approvalActor(suggestion('contact', {}, source), 'u1')).toBe('u1');
    }
  );
});
