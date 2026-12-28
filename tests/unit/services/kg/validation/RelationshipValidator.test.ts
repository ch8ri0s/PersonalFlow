// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationshipValidator unit tests (export-drift train).
 *
 * Pins the works_at missing-title warning: `title` is the canonical
 * works_at title key (CompanyRelationManager) — a relation carrying it
 * must NOT be warned as missing a job title, while a relation with none
 * of `title` / `position` / `job_title` still gets the advisory warning.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

import { RelationshipValidator } from '../../../../../src/services/kg/validation/RelationshipValidator';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

const ENTITY_ROWS: Record<string, Record<string, unknown>> = {
  'contact-1': {
    id: 'contact-1',
    type: 'Contact',
    name: 'Ada Lovelace',
    properties: '{}',
  },
  'company-1': {
    id: 'company-1',
    type: 'Company',
    name: 'Rocket Co',
    properties: '{}',
  },
  'task-1': {
    id: 'task-1',
    type: 'Task',
    name: 'Call Ada',
    properties: '{}',
  },
  'tag-1': { id: 'tag-1', type: 'Tag', name: 'vip', properties: '{}' },
};

function makeMockDb(): IDatabaseAccess {
  return {
    all: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM entities')) {
        const row = ENTITY_ROWS[String(params?.[0])];
        return row ? [row] : [];
      }
      // relations lookups (cardinality / custom validators): none exist
      return [];
    }),
    run: vi.fn(),
    exec: vi.fn(),
    prepare: vi.fn(),
  } as unknown as IDatabaseAccess;
}

describe('RelationshipValidator — works_at title keys', () => {
  let validator: RelationshipValidator;

  beforeEach(async () => {
    validator = new RelationshipValidator(makeMockDb());
    // Skip the async BaseService init path; register the default rules the
    // way initializeService would.
    (validator as unknown as { initialized: boolean }).initialized = true;
    await (
      validator as unknown as { initializeService(): Promise<void> }
    ).initializeService();
  });

  async function validateWorksAt(properties: Record<string, unknown>) {
    const result = await validator.validateRelationship({
      from_entity_id: 'contact-1',
      to_entity_id: 'company-1',
      relation_type: 'works_at',
      properties,
    } as never);
    expect(result.success).toBe(true);
    return result.data!;
  }

  it('does not warn about a missing title when the canonical title key is set', async () => {
    const data = await validateWorksAt({
      title: 'Chief Rocketeer',
      is_current: true,
    });
    expect(data.valid).toBe(true);
    expect(
      (data.warnings ?? []).some((w: string) => w.includes('missing job_title'))
    ).toBe(false);
  });

  it('still warns when none of title/position/job_title are present', async () => {
    const data = await validateWorksAt({ is_current: true });
    expect(data.valid).toBe(true);
    expect(
      (data.warnings ?? []).some((w: string) => w.includes('missing job_title'))
    ).toBe(true);
  });

  it('legacy keys (position / job_title) also satisfy the title check', async () => {
    const legacyPosition = await validateWorksAt({
      position: 'CTO',
      is_current: true,
    });
    expect(
      (legacyPosition.warnings ?? []).some((w: string) =>
        w.includes('missing job_title')
      )
    ).toBe(false);

    const legacyJobTitle = await validateWorksAt({
      job_title: 'Engineer',
      is_current: true,
    });
    expect(
      (legacyJobTitle.warnings ?? []).some((w: string) =>
        w.includes('missing job_title')
      )
    ).toBe(false);
  });
});

describe('RelationshipValidator — task_for (M9, AD-15)', () => {
  let validator: RelationshipValidator;

  beforeEach(async () => {
    validator = new RelationshipValidator(makeMockDb());
    (validator as unknown as { initialized: boolean }).initialized = true;
    await (
      validator as unknown as { initializeService(): Promise<void> }
    ).initializeService();
  });

  const check = async (from: string, to: string) => {
    const result = await validator.validateRelationship({
      from_entity_id: from,
      to_entity_id: to,
      relation_type: 'task_for',
    } as never);
    expect(result.success).toBe(true);
    return result.data!;
  };

  it('accepts Task -> Contact and Task -> Company', async () => {
    expect((await check('task-1', 'contact-1')).valid).toBe(true);
    expect((await check('task-1', 'company-1')).valid).toBe(true);
  });

  it('rejects a Task linked to a Tag', async () => {
    expect((await check('task-1', 'tag-1')).valid).toBe(false);
  });

  it('rejects task_for from a non-Task entity', async () => {
    expect((await check('contact-1', 'company-1')).valid).toBe(false);
  });
});

/**
 * Story 95.1 — person-to-person relations: Contact↔Contact only, and one row
 * per fact (no reverse / inverse duplicate of a current relation).
 */
describe('RelationshipValidator — person relations (Story 95.1)', () => {
  type StoredRelation = {
    from_entity_id: string;
    to_entity_id: string;
    relation_type: string;
    is_current: number;
    deleted_at: string | null;
  };

  const PEOPLE: Record<string, Record<string, unknown>> = {
    ana: { id: 'ana', type: 'Contact', name: 'Ana Ruiz', properties: '{}' },
    ben: { id: 'ben', type: 'Contact', name: 'Ben Ortiz', properties: '{}' },
    noname: {
      id: 'noname',
      type: 'Contact',
      name: null,
      properties: JSON.stringify({ first_name: 'Cleo', last_name: 'Diaz' }),
    },
    acme: { id: 'acme', type: 'Company', name: 'Acme', properties: '{}' },
    anon: { id: 'anon', type: 'Contact', name: null, properties: '{}' },
    me: { id: 'me', type: 'User', name: 'Me', properties: '{}' },
  };

  let stored: StoredRelation[];
  let validator: RelationshipValidator;

  /**
   * Mock `all` that evaluates the duplicate query's shape: positional
   * params `[from, to, type, to, from, reverseType]`; undeleted rows in
   * either leg, current rows first (`ORDER BY is_current DESC`).
   */
  function makePeopleDb(): IDatabaseAccess {
    return {
      all: vi.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('FROM entities')) {
          const row = PEOPLE[String(params[0])];
          return row ? [row] : [];
        }
        if (sql.includes('FROM relations') && params.length === 6) {
          const [from, to, type, rFrom, rTo, rType] = params;
          return stored
            .filter((r) => r.deleted_at === null)
            .filter(
              (r) =>
                (r.from_entity_id === from &&
                  r.to_entity_id === to &&
                  r.relation_type === type) ||
                (rType !== null &&
                  r.from_entity_id === rFrom &&
                  r.to_entity_id === rTo &&
                  r.relation_type === rType)
            )
            .sort((a, b) => b.is_current - a.is_current)
            .slice(0, 1);
        }
        return [];
      }),
      run: vi.fn(),
      exec: vi.fn(),
      prepare: vi.fn(),
    } as unknown as IDatabaseAccess;
  }

  beforeEach(async () => {
    stored = [];
    validator = new RelationshipValidator(makePeopleDb());
    (validator as unknown as { initialized: boolean }).initialized = true;
    await (
      validator as unknown as { initializeService(): Promise<void> }
    ).initializeService();
  });

  function store(from: string, to: string, type: string, is_current = 1): void {
    stored.push({
      from_entity_id: from,
      to_entity_id: to,
      relation_type: type,
      is_current,
      deleted_at: null,
    });
  }

  async function check(from: string, to: string, type: string) {
    const result = await validator.validateRelationship({
      from_entity_id: from,
      to_entity_id: to,
      relation_type: type,
    });
    expect(result.success).toBe(true);
    return result.data!;
  }

  it('saves a new relation when nothing is stored', async () => {
    const data = await check('ana', 'ben', 'knows');
    expect(data.valid).toBe(true);
    expect(data.errors).toEqual([]);
  });

  it('refuses the symmetric reverse and names the stored relation', async () => {
    store('ben', 'ana', 'knows');
    const data = await check('ana', 'ben', 'knows');
    expect(data.valid).toBe(false);
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz',
    ]);
  });

  it('refuses the same fact in the same direction', async () => {
    store('ana', 'ben', 'colleague_of');
    const data = await check('ana', 'ben', 'colleague_of');
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ana Ruiz is a colleague of Ben Ortiz',
    ]);
  });

  it('refuses reports_to when the inverse manages is current', async () => {
    store('ben', 'ana', 'manages');
    const data = await check('ana', 'ben', 'reports_to');
    expect(data.valid).toBe(false);
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz manages Ana Ruiz',
    ]);
  });

  it('refuses manages when the inverse reports_to is current', async () => {
    store('ben', 'ana', 'reports_to');
    const data = await check('ana', 'ben', 'manages');
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz reports to Ana Ruiz',
    ]);
  });

  it('refuses an ended symmetric reverse by name, flagged ended (Story 95.2)', async () => {
    store('ben', 'ana', 'knows', 0);
    const data = await check('ana', 'ben', 'knows');
    expect(data.valid).toBe(false);
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz',
    ]);
    expect(data.duplicate).toEqual({
      from_entity_id: 'ben',
      from_name: 'Ben Ortiz',
      to_entity_id: 'ana',
      to_name: 'Ana Ruiz',
      relation_type: 'knows',
      is_ended: true,
    });
  });

  it('refuses reports_to when the inverse manages has ended (Story 95.2)', async () => {
    store('ben', 'ana', 'manages', 0);
    const data = await check('ana', 'ben', 'reports_to');
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz manages Ana Ruiz',
    ]);
    expect(data.duplicate).toMatchObject({
      relation_type: 'manages',
      is_ended: true,
    });
  });

  it('refuses an ended same-direction relation by name, no Past guidance in the English text', async () => {
    store('ana', 'ben', 'knows', 0);
    const data = await check('ana', 'ben', 'knows');
    expect(data.valid).toBe(false);
    expect(data.errors).toEqual([
      'Ana Ruiz and Ben Ortiz are already recorded: Ana Ruiz knows Ben Ortiz',
    ]);
    expect(data.duplicate).toMatchObject({
      from_entity_id: 'ana',
      to_entity_id: 'ben',
      is_ended: true,
    });
  });

  it('sends a null name for a contact that only has its id (Story 95.2)', async () => {
    store('anon', 'ana', 'knows');
    const data = await check('ana', 'anon', 'knows');
    // The English text keeps the id fallback; the app words null as unnamed.
    expect(data.errors).toEqual([
      'Ana Ruiz and anon are already recorded: anon knows Ana Ruiz',
    ]);
    expect(data.duplicate).toMatchObject({
      from_entity_id: 'anon',
      from_name: null,
      to_name: 'Ana Ruiz',
    });
  });

  it('flags a current blocking row as not ended', async () => {
    store('ana', 'ben', 'knows');
    const data = await check('ana', 'ben', 'knows');
    expect(data.duplicate).toMatchObject({ is_ended: false });
  });

  it('saves the reverse of a directed, non-inverse type (different fact)', async () => {
    store('ben', 'ana', 'mentored_by');
    expect((await check('ana', 'ben', 'mentored_by')).valid).toBe(true);
  });

  it('names a contact without a stored name from its first/last name', async () => {
    store('noname', 'ana', 'knows');
    const data = await check('ana', 'noname', 'knows');
    expect(data.errors).toEqual([
      'Ana Ruiz and Cleo Diaz are already recorded: Cleo Diaz knows Ana Ruiz',
    ]);
  });

  it.each([
    ['ana', 'acme'],
    ['acme', 'ana'],
  ])(
    'refuses knows between %s and %s with one person message',
    async (from, to) => {
      const data = await check(from, to, 'knows');
      expect(data.valid).toBe(false);
      expect(data.errors).toEqual(['knows links two people']);
    }
  );

  // Story 95.3 — the "I know them" marker: `knows` from the User to a Contact.
  describe('the User → Contact knows marker (Story 95.3)', () => {
    it('accepts knows from the User to a contact', async () => {
      const data = await check('me', 'ana', 'knows');
      expect(data).toMatchObject({ valid: true, errors: [] });
    });

    it.each([
      ['ana', 'me', 'knows'],
      ['me', 'acme', 'knows'],
      ['me', 'ana', 'colleague_of'],
      ['me', 'ana', 'reports_to'],
    ])(
      'refuses %s → %s %s with the endpoint message',
      async (from, to, type) => {
        const data = await check(from, to, type);
        expect(data.valid).toBe(false);
        expect(data.errors).toEqual([`${type} links two people`]);
      }
    );

    it('refuses a second marker row, current or ended', async () => {
      store('me', 'ana', 'knows', 0);
      const data = await check('me', 'ana', 'knows');
      expect(data.valid).toBe(false);
      expect(data.errors).toEqual([
        'Me and Ana Ruiz are already recorded: Me knows Ana Ruiz',
      ]);
    });
  });
});
