// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 (D7) — the agent company key and the per-call scope builder.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  agentCompanyKey,
  buildAgentReadScope,
  isHiddenCompanyName,
  type AgentScopeReads,
} from '../../../../../src/services/kg/agentSurface/companyKey';
import { normalizeCompanyIdentity } from '../../../../../src/services/kg/workflows/contactRelation/company/CompanyRelationManager';
import { stripAccents } from '../../../../../src/shared/matching/normalize/accents';
import { createAgentReadScope } from '../../../../../src/types/kg/agentReadScope';

describe('agentCompanyKey (D7)', () => {
  it.each([
    ['Société  Générale ', 'societe generale'],
    ['Œuvre', 'oeuvre'],
    ['  ACME  Corp', 'acme corp'],
    ['Straße', 'strasse'],
    ['', ''],
  ])('%j → %j', (name, key) => {
    expect(agentCompanyKey(name)).toBe(key);
  });

  it('does not strip legal suffixes: "Acme SA" is not "Acme"', () => {
    expect(agentCompanyKey('Acme SA')).not.toBe(agentCompanyKey('Acme'));
  });

  it('is built from the company-identity rule and the shared accent folding', () => {
    expect(normalizeCompanyIdentity('  a \t b  ')).toBe('a b');
    expect(stripAccents('Øre Ærø ðł')).toBe('Ore AEro dl');
  });
});

function reads(
  companies: string[],
  contacts: Array<{ id: string; company?: unknown; company_name?: unknown }>
): AgentScopeReads & { getContactCompanyTexts: ReturnType<typeof vi.fn> } {
  return {
    probeSensitivity: vi.fn(),
    getSensitiveCompanyNames: vi.fn(() => companies),
    getContactCompanyTexts: vi.fn(() =>
      contacts.map((c) => ({
        id: c.id,
        company: c.company ?? null,
        company_name: c.company_name ?? null,
      }))
    ),
  };
}

describe('buildAgentReadScope', () => {
  it('probes first and propagates a probe failure (fail closed)', () => {
    const failing = reads([], []);
    failing.probeSensitivity = () => {
      throw new Error('no such table: entity_sensitivity');
    };
    expect(() => buildAgentReadScope(failing)).toThrow('entity_sensitivity');
  });

  it('skips the contact scan when no Company is hidden', () => {
    const r = reads(['   '], [{ id: 'c1', company: 'x' }]);
    const scope = buildAgentReadScope(r);
    expect(scope.hidden_company_keys).toEqual([]);
    expect(r.getContactCompanyTexts).not.toHaveBeenCalled();
  });

  it('lists contacts whose company or company_name has a hidden key', () => {
    const scope = buildAgentReadScope(
      reads(
        ['Société Générale', 'Acme'],
        [
          { id: 'legacy', company: 'societe  generale' },
          { id: 'by-name', company_name: 'ACME' },
          { id: 'suffix', company: 'Acme SA' },
          { id: 'number', company: 42 },
        ]
      )
    );
    expect([...scope.hidden_company_keys].sort()).toEqual([
      'acme',
      'societe generale',
    ]);
    expect(scope.legacy_hidden_company_contact_ids).toEqual([
      'legacy',
      'by-name',
    ]);
  });

  it('isHiddenCompanyName compares by key and never matches a blank name', () => {
    const scope = createAgentReadScope({ hidden_company_keys: ['acme'] });
    expect(isHiddenCompanyName(scope, ' acme ')).toBe(true);
    expect(isHiddenCompanyName(scope, 'Acme SA')).toBe(false);
    expect(isHiddenCompanyName(scope, ' ')).toBe(false);
  });
});
