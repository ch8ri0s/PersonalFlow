// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — vCard import pipeline: file dedupe, collapse, engine options,
 * report. The engine is faked; the real-SQLite path is covered by
 * tests/integration/vcard-import.integration.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  importVCardFiles,
  type VCardBulkImporter,
} from '../../../../../../src/services/kg/workflows/vcard/VCardImportService';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../src/services/kg/workflows/deduplication/config';
import type { BulkImportOptions } from '../../../../../../src/services/kg/workflows/helpers/types';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const card = (...lines: string[]) =>
  ['BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD'].join('\r\n') + '\r\n';
const file = (name: string, text: string) => ({
  name,
  content_base64: b64(text),
});

interface FakeOutcome {
  created?: number;
  merged?: number;
  skipped?: number;
  errors?: number[];
}

function fakeEngine(outcome: FakeOutcome = {}) {
  const calls: BulkImportOptions[] = [];
  const engine: VCardBulkImporter = {
    bulkImport: vi.fn(async (options: BulkImportOptions) => {
      calls.push(options);
      const entity = (id: string) => ({ id }) as never;
      const items = options.items ?? [];
      return {
        success: true,
        data: {
          total_processed: items.length,
          created: Array.from(
            { length: outcome.created ?? items.length },
            (_, i) => entity(`c${i}`)
          ),
          updated: [],
          merged: Array.from({ length: outcome.merged ?? 0 }, (_, i) =>
            entity(`m${i}`)
          ),
          skipped: Array.from({ length: outcome.skipped ?? 0 }, (_, i) =>
            entity(`s${i}`)
          ),
          errors: (outcome.errors ?? []).map((index) => ({
            index,
            item: items[index]!,
            error: 'boom',
          })),
          warnings: [],
          processing_time_ms: 1,
        },
      };
    }),
  };
  return { engine, calls };
}

describe('importVCardFiles', () => {
  it('imports every card of a multi-contact file with auto-merge dedup', async () => {
    const { engine, calls } = fakeEngine();
    const report = await importVCardFiles(engine, {
      files: [
        file(
          'three.vcf',
          card('FN:Ada Lovelace', 'EMAIL:ada@example.com') +
            card('FN:Alan Turing', 'TEL:+44 20 7946 0958') +
            card('FN:Grace Hopper', 'ORG:Navy')
        ),
      ],
      duplicate_handling: 'skip',
      user_id: 'u1',
    });

    expect(report).toEqual({
      added: 3,
      merged: 0,
      skipped: 0,
      files: [{ name: 'three.vcf', status: 'read', contact_count: 3 }],
      not_imported: [],
    });
    expect(calls).toHaveLength(1);
    const options = calls[0]!;
    expect(options).toMatchObject({
      auto_deduplicate: true,
      duplicate_handling: 'skip',
      duplicate_threshold: DEFAULT_DEDUP_CONFIG.thresholds.autoMerge,
      create_relations: true,
      user_id: 'u1',
      source: 'vcard_import',
    });
    expect(options.items?.map((i) => i.data.first_name)).toEqual([
      'Ada',
      'Alan',
      'Grace',
    ]);
  });

  it('turns create_anyway into auto_deduplicate: false', async () => {
    const { engine, calls } = fakeEngine();
    await importVCardFiles(engine, {
      files: [file('a.vcf', card('FN:A B'))],
      duplicate_handling: 'create_anyway',
    });
    expect(calls[0]).toMatchObject({
      auto_deduplicate: false,
      duplicate_handling: 'create_anyway',
    });
  });

  it('decodes 2.1 QP + CHARSET names', async () => {
    const { engine, calls } = fakeEngine();
    const text =
      'BEGIN:VCARD\r\nVERSION:2.1\r\nN;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:Z=E9\r\nEND:VCARD\r\n';
    await importVCardFiles(engine, {
      files: [file('qp.vcf', text)],
      duplicate_handling: 'skip',
    });
    expect(calls[0]?.items?.[0]?.data.last_name).toBe('Zé');
  });

  it('lists an empty file as "no contacts found" and does not call the engine', async () => {
    const { engine } = fakeEngine();
    const report = await importVCardFiles(engine, {
      files: [file('empty.vcf', 'nothing here\n')],
      duplicate_handling: 'skip',
    });
    expect(report.files).toEqual([
      { name: 'empty.vcf', status: 'no_contacts', contact_count: 0 },
    ]);
    expect(report.added).toBe(0);
    expect(engine.bulkImport).not.toHaveBeenCalled();
  });

  it('imports the readable cards of a partly unreadable file and names the broken one', async () => {
    const { engine, calls } = fakeEngine();
    const text =
      'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Broken Bob\r\n' +
      card('FN:Whole Wendy');
    const report = await importVCardFiles(engine, {
      files: [file('partial.vcf', text)],
      duplicate_handling: 'skip',
    });
    expect(calls[0]?.items).toHaveLength(1);
    expect(report.added).toBe(1);
    expect(report.not_imported).toEqual([
      {
        file: 'partial.vcf',
        position: 1,
        name: 'Broken Bob',
        reason: 'unreadable',
      },
    ]);
  });

  it('collapses the same person across two files into one contact', async () => {
    const { engine, calls } = fakeEngine();
    const report = await importVCardFiles(engine, {
      files: [
        file('a.vcf', card('FN:Ada Lovelace', 'EMAIL:ada@example.com')),
        file(
          'b.vcf',
          card(
            'FN:Ada L.',
            'EMAIL:ADA@example.com',
            'TEL:+44 20 7946 0958',
            'TITLE:Countess'
          )
        ),
      ],
      duplicate_handling: 'skip',
    });
    expect(calls[0]?.items).toHaveLength(1);
    expect(calls[0]?.items?.[0]?.data).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
      phone: '+44 20 7946 0958',
      job_title: 'Countess',
    });
    expect(calls[0]?.items?.[0]?.data.emails).toBeUndefined();
    expect(report.merged).toBe(1);
    expect(report.added).toBe(1);
  });

  it('collapses transitively by email, E.164 phone and UID', async () => {
    const { engine, calls } = fakeEngine();
    const report = await importVCardFiles(engine, {
      files: [
        file(
          'chain.vcf',
          card('FN:One', 'EMAIL:one@example.com') +
            card('FN:Two', 'EMAIL:one@example.com', 'TEL:+41 79 123 45 67') +
            card('FN:Three', 'TEL:+41791234567', 'UID:abc') +
            card('FN:Four', 'UID:abc') +
            card('FN:Other', 'EMAIL:other@example.com')
        ),
      ],
      duplicate_handling: 'skip',
    });
    expect(calls[0]?.items?.map((i) => i.data.first_name)).toEqual([
      'One',
      'Other',
    ]);
    expect(report.merged).toBe(3);
  });

  it('prefers a real name over the email stand-in when collapsing', async () => {
    const { engine, calls } = fakeEngine();
    await importVCardFiles(engine, {
      files: [
        file(
          'mix.vcf',
          card('EMAIL:sam@example.com') +
            card('FN:Sam Carter', 'EMAIL:sam@example.com')
        ),
      ],
      duplicate_handling: 'skip',
    });
    expect(calls[0]?.items?.[0]?.data).toMatchObject({
      first_name: 'Sam',
      last_name: 'Carter',
    });
  });

  it('imports byte-identical files once and lists the copy as duplicate', async () => {
    const { engine, calls } = fakeEngine();
    const text = card('FN:Same Person', 'EMAIL:same@example.com');
    const report = await importVCardFiles(engine, {
      files: [file('one.vcf', text), file('copy.vcf', text)],
      duplicate_handling: 'skip',
    });
    expect(calls[0]?.items).toHaveLength(1);
    expect(report.files).toEqual([
      { name: 'one.vcf', status: 'read', contact_count: 1 },
      { name: 'copy.vcf', status: 'duplicate', contact_count: 0 },
    ]);
  });

  it('reports existing contacts skipped and merged by the engine', async () => {
    const { engine } = fakeEngine({ created: 0, skipped: 1 });
    const report = await importVCardFiles(engine, {
      files: [file('a.vcf', card('FN:Existing One', 'EMAIL:e@example.com'))],
      duplicate_handling: 'skip',
    });
    expect(report).toMatchObject({ added: 0, skipped: 1, merged: 0 });

    const update = fakeEngine({ created: 0, merged: 1 });
    const updated = await importVCardFiles(update.engine, {
      files: [file('a.vcf', card('FN:Existing One', 'EMAIL:e@example.com'))],
      duplicate_handling: 'update',
    });
    expect(updated).toMatchObject({ added: 0, skipped: 0, merged: 1 });
  });

  it('names groups and unnamed entries and imports nothing when that is all', async () => {
    const { engine } = fakeEngine();
    const report = await importVCardFiles(engine, {
      files: [
        file(
          'groups.vcf',
          card('KIND:group', 'FN:Book club') + card('ORG:Nameless Inc')
        ),
      ],
      duplicate_handling: 'skip',
    });
    expect(report.added).toBe(0);
    expect(report.files[0]).toEqual({
      name: 'groups.vcf',
      status: 'read',
      contact_count: 0,
    });
    expect(report.not_imported).toEqual([
      { file: 'groups.vcf', position: 1, name: 'Book club', reason: 'group' },
      {
        file: 'groups.vcf',
        position: 2,
        name: 'Nameless Inc',
        reason: 'no_name',
      },
    ]);
    expect(engine.bulkImport).not.toHaveBeenCalled();
  });

  it('names entries the engine failed to write', async () => {
    const { engine } = fakeEngine({ created: 1, errors: [1] });
    const report = await importVCardFiles(engine, {
      files: [file('a.vcf', card('FN:Fine Fred') + card('FN:Failing Fay'))],
      duplicate_handling: 'skip',
    });
    expect(report.not_imported).toEqual([
      { file: 'a.vcf', position: 2, name: 'Failing Fay', reason: 'failed' },
    ]);
  });

  it('throws the engine error so the handler can report it', async () => {
    const engine: VCardBulkImporter = {
      bulkImport: vi.fn(async () => ({
        success: false,
        error: 'database is locked',
      })) as never,
    };
    await expect(
      importVCardFiles(engine, {
        files: [file('a.vcf', card('FN:A B'))],
        duplicate_handling: 'skip',
      })
    ).rejects.toThrow('database is locked');
  });
});
