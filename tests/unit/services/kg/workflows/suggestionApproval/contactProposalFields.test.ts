// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4 — the extra fields an `add-contact` proposal carries (emails,
 * phones, tags, note), applied at approval by `contactProposalFields.ts`.
 * Unit-level: every dependency is a stub, so each branch (missing
 * dependency, ownership conflict, orphan reuse, failed relation / note,
 * snapshot diff) is asserted on the exact calls and outcome rows. The
 * real-SQLite path is covered by
 * tests/integration/kg/suggestion-approval-add-contact.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  applyContactProposalFields,
  contactEntityProperties,
  isMultiEmailProposal,
  proposalNoteContent,
} from '../../../../../../src/services/kg/workflows/suggestionApproval/contactProposalFields';
import type {
  ApplierContext,
  ApplierOutcome,
} from '../../../../../../src/services/kg/workflows/suggestionApproval/applierPrimitives';

const CONTACT_ID = 'contact-1';
const USER_ID = 'user-1';
const AGENT = 'agent:host-1';

function newOutcome(): ApplierOutcome {
  return { result: {} as ApplierOutcome['result'], touched: [] };
}

interface Stubs {
  createEntity: ReturnType<typeof vi.fn>;
  createRelation: ReturnType<typeof vi.fn>;
  resolveContactIdByEmail: ReturnType<typeof vi.fn>;
  findByEmail: ReturnType<typeof vi.fn>;
  normalizeEntityTags: ReturnType<typeof vi.fn>;
  addNote: ReturnType<typeof vi.fn>;
}

function stubs(): Stubs {
  let entitySeq = 0;
  let relationSeq = 0;
  return {
    createEntity: vi.fn(async (opts: { type: string }) => ({
      success: true,
      data: {
        id: `${opts.type.toLowerCase()}-${++entitySeq}`,
        type: opts.type,
      },
    })),
    createRelation: vi.fn(async () => ({
      success: true,
      data: { id: `rel-${++relationSeq}` },
    })),
    resolveContactIdByEmail: vi.fn(async () => null),
    findByEmail: vi.fn(async () => ({ success: true, data: [] })),
    normalizeEntityTags: vi.fn(async () => undefined),
    addNote: vi.fn(async () => ({ success: true, data: { id: 'note-1' } })),
  };
}

function context(
  s: Stubs,
  opts: {
    actor?: string;
    omit?: Array<
      'relationshipService' | 'emailOwnership' | 'tagNormalizer' | 'noteWriter'
    >;
    snapshots?: ApplierContext['snapshots'];
  } = {}
): ApplierContext {
  const omit = new Set(opts.omit ?? []);
  const deps: Record<string, unknown> = {
    entityService: { createEntity: s.createEntity },
  };
  if (!omit.has('relationshipService')) {
    deps.relationshipService = { createRelation: s.createRelation };
  }
  if (!omit.has('emailOwnership')) {
    deps.emailOwnership = {
      resolveContactIdByEmail: s.resolveContactIdByEmail,
      findByEmail: s.findByEmail,
    };
  }
  if (!omit.has('tagNormalizer')) {
    deps.tagNormalizer = { normalizeEntityTags: s.normalizeEntityTags };
  }
  if (!omit.has('noteWriter')) {
    deps.noteWriter = { addNote: s.addNote };
  }
  return {
    suggestion: { id: 'sugg-1' } as never,
    user_id: USER_ID,
    actor: opts.actor ?? USER_ID,
    deps: deps as never,
    snapshots: opts.snapshots,
  };
}

describe('isMultiEmailProposal', () => {
  it('is true only when payload.emails holds a non-empty string', () => {
    expect(isMultiEmailProposal({ emails: ['ada@x.test'] })).toBe(true);
    expect(isMultiEmailProposal({ emails: ['  ', 42, null] })).toBe(false);
    expect(isMultiEmailProposal({ emails: 'ada@x.test' })).toBe(false);
    expect(isMultiEmailProposal({ email: 'ada@x.test' })).toBe(false);
  });
});

describe('contactEntityProperties', () => {
  it('shapes emails/phones/tags, mirrors job_title and drops the note keys', () => {
    const props = contactEntityProperties({
      first_name: 'Ada',
      emails: [' ada@x.test ', '', 'ada@y.test'],
      phones: ['+41 77 435 39 34', 7],
      tags: [' vip ', ''],
      job_title: '  CTO  ',
      note: 'Met at the conf',
      how_we_met: 'Conference',
    });
    expect(props).toEqual({
      first_name: 'Ada',
      emails: [
        { address: 'ada@x.test', type: 'other', is_primary: true },
        { address: 'ada@y.test', type: 'other', is_primary: false },
      ],
      phones: [{ number: '+41 77 435 39 34', type: 'other', is_primary: true }],
      tags: ['vip'],
      job_title: '  CTO  ',
      title: 'CTO',
    });
  });

  it('keeps an explicit title and leaves absent lists untouched', () => {
    const props = contactEntityProperties({
      first_name: 'Ada',
      job_title: 'CTO',
      title: 'Chief Technology Officer',
      emails: [],
    });
    expect(props).toEqual({
      first_name: 'Ada',
      job_title: 'CTO',
      title: 'Chief Technology Officer',
      emails: [],
    });
  });
});

describe('proposalNoteContent', () => {
  it('returns null without a note or how_we_met', () => {
    expect(proposalNoteContent({ note: '  ', how_we_met: '' })).toBeNull();
    expect(proposalNoteContent({})).toBeNull();
  });

  it('renders both sections, how_we_met first', () => {
    expect(
      proposalNoteContent({ note: ' Likes Rust ', how_we_met: ' Conference ' })
    ).toBe('## How we met\nConference\n\n## Notes\nLikes Rust\n');
  });

  it('renders a single section when only one is present', () => {
    expect(proposalNoteContent({ note: 'Likes Rust' })).toBe(
      '## Notes\nLikes Rust\n'
    );
    expect(proposalNoteContent({ how_we_met: 'Conference' })).toBe(
      '## How we met\nConference\n'
    );
  });
});

describe('applyContactProposalFields', () => {
  it('does nothing for a payload without extra fields', async () => {
    const s = stubs();
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s, {
        omit: [
          'relationshipService',
          'emailOwnership',
          'tagNormalizer',
          'noteWriter',
        ],
      }),
      { first_name: 'Ada' },
      CONTACT_ID,
      outcome
    );
    expect(outcome.touched).toEqual([]);
    expect(s.createEntity).not.toHaveBeenCalled();
  });

  it('creates and links every email, the first one primary (user approval)', async () => {
    const s = stubs();
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s),
      { emails: ['ada@x.test', 'ada@y.test'] },
      CONTACT_ID,
      outcome
    );

    expect(s.resolveContactIdByEmail).toHaveBeenCalledWith('ada@x.test');
    expect(s.resolveContactIdByEmail).toHaveBeenCalledWith('ada@y.test');
    expect(s.createEntity).toHaveBeenNthCalledWith(1, {
      type: 'Email',
      name: 'ada@x.test',
      data: { address: 'ada@x.test', type: 'other', is_verified: false },
      userId: undefined,
    });
    expect(s.createRelation).toHaveBeenNthCalledWith(1, {
      from: CONTACT_ID,
      to: 'email-1',
      type: 'has_email',
      properties: { is_primary: true, type: 'other' },
      source: 'suggestion_approval',
      userId: USER_ID,
    });
    expect(s.createRelation).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        to: 'email-2',
        properties: { is_primary: false, type: 'other' },
      })
    );
    expect(outcome.touched).toEqual([
      { entity_id: 'email-1', change: 'created', before: null },
      { entity_id: 'rel-1', change: 'created', before: null },
      { entity_id: 'email-2', change: 'created', before: null },
      { entity_id: 'rel-2', change: 'created', before: null },
    ]);
  });

  it('attributes created emails to the agent actor', async () => {
    const s = stubs();
    await applyContactProposalFields(
      context(s, { actor: AGENT }),
      { emails: ['ada@x.test'] },
      CONTACT_ID,
      newOutcome()
    );
    expect(s.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'Email', userId: AGENT })
    );
    expect(s.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({ userId: AGENT })
    );
  });

  it('reuses an orphan Email entity instead of creating one', async () => {
    const s = stubs();
    s.findByEmail.mockResolvedValue({
      success: true,
      data: [
        { id: 'contact-x', type: 'Contact' },
        { id: 'email-orphan', type: 'Email' },
      ],
    });
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s),
      { emails: ['ada@x.test'] },
      CONTACT_ID,
      outcome
    );
    expect(s.createEntity).not.toHaveBeenCalled();
    expect(s.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'email-orphan', type: 'has_email' })
    );
    expect(outcome.touched).toEqual([
      { entity_id: 'rel-1', change: 'created', before: null },
    ]);
  });

  it('creates the email when the lookup fails, and accepts an email already on this contact', async () => {
    const s = stubs();
    s.resolveContactIdByEmail.mockResolvedValue(CONTACT_ID);
    s.findByEmail.mockResolvedValue({ success: false, error: 'boom' });
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s),
      { emails: ['ada@x.test'] },
      CONTACT_ID,
      outcome
    );
    expect(s.createEntity).toHaveBeenCalledTimes(1);
    expect(outcome.touched.map((row) => row.entity_id)).toEqual([
      'email-1',
      'rel-1',
    ]);
  });

  it('refuses when an email now belongs to another contact', async () => {
    const s = stubs();
    s.resolveContactIdByEmail.mockResolvedValue('contact-other');
    await expect(
      applyContactProposalFields(
        context(s),
        { emails: ['ada@x.test'] },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('now belongs to another contact');
    expect(s.createEntity).not.toHaveBeenCalled();
    expect(s.createRelation).not.toHaveBeenCalled();
  });

  it('throws when emailOwnership is missing', async () => {
    const s = stubs();
    await expect(
      applyContactProposalFields(
        context(s, { omit: ['emailOwnership'] }),
        { emails: ['ada@x.test'] },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('emailOwnership is required');
  });

  it('throws when relationshipService is missing', async () => {
    const s = stubs();
    await expect(
      applyContactProposalFields(
        context(s, { omit: ['relationshipService'] }),
        { emails: ['ada@x.test'] },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('relationshipService is required');
  });

  it('throws with the service error when a relation fails', async () => {
    const s = stubs();
    s.createRelation.mockResolvedValue({ success: false, error: 'locked' });
    await expect(
      applyContactProposalFields(
        context(s),
        { emails: ['ada@x.test'] },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('Failed to create has_email: locked');
  });

  it('falls back to "Unknown error" when a relation returns no data', async () => {
    const s = stubs();
    s.createRelation.mockResolvedValue({ success: true, data: undefined });
    await expect(
      applyContactProposalFields(
        context(s),
        { phones: ['+41 77 435 39 34'] },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('Failed to create has_phone: Unknown error');
  });

  it('creates phones normalised to E.164 and links them, the first primary', async () => {
    const s = stubs();
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s, { actor: AGENT }),
      { phones: ['+41 77 435 39 34', '+41 44 668 18 00'] },
      CONTACT_ID,
      outcome
    );
    expect(s.createEntity).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        type: 'Phone',
        name: '+41774353934',
        data: expect.objectContaining({
          number: '+41774353934',
          type: 'other',
        }),
        userId: AGENT,
      })
    );
    expect(s.createRelation).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        from: CONTACT_ID,
        to: 'phone-1',
        type: 'has_phone',
        properties: { is_primary: true, type: 'other' },
      })
    );
    expect(s.createRelation).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        to: 'phone-2',
        properties: { is_primary: false, type: 'other' },
      })
    );
    expect(outcome.touched.map((row) => row.entity_id)).toEqual([
      'phone-1',
      'rel-1',
      'phone-2',
      'rel-2',
    ]);
  });

  it('normalises tags without snapshots', async () => {
    const s = stubs();
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s, { actor: AGENT }),
      { tags: ['vip'] },
      CONTACT_ID,
      outcome
    );
    expect(s.normalizeEntityTags).toHaveBeenCalledWith(CONTACT_ID, AGENT);
    expect(outcome.touched).toEqual([]);
  });

  it('records the property rewrite and new tagged_with relations from snapshots', async () => {
    const s = stubs();
    const before = [
      {
        table: 'entities',
        id: CONTACT_ID,
        row: { properties: '{"tags":["vip"]}' },
      },
      { table: 'relations', id: 'rel-old', row: { type: 'has_email' } },
    ];
    const after = [
      { table: 'entities', id: CONTACT_ID, row: { properties: '{}' } },
      { table: 'relations', id: 'rel-old', row: { type: 'has_email' } },
      { table: 'relations', id: 'rel-tag', row: { type: 'tagged_with' } },
      { table: 'entities', id: 'tag-1', row: { type: 'Tag' } },
    ];
    const snapshotEntityNeighbourhood = vi
      .fn()
      .mockReturnValueOnce(before)
      .mockReturnValueOnce(after);
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s, { snapshots: { snapshotEntityNeighbourhood } as never }),
      { tags: ['vip'] },
      CONTACT_ID,
      outcome
    );
    expect(snapshotEntityNeighbourhood).toHaveBeenCalledTimes(2);
    expect(snapshotEntityNeighbourhood).toHaveBeenCalledWith(CONTACT_ID);
    expect(outcome.touched).toEqual([
      {
        entity_id: CONTACT_ID,
        change: 'updated',
        table: 'entities',
        before: { properties: '{"tags":["vip"]}' },
      },
      { entity_id: 'rel-tag', change: 'created', before: null },
    ]);
  });

  it('throws when tagNormalizer is missing', async () => {
    const s = stubs();
    await expect(
      applyContactProposalFields(
        context(s, { omit: ['tagNormalizer'] }),
        { tags: ['vip'] },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('tagNormalizer is required');
  });

  it('writes the note last as markdown, attributed to the actor', async () => {
    const s = stubs();
    const order: string[] = [];
    s.createRelation.mockImplementation(async () => {
      order.push('relation');
      return { success: true, data: { id: 'rel-1' } };
    });
    s.addNote.mockImplementation(async () => {
      order.push('note');
      return { success: true, data: { id: 'note-9' } };
    });
    const outcome = newOutcome();
    await applyContactProposalFields(
      context(s, { actor: AGENT }),
      { emails: ['ada@x.test'], note: 'Likes Rust', how_we_met: 'Conference' },
      CONTACT_ID,
      outcome
    );
    expect(order).toEqual(['relation', 'note']);
    expect(s.addNote).toHaveBeenCalledWith({
      contactId: CONTACT_ID,
      content: '## How we met\nConference\n\n## Notes\nLikes Rust\n',
      title: 'Initial Notes',
      format: 'markdown',
      userId: AGENT,
    });
    expect(outcome.touched.at(-1)).toEqual({
      entity_id: 'note-9',
      change: 'created',
      before: null,
    });
  });

  it('throws when noteWriter is missing', async () => {
    const s = stubs();
    await expect(
      applyContactProposalFields(
        context(s, { omit: ['noteWriter'] }),
        { note: 'Likes Rust' },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('noteWriter is required');
  });

  it('throws with the writer error when the note fails', async () => {
    const s = stubs();
    s.addNote.mockResolvedValue({ success: false, error: 'disk full' });
    await expect(
      applyContactProposalFields(
        context(s),
        { note: 'Likes Rust' },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('Failed to create note: disk full');
  });

  it('falls back to "Unknown error" when the note returns no data', async () => {
    const s = stubs();
    s.addNote.mockResolvedValue({ success: true, data: null });
    await expect(
      applyContactProposalFields(
        context(s),
        { how_we_met: 'Conference' },
        CONTACT_ID,
        newOutcome()
      )
    ).rejects.toThrow('Failed to create note: Unknown error');
  });
});
