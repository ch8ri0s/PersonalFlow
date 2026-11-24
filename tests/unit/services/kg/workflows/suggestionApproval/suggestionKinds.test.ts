// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — every approvable suggestion resolves to exactly one kind with
 * one applier; everything else throws instead of creating a Contact.
 */
import { describe, it, expect } from 'vitest';
import type { AISuggestion } from '../../../../../../src/repositories/AISuggestionRepository';
import {
  SUGGESTION_KINDS,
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
  ])('%s %j → %s', (type, payload, expected) => {
    expect(resolveSuggestionKind(suggestion(type, payload))).toBe(expected);
  });

  it.each([
    'new_contact',
    'update_contact',
    'new_relation',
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
