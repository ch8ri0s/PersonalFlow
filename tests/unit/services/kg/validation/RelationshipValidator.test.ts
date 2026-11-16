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
