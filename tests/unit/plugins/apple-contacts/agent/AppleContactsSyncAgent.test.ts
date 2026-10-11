// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit coverage for AppleContactsSyncAgent — the enrichment / duplicate /
 * field-mapping / conflict-resolution decision layer that feeds
 * AppleContactsWriteBack's actual native writes. This module never touches
 * MacContactsBridge directly (no native calls to mock), but its decisions
 * (merge_recommendation, resolution strategy) gate what eventually reaches
 * the destructive write path, so wrong output here is just as dangerous —
 * an `auto_merge` recommendation or a `keep_apple` resolution silently
 * decides what a caller does next.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  ContactValidationAgent,
  DuplicateDetectionAgent,
  FieldMappingAgent,
  ConflictResolutionAgent,
  AppleContactsSyncAgentOrchestrator,
} from '../../../../../src/plugins/apple-contacts/agent/AppleContactsSyncAgent';
import type { AppleContact } from '../../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

function makeAppleContact(overrides: Partial<AppleContact> = {}): AppleContact {
  return {
    identifier: 'apple-1',
    givenName: 'Ada',
    familyName: 'Lovelace',
    emailAddresses: [],
    phoneNumbers: [],
    ...overrides,
  };
}

function makeEntity(overrides: Partial<Entity> = {}): Entity {
  return {
    id: 'entity-1',
    type: 'Contact' as Entity['type'],
    name: 'Ada Lovelace',
    properties: { first_name: 'Ada', last_name: 'Lovelace' },
    confidence: 1,
    is_current: 1,
    deleted_at: null,
    ...overrides,
  };
}

describe('ContactValidationAgent', () => {
  const agent = new ContactValidationAgent();

  it('canEnhance requires an identifier plus at least a name or email', () => {
    expect(
      agent.canEnhance(
        makeAppleContact({ givenName: 'Ada', familyName: undefined })
      )
    ).toBe(true);
    expect(
      agent.canEnhance(
        makeAppleContact({
          givenName: undefined,
          familyName: undefined,
          emailAddresses: [],
        })
      )
    ).toBe(false);
    expect(agent.canEnhance(makeAppleContact({ identifier: '' }))).toBe(false);
  });

  it('applies full confidence with no warnings for a complete, valid contact', async () => {
    const result = await agent.enhance(
      makeAppleContact({
        emailAddresses: [{ label: 'work', value: 'ada@example.com' }],
      })
    );
    expect(result.confidence).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it('penalizes confidence by 0.7x and warns when the contact has no name', async () => {
    const result = await agent.enhance(
      makeAppleContact({
        givenName: undefined,
        familyName: undefined,
        emailAddresses: [{ label: 'work', value: 'ada@example.com' }],
      })
    );
    expect(result.confidence).toBeCloseTo(0.7, 5);
    expect(result.warnings).toContain(
      'Contact has no name - using email or phone as identifier'
    );
  });

  it('penalizes confidence by 0.8x and warns when the contact has no contact method', async () => {
    const result = await agent.enhance(
      makeAppleContact({ emailAddresses: [], phoneNumbers: [] })
    );
    expect(result.confidence).toBeCloseTo(0.8, 5);
    expect(result.warnings).toContain('Contact has no contact methods');
  });

  it('compounds both penalties when name and contact methods are both missing', async () => {
    const result = await agent.enhance(
      makeAppleContact({
        givenName: undefined,
        familyName: undefined,
        emailAddresses: [],
        phoneNumbers: [],
      })
    );
    expect(result.confidence).toBeCloseTo(0.7 * 0.8, 5);
  });

  it('flags malformed email addresses but never flags an empty email slot', async () => {
    const result = await agent.enhance(
      makeAppleContact({
        emailAddresses: [
          { label: 'work', value: 'not-an-email' },
          { label: 'home', value: '' },
        ],
      })
    );
    expect(result.warnings).toEqual(['Invalid email format: not-an-email']);
  });

  it('suggests company enrichment from email domain when organization is missing', async () => {
    const result = await agent.enhance(
      makeAppleContact({
        organizationName: undefined,
        emailAddresses: [{ label: 'work', value: 'ada@example.com' }],
      })
    );
    expect(result.suggestions).toContain(
      'Company can be extracted from email domain'
    );
  });

  it('getConfidence returns the agent-fixed 0.95', () => {
    expect(agent.getConfidence()).toBe(0.95);
  });
});

describe('DuplicateDetectionAgent', () => {
  function makeSearchService() {
    return {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findDuplicateContacts: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
      findByPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
  }

  it('canEnhance requires a name or email on the incoming contact', () => {
    const agent = new DuplicateDetectionAgent(makeSearchService());
    expect(agent.canEnhance(makeAppleContact())).toBe(true);
    expect(
      agent.canEnhance({
        givenName: undefined,
        familyName: undefined,
        emailAddresses: [],
      })
    ).toBe(false);
  });

  it('returns an auto_merge, high-confidence duplicate on an exact email match — checked FIRST', async () => {
    const searchService = makeSearchService();
    const match = makeEntity({ id: 'dup-1' });
    searchService.findByEmail.mockResolvedValue({
      success: true,
      data: [match],
    });
    const agent = new DuplicateDetectionAgent(searchService);

    const result = await agent.enhance(
      makeAppleContact({
        emailAddresses: [{ label: 'work', value: 'ada@example.com' }],
      })
    );

    expect(result).toMatchObject({
      is_duplicate: true,
      confidence: 0.95,
      duplicate_entities: [match],
      merge_recommendation: 'auto_merge',
    });
    expect(searchService.findByEmail).toHaveBeenCalledWith('ada@example.com');
    // Email hit short-circuits — name/phone matching never runs.
    expect(searchService.findDuplicateContacts).not.toHaveBeenCalled();
    expect(searchService.findByPhone).not.toHaveBeenCalled();
  });

  it('falls back to name matching (manual_review) when a SINGLE confident name match is found', async () => {
    const searchService = makeSearchService();
    const match = makeEntity({ id: 'dup-2', confidence: 0.8 });
    searchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: [match],
    });
    const agent = new DuplicateDetectionAgent(searchService);

    const result = await agent.enhance(
      makeAppleContact({ emailAddresses: [] })
    );

    expect(result).toMatchObject({
      is_duplicate: true,
      confidence: 0.75,
      merge_recommendation: 'manual_review',
    });
    expect(searchService.findDuplicateContacts).toHaveBeenCalledWith({
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
  });

  it('recommends "skip" (not auto_merge) when MULTIPLE confident name matches are found — ambiguous', async () => {
    const searchService = makeSearchService();
    searchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: [
        makeEntity({ id: 'a', confidence: 0.9 }),
        makeEntity({ id: 'b', confidence: 0.85 }),
      ],
    });
    const agent = new DuplicateDetectionAgent(searchService);

    const result = await agent.enhance(
      makeAppleContact({ emailAddresses: [] })
    );

    expect(result.merge_recommendation).toBe('skip');
  });

  it('filters out low-confidence name matches (<=0.7) before deciding', async () => {
    const searchService = makeSearchService();
    searchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: [makeEntity({ id: 'low-conf', confidence: 0.5 })],
    });
    const agent = new DuplicateDetectionAgent(searchService);

    const result = await agent.enhance(
      makeAppleContact({ emailAddresses: [] })
    );

    expect(result.is_duplicate).toBe(false);
  });

  it('falls back to phone matching (manual_review, lowest confidence) when no email or name match exists', async () => {
    const searchService = makeSearchService();
    const match = makeEntity({ id: 'dup-3' });
    searchService.findByPhone.mockResolvedValue({
      success: true,
      data: [match],
    });
    const agent = new DuplicateDetectionAgent(searchService);

    const result = await agent.enhance(
      makeAppleContact({
        givenName: undefined,
        familyName: undefined,
        emailAddresses: [],
        phoneNumbers: [{ label: 'mobile', value: '+15551234' }],
      })
    );

    expect(result).toMatchObject({
      is_duplicate: true,
      confidence: 0.65,
      merge_recommendation: 'manual_review',
    });
  });

  it('returns is_duplicate: false with 0.9 confidence when nothing matches any strategy', async () => {
    const agent = new DuplicateDetectionAgent(makeSearchService());

    const result = await agent.enhance(
      makeAppleContact({
        emailAddresses: [{ label: 'work', value: 'nobody@example.com' }],
      })
    );

    expect(result).toEqual({
      is_duplicate: false,
      confidence: 0.9,
      duplicate_entities: [],
      reasoning: 'No duplicates detected',
    });
  });

  it('never throws on a searchService failure — returns a zero-confidence, non-duplicate result', async () => {
    const searchService = makeSearchService();
    searchService.findByEmail.mockRejectedValue(new Error('DB unavailable'));
    const agent = new DuplicateDetectionAgent(searchService);

    const result = await agent.enhance(
      makeAppleContact({
        emailAddresses: [{ label: 'work', value: 'ada@example.com' }],
      })
    );

    expect(result).toEqual({
      is_duplicate: false,
      confidence: 0,
      duplicate_entities: [],
      reasoning: 'Detection failed: DB unavailable',
    });
  });

  it('getConfidence returns the agent-fixed 0.85', () => {
    expect(
      new DuplicateDetectionAgent(makeSearchService()).getConfidence()
    ).toBe(0.85);
  });
});

describe('FieldMappingAgent', () => {
  const agent = new FieldMappingAgent();

  it('canEnhance is always true', () => {
    expect(agent.canEnhance({})).toBe(true);
  });

  it('maps every present Apple field to its KG snake_case target with source-specific confidence', async () => {
    const result = await agent.enhance(
      makeAppleContact({
        givenName: 'Ada',
        familyName: 'Lovelace',
        middleName: 'Augusta',
        organizationName: 'Analytical Engines',
        jobTitle: 'Mathematician',
        departmentName: 'Research',
        note: 'Met at conference',
      })
    );

    expect(result.field_mappings).toEqual([
      {
        source_field: 'givenName',
        target_field: 'first_name',
        value: 'Ada',
        confidence: 1.0,
      },
      {
        source_field: 'familyName',
        target_field: 'last_name',
        value: 'Lovelace',
        confidence: 1.0,
      },
      {
        source_field: 'middleName',
        target_field: 'middle_name',
        value: 'Augusta',
        confidence: 1.0,
      },
      {
        source_field: 'organizationName',
        target_field: 'company',
        value: 'Analytical Engines',
        confidence: 0.95,
      },
      {
        source_field: 'jobTitle',
        target_field: 'title',
        value: 'Mathematician',
        confidence: 0.95,
      },
      {
        source_field: 'departmentName',
        target_field: 'department',
        value: 'Research',
        confidence: 0.9,
      },
      {
        source_field: 'note',
        target_field: 'notes',
        value: 'Met at conference',
        confidence: 1.0,
      },
    ]);
    expect(result.enriched_data).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      middle_name: 'Augusta',
      company: 'Analytical Engines',
      title: 'Mathematician',
      department: 'Research',
      notes: 'Met at conference',
    });
  });

  it('produces no mappings and empty enriched_data for a bare contact', async () => {
    const result = await agent.enhance(
      makeAppleContact({ givenName: undefined, familyName: undefined })
    );
    expect(result.field_mappings).toEqual([]);
    expect(result.enriched_data).toEqual({});
  });

  it('getConfidence returns the agent-fixed 0.9', () => {
    expect(agent.getConfidence()).toBe(0.9);
  });
});

describe('ConflictResolutionAgent', () => {
  const agent = new ConflictResolutionAgent();

  it('canEnhance requires both a local entity and an apple contact', () => {
    expect(
      agent.canEnhance({ local: makeEntity(), apple: makeAppleContact() })
    ).toBe(true);
    expect(
      agent.canEnhance({
        local: undefined as unknown as Entity,
        apple: makeAppleContact(),
      })
    ).toBe(false);
  });

  it('keeps local with full confidence when no field differs', async () => {
    const local = makeEntity({
      properties: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        company: 'Analytical Engines',
      },
    });
    const apple = makeAppleContact({
      givenName: 'Ada',
      familyName: 'Lovelace',
      organizationName: 'Analytical Engines',
    });

    const result = await agent.enhance({ local, apple });

    expect(result).toEqual({
      resolution: 'keep_local',
      confidence: 1.0,
      reasoning: 'No conflicts detected',
    });
  });

  it('prefer_local strategy keeps local data and reports which fields conflicted', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada', last_name: 'Lovelace' },
    });
    const apple = makeAppleContact({ givenName: 'Augusta' });

    const result = await agent.enhance({
      local,
      apple,
      strategy: 'prefer_local',
    });

    expect(result.resolution).toBe('keep_local');
    expect(result.confidence).toBe(0.9);
    expect(result.reasoning).toContain('first_name');
  });

  it('prefer_apple strategy keeps apple data and reports which fields conflicted', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada', last_name: 'Lovelace' },
    });
    const apple = makeAppleContact({ givenName: 'Augusta' });

    const result = await agent.enhance({
      local,
      apple,
      strategy: 'prefer_apple',
    });

    expect(result.resolution).toBe('keep_apple');
    expect(result.confidence).toBe(0.9);
  });

  it('newest strategy (the default) keeps apple data when its modification date is later than local', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada' },
      updated_at: '2026-01-01T00:00:00Z',
    });
    const apple = makeAppleContact({
      givenName: 'Augusta',
      modificationDate: new Date('2026-02-01T00:00:00Z'),
    });

    const result = await agent.enhance({ local, apple });

    expect(result.resolution).toBe('keep_apple');
    expect(result.confidence).toBe(0.85);
  });

  it('newest strategy keeps local data when local was updated after the apple modification date', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada' },
      updated_at: '2026-03-01T00:00:00Z',
    });
    const apple = makeAppleContact({
      givenName: 'Augusta',
      modificationDate: new Date('2026-02-01T00:00:00Z'),
    });

    const result = await agent.enhance({ local, apple });

    expect(result.resolution).toBe('keep_local');
    expect(result.confidence).toBe(0.85);
  });

  it('newest strategy treats a missing local updated_at as epoch 0 — any real apple modificationDate wins', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada' },
      updated_at: undefined,
    });
    const apple = makeAppleContact({
      givenName: 'Augusta',
      modificationDate: new Date('2020-01-01T00:00:00Z'),
    });

    const result = await agent.enhance({ local, apple });

    expect(result.resolution).toBe('keep_apple');
  });

  it('newest strategy treats a missing apple modificationDate as epoch 0 too — local always wins when apple has none', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada' },
      updated_at: '2020-01-01T00:00:00Z',
    });
    const apple = makeAppleContact({ givenName: 'Augusta' });

    const result = await agent.enhance({ local, apple });

    expect(result.resolution).toBe('keep_local');
  });

  it('manual strategy returns a merge result carrying both the conflicts list and the raw apple payload for review', async () => {
    const local = makeEntity({
      properties: { first_name: 'Ada', last_name: 'Lovelace' },
    });
    const apple = makeAppleContact({ givenName: 'Augusta' });

    const result = await agent.enhance({ local, apple, strategy: 'manual' });

    expect(result.resolution).toBe('merge');
    expect(result.confidence).toBe(0.5);
    expect(result.merged_data).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
      _apple_conflicts: ['first_name'],
      _apple_data: apple,
    });
  });

  it('an unrecognized strategy value falls through to manual review (default case)', async () => {
    const local = makeEntity({ properties: { first_name: 'Ada' } });
    const apple = makeAppleContact({ givenName: 'Augusta' });

    const result = await agent.enhance({
      local,
      apple,
      strategy: 'bogus' as unknown as 'manual',
    });

    expect(result.resolution).toBe('merge');
  });

  it('getConfidence returns the agent-fixed 0.8', () => {
    expect(agent.getConfidence()).toBe(0.8);
  });
});

describe('AppleContactsSyncAgentOrchestrator', () => {
  function makeSearchService() {
    return {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findDuplicateContacts: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
      findByPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
  }

  it('processAppleContact runs validation, duplicate detection, and field mapping by default', async () => {
    const searchService = makeSearchService();
    const orchestrator = new AppleContactsSyncAgentOrchestrator(searchService);

    const result = await orchestrator.processAppleContact(makeAppleContact());

    expect(result.validation).toBeDefined();
    expect(result.duplicates).toBeDefined();
    expect(result.mapping).toBeDefined();
    expect(searchService.findByEmail).not.toHaveBeenCalled();
    expect(searchService.findDuplicateContacts).toHaveBeenCalled();
  });

  it('skips duplicate detection entirely when check_duplicates: false', async () => {
    const searchService = makeSearchService();
    const orchestrator = new AppleContactsSyncAgentOrchestrator(searchService);

    const result = await orchestrator.processAppleContact(makeAppleContact(), {
      check_duplicates: false,
    });

    expect(result.duplicates).toBeUndefined();
    expect(searchService.findDuplicateContacts).not.toHaveBeenCalled();
    expect(searchService.findByEmail).not.toHaveBeenCalled();
    expect(searchService.findByPhone).not.toHaveBeenCalled();
  });

  it('resolveConflict delegates straight to ConflictResolutionAgent with the given strategy', async () => {
    const orchestrator = new AppleContactsSyncAgentOrchestrator(
      makeSearchService()
    );
    const local = makeEntity({ properties: { first_name: 'Ada' } });
    const apple = makeAppleContact({ givenName: 'Augusta' });

    const result = await orchestrator.resolveConflict(
      local,
      apple,
      'prefer_apple'
    );

    expect(result.resolution).toBe('keep_apple');
  });

  it('resolveConflict defaults to the "newest" strategy when none is given', async () => {
    const orchestrator = new AppleContactsSyncAgentOrchestrator(
      makeSearchService()
    );
    const local = makeEntity({
      properties: { first_name: 'Ada' },
      updated_at: '2020-01-01T00:00:00Z',
    });
    const apple = makeAppleContact({
      givenName: 'Augusta',
      modificationDate: new Date('2026-01-01T00:00:00Z'),
    });

    const result = await orchestrator.resolveConflict(local, apple);

    expect(result.resolution).toBe('keep_apple');
    expect(result.confidence).toBe(0.85);
  });
});
