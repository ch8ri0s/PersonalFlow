// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.4: the consent audit decoder knows the Assistant Host grant change
 * (`action: 'update'`) that `AgentHostGrantService.updateGrant` writes, so a
 * history reader (71.6) gets a readable entry instead of an unknown action.
 * The strict rules for every other action are unchanged (DW-183, pinned in
 * `ConsentService.test.ts`).
 */
import { describe, it, expect } from 'vitest';
import { decodeConsentAuditMetadata } from '../../../../../src/services/kg/privacy/consentAuditMetadata';

const json = (value: unknown) => JSON.stringify(value);

describe('decodeConsentAuditMetadata — grant update (Story 71.4)', () => {
  it.each([
    { tool_modes: [{ tool: 'add-note', mode: 'off' }] },
    { merge_mode: 'propose' },
    { redacted_fields: ['email'] },
    { summaries_only: true },
    { redacted_fields: [], repaired: ['summaries_only'] },
  ])('decodes the update row the service writes (%o)', (changes) => {
    expect(
      decodeConsentAuditMetadata(
        json({ action: 'update', host_id: 'claude-code', ...changes })
      )
    ).toEqual({ action: 'update', scopes: [] });
  });

  it('keeps valid scopes on an update row', () => {
    expect(
      decodeConsentAuditMetadata(
        json({
          action: 'update',
          host_id: 'cursor',
          scopes: ['a'],
          merge_mode: 'off',
        })
      )
    ).toEqual({ action: 'update', scopes: ['a'] });
  });

  it.each([
    ['no host_id', { action: 'update', merge_mode: 'off' }],
    ['an empty host_id', { action: 'update', host_id: '', merge_mode: 'off' }],
    [
      'a non-string host_id',
      { action: 'update', host_id: 1, merge_mode: 'off' },
    ],
    [
      'bad scopes',
      { action: 'update', host_id: 'cursor', scopes: [1], merge_mode: 'off' },
    ],
  ])('an update row with %s stays unreadable', (_label, row) => {
    expect(decodeConsentAuditMetadata(json(row))).toBeNull();
  });

  it('other actions still need scopes', () => {
    expect(decodeConsentAuditMetadata(json({ action: 'grant' }))).toBeNull();
    expect(
      decodeConsentAuditMetadata(json({ action: 'revoke', scopes: [] }))
    ).toEqual({ action: 'revoke', scopes: [] });
  });
});
