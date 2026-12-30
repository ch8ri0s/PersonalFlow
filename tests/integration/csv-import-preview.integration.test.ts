// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1132 — the CSV import preview on real files and real SQLite.
 *
 * Drives the REAL bulk-import handlers (payloads parsed by their real Zod
 * schemas) over the real CSVParserService, workflow ValidationService and
 * BulkImportService of the KG test environment:
 *
 *   upload-csv → validate → detect-duplicates → (preview) → execute
 *
 * and checks, per fixture, that the preview the renderer builds
 * (`buildImportPreview`, the same pure function the options step runs)
 * names the outcome execute then produces: rows forecast `skip` are not
 * written, `update` rows land on the existing contact, `create` rows add one.
 *
 * Fixtures: tests/fixtures/csv/import-preview/ (quoted fields with commas,
 * doubled quotes and a line break; UTF-8 BOM; `;` delimiter with accents;
 * an existing contact and a row repeated in the file; empty required
 * fields and an invalid email). The large file is generated.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import * as path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ImportRowPreview } from '../../src/renderer/src/components/BulkImport/components/ImportRowPreview';

// The preview component renders in the language the test picks, from the
// real en/fr locale files (row problems must read right in both).
const i18nHolder = vi.hoisted(() => ({
  modules: {} as Record<string, { useTranslation: () => unknown }>,
  lng: 'en' as 'en' | 'fr',
}));
vi.mock('react-i18next', async () => {
  const { realI18nModule } = await import('../helpers/realI18nMock');
  i18nHolder.modules.en = await realI18nModule('en');
  i18nHolder.modules.fr = await realI18nModule('fr');
  return {
    useTranslation: () => i18nHolder.modules[i18nHolder.lng].useTranslation(),
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
});
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getAllEntitiesByType,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';
import { registerBulkImportHandlers } from '../../src/electron/handlers/migrated/bulkImportHandlers';
import { schemas } from '../../src/electron/validation/schemas';
import { CSVParserService } from '../../src/services/kg/workflows/CSVParserService';
import { ValidationService } from '../../src/services/kg/workflows/ValidationService';
import {
  buildImportPreview,
  countPreview,
  type DuplicateHandling,
  type PreviewRow,
} from '../../src/renderer/src/components/BulkImport/importPreview';
import type { CsvDuplicatePreview } from '../../src/renderer/src/ipc/operations/miscOperations';
import { makeMockFactory } from '../unit/handlers/helpers/handlerTestKit';

// The node project mocks `node:fs`; the fixtures are real files.
const fs = await vi.importActual<typeof import('node:fs')>('node:fs');

const FIXTURES = path.join(__dirname, '../fixtures/csv/import-preview');

/** How the renderer reads a chosen file: `File.text()` decodes UTF-8 and drops a BOM. */
const asRendererReadsIt = (name: string) =>
  new TextDecoder('utf-8').decode(fs.readFileSync(path.join(FIXTURES, name)));

type Mapping = { csv_column_name: string; mapped_to_field: string | null };

const STANDARD_MAPPINGS: Mapping[] = [
  { csv_column_name: 'First Name', mapped_to_field: 'first_name' },
  { csv_column_name: 'Last Name', mapped_to_field: 'last_name' },
  { csv_column_name: 'Email', mapped_to_field: 'email' },
];

/** snake_case → camelCase, as the typed client converts answers. */
const camel = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(camel);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
        camel(v),
      ])
    );
  }
  return value;
};

describe('CSV import preview on real files (DW-1132)', () => {
  let env: KGTestEnvironment;
  let handlers: ReturnType<typeof makeMockFactory>['registeredHandlers'];

  /** Calls a registered handler with a payload its real schema accepts. */
  async function call(channel: string, schemaKey: string, payload: unknown) {
    const schema = (schemas.bulkImport as Record<string, any>)[schemaKey];
    const params = schema.parse(payload);
    const result = await handlers.get(channel)!.handler(params);
    if (!result || result.success === false) {
      throw new Error(`${channel} failed: ${JSON.stringify(result)}`);
    }
    return result;
  }

  async function upload(content: string, fileName: string) {
    const result = await call('bulk-import:upload-csv', 'uploadCsv', {
      file_content: content,
      file_name: fileName,
      max_preview_rows: 5,
    });
    return {
      sessionId: result.data.session_id as string,
      totalRows: result.data.parse_result.total_rows as number,
      previewRows: result.data.parse_result.preview_rows as Array<
        Record<string, string>
      >,
    };
  }

  /** Upload, validate and check duplicates — everything before commit. */
  async function preview(
    content: string,
    fileName: string,
    mappings: Mapping[],
    handling: DuplicateHandling
  ) {
    const session = await upload(content, fileName);
    const validation = await call('bulk-import:validate', 'validate', {
      session_id: session.sessionId,
      mappings,
      check_duplicates: true,
    });
    const duplicates = await call(
      'bulk-import:detect-duplicates',
      'detectDuplicates',
      { session_id: session.sessionId, mappings }
    );
    const validationCamel = camel(validation.data) as {
      errors: Parameters<typeof buildImportPreview>[1];
      validCount: number;
      errorCount: number;
    };
    const rows = buildImportPreview(
      camel(duplicates.data) as CsvDuplicatePreview,
      validationCamel.errors,
      handling
    );
    return { session, validation: validationCamel, rows };
  }

  /**
   * Runs the import and checks the preview's forecast held: as many rows
   * created, updated, skipped and failed as the preview said.
   */
  async function execute(
    sessionId: string,
    mappings: Mapping[],
    handling: DuplicateHandling,
    forecast: PreviewRow[]
  ) {
    const result = await call('bulk-import:execute', 'execute', {
      session_id: sessionId,
      mappings,
      import_options: { duplicate_handling: handling, create_companies: true },
    });
    const report = result.data;
    const created = report.created?.length ?? 0;
    const updated =
      (report.updated?.length ?? 0) + (report.merged?.length ?? 0);
    const failed = report.errors?.length ?? 0;
    const { matched: _matched, ...expected } = countPreview(forecast);
    expect({
      create: created,
      update: updated,
      skip: report.total_processed - created - updated - failed,
      error: failed,
    }).toEqual(expected);
    return report;
  }

  const contacts = () =>
    getAllEntitiesByType(env.db, 'Contact').map((c) => ({
      id: c.id,
      ...JSON.parse(c.properties),
    }));

  const byRow = (rows: PreviewRow[]) =>
    Object.fromEntries(rows.map((r) => [r.rowNumber, r.action]));

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    env.bulkImportService.setContactRelationService(env.contactRelationService);
    const stub = {} as any;
    const kit = makeMockFactory();
    handlers = kit.registeredHandlers;
    registerBulkImportHandlers(kit.factory, {
      bulkImportService: env.bulkImportService,
      csvParserService: new CSVParserService(stub, stub),
      columnMappingService: null,
      validationService: new ValidationService(stub, stub),
      entityService: env.entityService,
    } as any);
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  it('quoted fields: commas, doubled quotes and a line break stay inside their cell', async () => {
    const mappings = [
      ...STANDARD_MAPPINGS,
      { csv_column_name: 'Company', mapped_to_field: 'company' },
    ];
    const { session, rows, validation } = await preview(
      asRendererReadsIt('quoted.csv'),
      'quoted.csv',
      mappings,
      'skip'
    );

    expect(session.totalRows).toBe(3);
    expect(session.previewRows[0].Company).toBe('Analytical Engines, Ltd');
    expect(session.previewRows[1]['First Name']).toBe('Grace "Amazing"');
    expect(session.previewRows[2].Company).toBe('Bletchley\r\nPark');
    expect(validation.errorCount).toBe(0);
    expect(byRow(rows)).toEqual({ 1: 'create', 2: 'create', 3: 'create' });

    const report = await execute(session.sessionId, mappings, 'skip', rows);
    expect(report.created).toHaveLength(3);
    expect(report.cancelled).toBe(false);
    expect(
      contacts()
        .map((c) => c.email)
        .sort()
    ).toEqual(['ada@example.com', 'alan@example.com', 'grace@example.com']);
  });

  it('UTF-8 BOM: the first header still maps, whether or not the reader dropped the BOM', async () => {
    const raw = fs.readFileSync(path.join(FIXTURES, 'bom.csv'));
    expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);

    // As the renderer sends it (BOM dropped by File.text()) …
    const decoded = await preview(
      asRendererReadsIt('bom.csv'),
      'bom.csv',
      STANDARD_MAPPINGS,
      'skip'
    );
    // … and with the BOM still in the string (Buffer#toString keeps it).
    const withBom = raw.toString('utf8');
    expect(withBom.charCodeAt(0)).toBe(0xfeff);
    const kept = await preview(withBom, 'bom.csv', STANDARD_MAPPINGS, 'skip');

    for (const run of [decoded, kept]) {
      expect(Object.keys(run.session.previewRows[0])[0]).toBe('First Name');
      expect(run.validation.errorCount).toBe(0);
      expect(run.rows.map((r) => r.name)).toEqual([
        'Marie Curie',
        'Pierre Curie',
      ]);
    }
  });

  it('semicolon delimiter with accented headers and a quoted ";" in a cell', async () => {
    const mappings: Mapping[] = [
      { csv_column_name: 'Prénom', mapped_to_field: 'first_name' },
      { csv_column_name: 'Nom', mapped_to_field: 'last_name' },
      { csv_column_name: 'Email', mapped_to_field: 'email' },
      { csv_column_name: 'Entreprise', mapped_to_field: 'company' },
    ];
    const { session, rows } = await preview(
      asRendererReadsIt('semicolon.csv'),
      'semicolon.csv',
      mappings,
      'skip'
    );

    expect(session.totalRows).toBe(2);
    expect(session.previewRows[1].Entreprise).toBe('Ünïcode; AG');
    expect(rows.map((r) => r.name)).toEqual(['José García', 'Zoë Dupont']);

    await execute(session.sessionId, mappings, 'skip', rows);
    expect(
      contacts()
        .map((c) => c.first_name)
        .sort()
    ).toEqual(['José', 'Zoë']);
  });

  describe('duplicates: an existing contact and a row repeated in the file', () => {
    let existingId: string;

    beforeEach(async () => {
      const created = await env.entityService.createEntity('Contact', {
        first_name: 'Katherine',
        last_name: 'Johnson',
        email: 'k.johnson@nasa.example',
        job_title: 'Mathematician',
      });
      existingId = created.data!.id;
    });

    it('skip: the preview names the match and execute writes nothing onto it', async () => {
      const { session, rows } = await preview(
        asRendererReadsIt('duplicates.csv'),
        'duplicates.csv',
        STANDARD_MAPPINGS,
        'skip'
      );

      expect(rows[0]).toMatchObject({
        rowNumber: 1,
        action: 'skip',
        match: { id: existingId },
      });
      // Rows 2 and 3 repeat one email: validation flags both, and row 3 is
      // forecast as the contact row 2 creates.
      expect(rows[1]).toMatchObject({
        repeatedInFile: true,
        action: 'create',
        sameAsRow: null,
      });
      expect(rows[2]).toMatchObject({
        repeatedInFile: true,
        action: 'skip',
        sameAsRow: 2,
      });
      expect(countPreview(rows)).toEqual({
        create: 2,
        update: 0,
        skip: 2,
        error: 0,
        matched: 2,
      });

      const report = await execute(
        session.sessionId,
        STANDARD_MAPPINGS,
        'skip',
        rows
      );

      // What the preview said for row 1 is what happened.
      expect(report.skipped).toBeUndefined(); // kept off the CSV wire
      const katherine = contacts().filter(
        (c) => c.email === 'k.johnson@nasa.example'
      );
      expect(katherine).toHaveLength(1);
      expect(katherine[0].job_title).toBe('Mathematician');
      // No silent duplicate of the repeated row either: execute's own check
      // finds the copy it created a moment earlier.
      expect(
        contacts().filter((c) => c.email === 'dorothy@nasa.example')
      ).toHaveLength(1);
      expect(
        contacts()
          .map((c) => c.email)
          .sort()
      ).toEqual([
        'dorothy@nasa.example',
        'k.johnson@nasa.example',
        'mary@nasa.example',
      ]);
    });

    it('update: the preview says "updates" and execute writes the row onto the match', async () => {
      const { session, rows } = await preview(
        asRendererReadsIt('duplicates.csv'),
        'duplicates.csv',
        STANDARD_MAPPINGS,
        'update'
      );
      expect(rows[0]).toMatchObject({
        action: 'update',
        match: { id: existingId },
      });

      const report = await execute(
        session.sessionId,
        STANDARD_MAPPINGS,
        'update',
        rows
      );
      expect(report.merged.map((e: { id: string }) => e.id)).toContain(
        existingId
      );
      expect(
        contacts().filter((c) => c.email === 'k.johnson@nasa.example')
      ).toHaveLength(1);
    });

    it('create anyway: the preview warns of the match and execute adds a second contact', async () => {
      const { session, rows } = await preview(
        asRendererReadsIt('duplicates.csv'),
        'duplicates.csv',
        STANDARD_MAPPINGS,
        'create_anyway'
      );
      expect(rows[0]).toMatchObject({
        action: 'create',
        match: { id: existingId },
      });

      await execute(
        session.sessionId,
        STANDARD_MAPPINGS,
        'create_anyway',
        rows
      );
      expect(
        contacts().filter((c) => c.email === 'k.johnson@nasa.example')
      ).toHaveLength(2);
    });

    it.each(['skip', 'update', 'create_anyway'] as const)(
      '%s: a row with an invalid email is an error and never writes, even when its name matches a contact',
      async (handling) => {
        const { session, rows } = await preview(
          asRendererReadsIt('invalid-email-match.csv'),
          'invalid-email-match.csv',
          STANDARD_MAPPINGS,
          handling
        );
        expect(rows[0]).toMatchObject({ rowNumber: 1, action: 'error' });

        const report = await execute(
          session.sessionId,
          STANDARD_MAPPINGS,
          handling,
          rows
        );
        expect(report.errors.map((e: { index: number }) => e.index)).toEqual([
          0,
        ]);
        // The live contact keeps its valid email and is not duplicated.
        const katherine = contacts().filter(
          (c) => c.first_name === 'Katherine'
        );
        expect(katherine).toHaveLength(1);
        expect(katherine[0]).toMatchObject({
          id: existingId,
          email: 'k.johnson@nasa.example',
        });
      }
    );

    it('stopping before commit writes no contact: preview is read-only', async () => {
      const before = contacts().length;
      await preview(
        asRendererReadsIt('duplicates.csv'),
        'duplicates.csv',
        STANDARD_MAPPINGS,
        'skip'
      );
      expect(contacts()).toHaveLength(before);
    });
  });

  it('empty required fields and an invalid email are row errors; an invalid phone is saved as written', async () => {
    const mappings = [
      ...STANDARD_MAPPINGS,
      { csv_column_name: 'Company', mapped_to_field: 'company' },
      { csv_column_name: 'Phone', mapped_to_field: 'phone' },
    ];
    const { session, rows, validation } = await preview(
      asRendererReadsIt('empty-required.csv'),
      'empty-required.csv',
      mappings,
      'skip'
    );

    expect(validation.errorCount).toBe(3);
    // Validation rejects the phone of row 4 too, but commit saves it as
    // written (DW-1296), so the preview forecasts a create with a warning.
    expect(byRow(rows)).toEqual({
      1: 'error',
      2: 'error',
      3: 'create',
      4: 'create',
    });
    expect(rows[3].warnings.map((w) => w.fieldName)).toContain('phone');
    expect(rows[0].errors.map((e) => e.errorType)).toContain(
      'missing_required'
    );
    expect(rows[1].errors.map((e) => e.errorType)).toContain('invalid_format');

    const report = await execute(session.sessionId, mappings, 'skip', rows);
    // Both rows the preview marked as errors fail at execute, with their
    // row numbers; the others are saved, the bad phone as written.
    expect(
      report.errors.map((e: { index: number; error: string }) => [
        e.index + 1,
        e.error,
      ])
    ).toEqual([
      [1, 'Contact must have at least first_name, last_name, or email'],
      // Same rule and wording as the validate step (one shared predicate).
      [2, 'Email must contain an @ symbol: not-an-email'],
    ]);
    expect(
      contacts()
        .map((c) => [c.email, c.phone ?? null])
        .sort()
    ).toEqual([
      ['badphone@example.com', 'call me maybe'],
      ['good@example.com', null],
    ]);
  });

  // DW-1297, closed by DW-1294: preview and execute run one matcher, so the
  // forecast holds for in-file repeats too. A name-only repeat is the
  // review band of the canonical matcher (no identity key), so both rows
  // are new contacts, as the review queue would treat them.
  // DW-1305: in update mode commit writes row 1 onto Ann (adding her
  // phone) and re-indexes her as row 1 leaves her, so row 2 (name + that
  // phone) is Ann too. The preview's update forecast does the same; under
  // skip the run writes nothing and row 2 stays a new contact.
  it('update mode: a row matching only what an earlier row added is forecast and imported alike', async () => {
    const existing = await env.entityService.createEntity('Contact', {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
    });
    const mappings = [
      ...STANDARD_MAPPINGS,
      { csv_column_name: 'Phone', mapped_to_field: 'phone' },
    ];
    const { session, rows } = await preview(
      asRendererReadsIt('update-adds-phone.csv'),
      'update-adds-phone.csv',
      mappings,
      'update'
    );
    expect(rows.map((r) => [r.action, r.match?.id ?? null])).toEqual([
      ['update', existing.data!.id],
      ['update', existing.data!.id],
    ]);
    // `execute` asserts the report's counts equal the forecast.
    await execute(session.sessionId, mappings, 'update', rows);
    expect(contacts().filter((c) => c.first_name === 'Ann')).toHaveLength(1);
  });

  it('skip mode on the same file: row 2 stays a new contact on both paths', async () => {
    const existing = await env.entityService.createEntity('Contact', {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
    });
    const mappings = [
      ...STANDARD_MAPPINGS,
      { csv_column_name: 'Phone', mapped_to_field: 'phone' },
    ];
    const { session, rows } = await preview(
      asRendererReadsIt('update-adds-phone.csv'),
      'update-adds-phone.csv',
      mappings,
      'skip'
    );
    expect(rows.map((r) => [r.action, r.match?.id ?? null])).toEqual([
      ['skip', existing.data!.id],
      ['create', null],
    ]);
    await execute(session.sessionId, mappings, 'skip', rows);
  });

  it('update mode: same email with a changed phone updates the contact (DW-1305)', async () => {
    const existing = await env.entityService.createEntity('Contact', {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
      phone: '+41 79 000 00 01',
    });
    const mappings = [
      ...STANDARD_MAPPINGS,
      { csv_column_name: 'Phone', mapped_to_field: 'phone' },
    ];
    const content = [
      'First Name,Last Name,Email,Phone',
      'Ann,Lee,ann@example.com,+41 79 000 00 09',
    ].join('\n');
    const forUpdate = await preview(
      content,
      'new-phone.csv',
      mappings,
      'update'
    );
    expect(forUpdate.rows.map((r) => [r.action, r.match?.id ?? null])).toEqual([
      ['update', existing.data!.id],
    ]);
    await execute(
      forUpdate.session.sessionId,
      mappings,
      'update',
      forUpdate.rows
    );
    const ann = contacts().filter((c) => c.first_name === 'Ann');
    expect(ann).toHaveLength(1);
    expect(ann[0]!.phone).toBe('+41 79 000 00 09');
  });

  // A phone-only repeat inside the file: the record commit indexes for a
  // created row is built like the preview's, so the two key it alike.
  it('a repeat that shares only name and phone with an earlier row: preview and execute agree', async () => {
    const content = [
      'First Name,Last Name,Email,Phone',
      'Bo,Ek,,+41 79 000 00 02',
      'Bo,Ek,,+41 (79) 000-00-02',
    ].join('\n');
    const mappings = [
      ...STANDARD_MAPPINGS,
      { csv_column_name: 'Phone', mapped_to_field: 'phone' },
    ];
    const { session, rows } = await preview(
      content,
      'phone-repeat.csv',
      mappings,
      'skip'
    );
    expect(rows.map((r) => [r.action, r.sameAsRow])).toEqual([
      ['create', null],
      ['skip', 1],
    ]);
    await execute(session.sessionId, mappings, 'skip', rows);
    expect(contacts().filter((c) => c.first_name === 'Bo')).toHaveLength(1);
  });

  it('a name-only repeat inside the file: preview and execute agree (two creates, review band)', async () => {
    const { session, rows } = await preview(
      asRendererReadsIt('name-only-repeat.csv'),
      'name-only-repeat.csv',
      STANDARD_MAPPINGS,
      'skip'
    );
    expect(rows.map((r) => [r.rowNumber, r.action, r.sameAsRow])).toEqual([
      [1, 'create', null],
      [2, 'create', null],
    ]);

    const result = await call('bulk-import:execute', 'execute', {
      session_id: session.sessionId,
      mappings: STANDARD_MAPPINGS,
      import_options: { duplicate_handling: 'skip', create_companies: true },
    });
    expect(result.data.total_processed).toBe(2);
    expect(result.data.created).toHaveLength(2);
    expect(result.data.errors).toEqual([]);
    expect(contacts().filter((c) => c.first_name === 'Ada')).toHaveLength(2);
  });

  // DW-1132 re-review: the row problems the preview shows come from the
  // validate step's real output (which lists an invalid email twice, once
  // as `email:missing_required`), not from a hand-built payload.
  it.each([
    {
      lng: 'en' as const,
      email: 'Error: the email address is not valid',
      phone: 'Saved as written: the phone number is not valid',
      identity: 'Error: a first name, last name or email is needed',
    },
    {
      lng: 'fr' as const,
      email: 'Erreur : l’adresse e-mail n’est pas valide',
      phone: 'Enregistré tel quel : le numéro de téléphone n’est pas valide',
      identity: 'Erreur : un prénom, un nom ou un e-mail est nécessaire',
    },
  ])(
    '$lng: each row problem from the real validate step reads as itself, once',
    async ({ lng, email, phone, identity }) => {
      const mappings = [
        ...STANDARD_MAPPINGS,
        { csv_column_name: 'Company', mapped_to_field: 'company' },
        { csv_column_name: 'Phone', mapped_to_field: 'phone' },
      ];
      const { rows } = await preview(
        asRendererReadsIt('empty-required.csv'),
        'empty-required.csv',
        mappings,
        'skip'
      );
      i18nHolder.lng = lng;
      try {
        const html = renderToStaticMarkup(
          React.createElement(ImportRowPreview, { rows })
        );
        const text = (testId: string) => {
          const match = new RegExp(
            `data-testid="${testId}"[^>]*>([^<]*)<`
          ).exec(html);
          return match?.[1].replace(/&#x27;/g, "'");
        };
        expect(text('import-preview-outcome-1')).toBe(identity);
        expect(text('import-preview-outcome-2')).toBe(email);
        expect(text('import-preview-warning-4')).toBe(phone);
      } finally {
        i18nHolder.lng = 'en';
      }
    }
  );

  it('Stop during a real import keeps the batches saved before it and stops the rest', async () => {
    const lines = ['First Name,Last Name,Email'];
    for (let i = 1; i <= 2000; i++) {
      lines.push(`Stop${i},Family${i},stop${i}@bulk.example`);
    }
    const session = await upload(lines.join('\n'), 'stop.csv');

    // Ask for the stop once the first batch is saved, as the Stop button
    // would while the import runs.
    let stopAsked = false;
    env.bulkImportService.onProgress(() => {
      if (stopAsked) return;
      stopAsked = true;
      void handlers
        .get('bulk-import:cancel-import')!
        .handler({ session_id: session.sessionId });
    });

    const result = await call('bulk-import:execute', 'execute', {
      session_id: session.sessionId,
      mappings: STANDARD_MAPPINGS,
      import_options: {
        duplicate_handling: 'skip',
        create_companies: false,
        batch_size: 100,
      },
    });

    expect(stopAsked).toBe(true);
    expect(result.data.cancelled).toBe(true);
    expect(result.data.total_processed).toBeGreaterThan(0);
    expect(result.data.total_processed).toBeLessThan(2000);
    expect(result.data.total_processed % 100).toBe(0);
    // Exactly the contacts the report says were created are in the database.
    expect(contacts()).toHaveLength(result.data.created.length);
    expect(result.data.created).toHaveLength(result.data.total_processed);
  }, 120_000);

  it('large file: 2,000 rows preview with every row numbered and checked', async () => {
    const lines = ['First Name,Last Name,Email'];
    for (let i = 1; i <= 2000; i++) {
      lines.push(`Person${i},Family${i},person${i}@bulk.example`);
    }
    await env.entityService.createEntity('Contact', {
      first_name: 'Person1500',
      last_name: 'Family1500',
      email: 'person1500@bulk.example',
    });

    const started = Date.now();
    const { rows, validation } = await preview(
      lines.join('\n'),
      'large.csv',
      STANDARD_MAPPINGS,
      'skip'
    );
    const elapsed = Date.now() - started;

    expect(validation.validCount).toBe(2000);
    expect(rows).toHaveLength(2000);
    expect(rows.map((r) => r.rowNumber)).toEqual(
      Array.from({ length: 2000 }, (_, i) => i + 1)
    );
    expect(rows[1499]).toMatchObject({
      action: 'skip',
      name: 'Person1500 Family1500',
    });
    expect(countPreview(rows)).toMatchObject({ create: 1999, skip: 1 });
    // Budget for the whole read-only preview on real SQLite.
    expect(elapsed).toBeLessThan(60_000);
  }, 120_000);
});
