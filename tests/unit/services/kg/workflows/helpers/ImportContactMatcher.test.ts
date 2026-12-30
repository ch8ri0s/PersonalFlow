// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1294 — the per-run import matcher: recall through the sweep's blocking
 * keys over a pool read once, decision by the UnifiedDedupMatcher `auto`
 * band (the creation-time `scoreBestMatchCandidate`), and an index that
 * follows the run's own writes.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  ImportContactMatcher,
  ImportContactPoolError,
  MAX_CANDIDATES_PER_ROW,
  importRowContact,
  importUpdatedContact,
} from '../../../../../../src/services/kg/workflows/helpers/ImportContactMatcher';
import { UnifiedDedupMatcher } from '../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { BlockingKeyService } from '../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

const contact = (id: string, properties: Record<string, unknown>): Entity =>
  ({
    id,
    type: 'Contact',
    name: `${properties.first_name ?? ''} ${properties.last_name ?? ''}`.trim(),
    properties,
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  }) as Entity;

function matcherOver(
  pool: Entity[],
  unifiedMatcher = new UnifiedDedupMatcher()
) {
  const loadContacts = vi.fn(async () => pool);
  const matcher = new ImportContactMatcher({
    unifiedMatcher,
    blockingKeys: new BlockingKeyService({ repo: {} as never }),
    loadContacts,
  });
  return { matcher, loadContacts };
}

const ann = contact('c-ann', {
  first_name: 'Ann',
  last_name: 'Lee',
  email: 'ann@example.com',
});

describe('ImportContactMatcher (DW-1294)', () => {
  it('finds the contact sharing an identity key in the auto band', async () => {
    const { matcher } = matcherOver([ann]);
    await expect(
      matcher.findDuplicate({
        first_name: 'Ann',
        last_name: 'Lee',
        email: ' ANN@example.com ',
      })
    ).resolves.toBe(ann);
  });

  it('a review-band candidate (same name only) is not a duplicate', async () => {
    const { matcher } = matcherOver([ann]);
    await expect(
      matcher.findDuplicate({ first_name: 'Ann', last_name: 'Lee' })
    ).resolves.toBeNull();
  });

  it('a row sharing no key with any contact is never scored', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const scorePair = vi.spyOn(unifiedMatcher, 'scorePair');
    const { matcher } = matcherOver([ann], unifiedMatcher);
    await expect(
      matcher.findDuplicate({ first_name: 'Zed', email: 'zed@other.example' })
    ).resolves.toBeNull();
    expect(scorePair).not.toHaveBeenCalled();
  });

  it('reads the pool once per run, even for concurrent first lookups', async () => {
    const { matcher, loadContacts } = matcherOver([ann]);
    await Promise.all([
      matcher.findDuplicate({ email: 'ann@example.com' }),
      matcher.findDuplicate({ email: 'ann@example.com' }),
    ]);
    await matcher.findDuplicate({ email: 'ann@example.com' });
    expect(loadContacts).toHaveBeenCalledTimes(1);
  });

  it('picks the highest-scoring auto candidate', async () => {
    // Both share the email and name; only the stronger one agrees on the
    // company too. The weaker comes first, so order alone cannot win.
    const weaker = contact('c-weak', { ...ann.properties });
    const stronger = contact('c-strong', {
      ...ann.properties,
      company: 'Acme',
    });
    const row = {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
      company: 'Acme',
    };
    for (const pool of [
      [weaker, stronger],
      [stronger, weaker],
    ]) {
      await expect(matcherOver(pool).matcher.findDuplicate(row)).resolves.toBe(
        stronger
      );
    }
  });

  it('passes the row source to the matcher (same-source compare)', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const scorePair = vi.spyOn(unifiedMatcher, 'scorePair');
    const appleAnn = contact('c-apple', {
      ...ann.properties,
      source: 'apple',
    });
    const { matcher } = matcherOver([appleAnn], unifiedMatcher);
    // No source-record reader: the strings decide, as at creation time.
    await expect(
      matcher.findDuplicate({ ...ann.properties }, 'apple')
    ).resolves.toBeNull();
    expect(scorePair).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ aSource: 'apple', bSource: 'apple' })
    );
    await expect(
      matcher.findDuplicate({ ...ann.properties }, 'csv_import_s1')
    ).resolves.toBe(appleAnn);
  });

  it('remember: a contact the run creates matches later rows', async () => {
    const { matcher } = matcherOver([]);
    const row = { first_name: 'Bo', last_name: 'Ek', email: 'bo@x.io' };
    await expect(matcher.findDuplicate(row)).resolves.toBeNull();
    const created = contact('c-bo', row);
    matcher.remember(created);
    await expect(matcher.findDuplicate({ ...row })).resolves.toBe(created);
  });

  it('remember replaces a contact by id (its new keys, not the old)', async () => {
    const { matcher } = matcherOver([ann]);
    await matcher.findDuplicate({ email: 'ann@example.com' });
    const moved = contact('c-ann', {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@new.example',
    });
    matcher.remember(moved);
    await expect(
      matcher.findDuplicate({
        first_name: 'Ann',
        last_name: 'Lee',
        email: 'ann@example.com',
      })
    ).resolves.toBeNull();
    await expect(
      matcher.findDuplicate({
        first_name: 'Ann',
        last_name: 'Lee',
        email: 'ann@new.example',
      })
    ).resolves.toBe(moved);
  });

  it('forget drops a contact (a rolled-back batch); unknown ids are a no-op', async () => {
    const { matcher } = matcherOver([ann]);
    await matcher.findDuplicate({ email: 'nobody@x.io' });
    matcher.forget('not-indexed');
    matcher.forget(ann.id);
    await expect(
      matcher.findDuplicate({ ...ann.properties })
    ).resolves.toBeNull();
  });

  it('remember before the pool is read, and of a non-contact, changes nothing', async () => {
    const { matcher, loadContacts } = matcherOver([]);
    matcher.remember(contact('c-early', { email: 'early@x.io' }));
    matcher.forget('c-early');
    expect(loadContacts).not.toHaveBeenCalled();
    await matcher.findDuplicate({ email: 'x@x.io' });
    matcher.remember({
      ...contact('co-1', { email: 'early@x.io' }),
      type: 'Company',
    } as Entity);
    await expect(
      matcher.findDuplicate({ email: 'early@x.io', first_name: 'E' })
    ).resolves.toBeNull();
  });

  it('identity keys are collected first, so a broad name bucket never crowds out an email match', async () => {
    // Many same-name contacts (one name bucket) and the real person last.
    const namesakes = Array.from(
      { length: MAX_CANDIDATES_PER_ROW + 10 },
      (_, i) => contact(`c-name-${i}`, { first_name: 'Ann', last_name: 'Lee' })
    );
    const unifiedMatcher = new UnifiedDedupMatcher();
    const scorePair = vi.spyOn(unifiedMatcher, 'scorePair');
    const { matcher } = matcherOver([...namesakes, ann], unifiedMatcher);
    await expect(
      matcher.findDuplicate({
        first_name: 'Ann',
        last_name: 'Lee',
        email: 'ann@example.com',
      })
    ).resolves.toBe(ann);
    expect(scorePair).toHaveBeenCalledTimes(MAX_CANDIDATES_PER_ROW);
    expect(scorePair.mock.calls[0]![2]).toMatchObject({ bId: ann.id });
  });

  it('among more namesakes than the cap, the one also sharing the company is scored', async () => {
    const namesakes = Array.from(
      { length: MAX_CANDIDATES_PER_ROW + 10 },
      (_, i) => contact(`c-name-${i}`, { first_name: 'Ann', last_name: 'Lee' })
    );
    const colleague = contact('c-colleague', {
      first_name: 'Ann',
      last_name: 'Lee',
      company: 'Acme',
    });
    const { matcher } = matcherOver([...namesakes, colleague]);
    // Name + company agree: two corroborating fields, the auto band.
    await expect(
      matcher.findDuplicate({
        first_name: 'Ann',
        last_name: 'Lee',
        company: 'Acme',
      })
    ).resolves.toBe(colleague);
  });

  it('a contact with several emails is found by any of them', async () => {
    const multi = contact('c-multi', {
      first_name: 'Cy',
      last_name: 'Bo',
      email: 'cy@work.example',
      emails: [{ address: 'cy@home.example' }],
    });
    const { matcher } = matcherOver([multi]);
    await expect(
      matcher.findDuplicate({
        first_name: 'Cy',
        last_name: 'Bo',
        email: 'cy@home.example',
      })
    ).resolves.toBe(multi);
  });

  it('a failed pool read fails every lookup of the run with one typed error, read once', async () => {
    const loadContacts = vi.fn(async () => {
      throw new Error('Unexpected token in JSON');
    });
    const matcher = new ImportContactMatcher({
      unifiedMatcher: new UnifiedDedupMatcher(),
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts,
    });
    const first = matcher.findDuplicate({
      first_name: 'Ann',
      last_name: 'Lee',
    });
    await expect(first).rejects.toBeInstanceOf(ImportContactPoolError);
    await expect(first).rejects.toThrow(/Unexpected token in JSON/);
    await expect(
      matcher.findDuplicate({ email: 'ann@example.com' })
    ).rejects.toBeInstanceOf(ImportContactPoolError);
    expect(loadContacts).toHaveBeenCalledTimes(1);
  });
});

describe('ImportContactMatcher update mode (DW-1305)', () => {
  const alan = contact('c-alan', {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: '+44 20 7946 0001',
  });
  const changedPhone = {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: '+44 20 7946 9999',
  };
  const update = { update: true };

  it('same email with a changed phone: update mode matches, skip mode does not', async () => {
    const { matcher } = matcherOver([alan]);
    await expect(matcher.findDuplicate(changedPhone)).resolves.toBeNull();
    await expect(
      matcher.findDuplicate(changedPhone, undefined, {})
    ).resolves.toBeNull();
    await expect(
      matcher.findDuplicate(changedPhone, undefined, update)
    ).resolves.toBe(alan);
  });

  it('a changed phone in the phones list is ignored too', async () => {
    const { matcher } = matcherOver([alan]);
    const row = {
      ...changedPhone,
      phone: undefined,
      phones: [{ number: '+44 20 7946 9999' }],
    };
    await expect(matcher.findDuplicate(row, undefined, update)).resolves.toBe(
      alan
    );
  });

  it('a different email stays a new contact', async () => {
    const { matcher } = matcherOver([alan]);
    await expect(
      matcher.findDuplicate(
        { ...changedPhone, email: 'a.turing@other.example' },
        undefined,
        update
      )
    ).resolves.toBeNull();
  });

  it('the same phone with a different email stays a new contact', async () => {
    const { matcher } = matcherOver([alan]);
    await expect(
      matcher.findDuplicate(
        {
          ...changedPhone,
          email: 'a.turing@other.example',
          phone: '+44 20 7946 0001',
        },
        undefined,
        update
      )
    ).resolves.toBeNull();
  });

  it('no email on the row: name + company with a changed phone stays a new contact', async () => {
    const joan = contact('c-joan', {
      first_name: 'Joan',
      last_name: 'Clarke',
      company: 'Bletchley Park',
      phone: '+44 20 7946 0002',
    });
    const { matcher } = matcherOver([joan]);
    await expect(
      matcher.findDuplicate(
        {
          first_name: 'Joan',
          last_name: 'Clarke',
          company: 'Bletchley Park',
          phone: '+44 20 7946 9999',
        },
        undefined,
        update
      )
    ).resolves.toBeNull();
  });

  it('a role mailbox is no email evidence: stays a new contact', async () => {
    const desk = contact('c-desk', {
      first_name: 'Front',
      last_name: 'Desk',
      email: 'info@bletchley.example',
      phone: '+44 20 7946 0003',
    });
    const { matcher } = matcherOver([desk]);
    await expect(
      matcher.findDuplicate(
        {
          first_name: 'Hugh',
          last_name: 'Alexander',
          email: 'info@bletchley.example',
          phone: '+44 20 7946 9999',
        },
        undefined,
        update
      )
    ).resolves.toBeNull();
  });

  it('a disagreeing LinkedIn URL still caps the pair, whatever the phone', async () => {
    const linked = contact('c-linked', {
      ...alan.properties,
      linkedin_url: 'https://www.linkedin.com/in/alan-turing',
    });
    const { matcher } = matcherOver([linked]);
    await expect(
      matcher.findDuplicate(
        {
          ...changedPhone,
          linkedin_url: 'https://www.linkedin.com/in/someone-else',
        },
        undefined,
        update
      )
    ).resolves.toBeNull();
  });

  it('same source keeps its downgrade in update mode', async () => {
    const appleAlan = contact('c-apple-alan', {
      ...alan.properties,
      source: 'apple',
    });
    const { matcher } = matcherOver([appleAlan]);
    await expect(
      matcher.findDuplicate(changedPhone, 'apple', update)
    ).resolves.toBeNull();
    await expect(
      matcher.findDuplicate(changedPhone, 'csv_import_s1', update)
    ).resolves.toBe(appleAlan);
  });

  it('an auto-band candidate is not rescored', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const scorePair = vi.spyOn(unifiedMatcher, 'scorePair');
    const { matcher } = matcherOver([alan], unifiedMatcher);
    await matcher.findDuplicate(
      { ...changedPhone, phone: '+44 20 7946 0001' },
      undefined,
      update
    );
    expect(scorePair).toHaveBeenCalledTimes(1);
  });

  it('the rescore never changes the row the caller passed', async () => {
    const { matcher } = matcherOver([alan]);
    const row = { ...changedPhone };
    await matcher.findDuplicate(row, undefined, update);
    expect(row).toEqual(changedPhone);
  });

  describe('rememberUpdated', () => {
    const alanItem = {
      entity_type: 'Contact' as const,
      data: { first_name: 'Alan', last_name: 'Turing', phone: '+44 1' },
      source: 'csv_import_s1',
    };

    it('importUpdatedContact overlays the row on the contact, keeping its id and source', () => {
      const stored = { ...alan, source: 'apple' } as Entity;
      expect(importUpdatedContact(stored, alanItem)).toMatchObject({
        id: 'c-alan',
        type: 'Contact',
        name: 'Alan Turing',
        source: 'apple',
        properties: {
          email: 'alan@bletchley.example',
          phone: '+44 1',
        },
      });
    });

    it('later rows match the contact as the update leaves it', async () => {
      const { matcher } = matcherOver([alan]);
      const phoneOnly = {
        first_name: 'Alan',
        last_name: 'Turing',
        phone: '+44 20 7946 9999',
      };
      await expect(matcher.findDuplicate(phoneOnly)).resolves.toBeNull();
      matcher.rememberUpdated(
        importUpdatedContact(alan, { ...alanItem, data: changedPhone })
      );
      await expect(matcher.findDuplicate(phoneOnly)).resolves.toMatchObject({
        id: 'c-alan',
      });
    });

    it('its undo restores the record indexed before (a rolled-back batch)', async () => {
      const { matcher } = matcherOver([alan]);
      await matcher.findDuplicate({ email: 'alan@bletchley.example' });
      const undo = matcher.rememberUpdated(
        importUpdatedContact(alan, {
          ...alanItem,
          data: { ...changedPhone, email: 'new@bletchley.example' },
        })
      );
      await expect(
        matcher.findDuplicate({ email: 'alan@bletchley.example' })
      ).resolves.toBeNull();
      undo();
      await expect(
        matcher.findDuplicate({ email: 'alan@bletchley.example' })
      ).resolves.toBe(alan);
      await expect(
        matcher.findDuplicate({ email: 'new@bletchley.example' })
      ).resolves.toBeNull();
    });

    it('its undo drops a record that was not indexed before', async () => {
      const { matcher } = matcherOver([]);
      await matcher.findDuplicate({ email: 'x@example.com' });
      const created = importRowContact('row-1', {
        ...alanItem,
        data: changedPhone,
      });
      const undo = matcher.rememberUpdated(created);
      await expect(matcher.findDuplicate(changedPhone)).resolves.toMatchObject({
        id: 'row-1',
      });
      undo();
      await expect(matcher.findDuplicate(changedPhone)).resolves.toBeNull();
    });

    it('forget clears the remembered record, so a later undo cannot resurrect it', async () => {
      const { matcher } = matcherOver([alan]);
      await matcher.findDuplicate({ email: 'alan@bletchley.example' });
      matcher.forget('c-alan');
      const undo = matcher.rememberUpdated(
        importUpdatedContact(alan, { ...alanItem, data: changedPhone })
      );
      undo();
      await expect(
        matcher.findDuplicate({ email: 'alan@bletchley.example' })
      ).resolves.toBeNull();
    });
  });
});
