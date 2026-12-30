/**
 * DW-1132 — `buildImportPreview` / `countPreview`: the per-row outcome the
 * options step shows, from the duplicate check, the validation errors and
 * the chosen duplicate handling.
 */
import { describe, it, expect } from 'vitest';
import {
  buildImportPreview,
  countPreview,
  IN_FILE_DUPLICATE,
} from '../../../../src/renderer/src/components/BulkImport/importPreview';
import type { CsvDuplicatePreview } from '../../../../src/renderer/src/ipc/operations/miscOperations';

const match = { id: 'c-1', name: 'Existing', email: 'e@x.io' };
const duplicates: CsvDuplicatePreview = {
  sessionId: 's',
  totalRows: 4,
  rows: [
    { rowNumber: 1, name: 'A', email: 'a@x.io', match, sameAsRow: null },
    { rowNumber: 2, name: 'B', email: 'b@x.io', match: null, sameAsRow: null },
    { rowNumber: 3, name: 'C', email: 'bad', match, sameAsRow: null },
    // Same email as row 2, which creates the contact this row then matches.
    { rowNumber: 4, name: 'D', email: 'b@x.io', match: null, sameAsRow: 2 },
  ],
};
const errors = [
  {
    rowNumber: 3,
    fieldName: 'email',
    errorType: 'invalid_format',
    errorMessage: 'Invalid email format',
  },
  {
    rowNumber: 2,
    fieldName: 'email',
    errorType: IN_FILE_DUPLICATE,
    errorMessage: 'Duplicate email found in CSV (appears 2 times)',
  },
  {
    rowNumber: 4,
    fieldName: 'email',
    errorType: IN_FILE_DUPLICATE,
    errorMessage: 'Duplicate email found in CSV (appears 2 times)',
  },
];

const actions = (handling: 'skip' | 'update' | 'create_anyway') =>
  buildImportPreview(duplicates, errors, handling).map((r) => r.action);

describe('buildImportPreview (DW-1132)', () => {
  it('follows the duplicate handling for matched rows only', () => {
    expect(actions('skip')).toEqual(['skip', 'create', 'error', 'skip']);
    expect(actions('update')).toEqual(['update', 'create', 'error', 'update']);
    expect(actions('create_anyway')).toEqual([
      'create',
      'create',
      'error',
      'create',
    ]);
  });

  it('a row error wins over a match, and in-file repeats are a note, not an error', () => {
    const rows = buildImportPreview(duplicates, errors, 'skip');
    expect(rows[2]).toMatchObject({ action: 'error', match });
    expect(rows[2].errors.map((e) => e.errorMessage)).toEqual([
      'Invalid email format',
    ]);
    expect(rows.map((r) => r.repeatedInFile)).toEqual([
      false,
      true,
      false,
      true,
    ]);
    expect(rows[1].errors).toEqual([]);
  });

  it('counts every action and the matched rows whatever the handling', () => {
    expect(
      countPreview(buildImportPreview(duplicates, errors, 'update'))
    ).toEqual({
      create: 1,
      update: 2,
      skip: 0,
      error: 1,
      matched: 3,
    });
    expect(countPreview([])).toEqual({
      create: 0,
      update: 0,
      skip: 0,
      error: 0,
      matched: 0,
    });
  });

  it('a repeat of an earlier row only matches it when that row creates a contact', () => {
    const rows = buildImportPreview(
      {
        sessionId: 's',
        totalRows: 2,
        rows: [
          {
            rowNumber: 1,
            name: 'A',
            email: 'a@x.io',
            match: null,
            sameAsRow: null,
          },
          {
            rowNumber: 2,
            name: 'A',
            email: 'a@x.io',
            match: null,
            sameAsRow: 1,
          },
        ],
      },
      [
        {
          rowNumber: 1,
          fieldName: 'email',
          errorType: 'invalid_format',
          errorMessage: 'Invalid email format',
        },
      ],
      'skip'
    );
    // Row 1 is refused, so nothing exists for row 2 to match: it creates.
    expect(rows.map((r) => [r.action, r.sameAsRow])).toEqual([
      ['error', null],
      ['create', null],
    ]);
  });

  it('an existing match wins over a repeat of an earlier row', () => {
    const [, second] = buildImportPreview(
      {
        sessionId: 's',
        totalRows: 2,
        rows: [
          {
            rowNumber: 1,
            name: 'A',
            email: 'a@x.io',
            match: null,
            sameAsRow: null,
          },
          { rowNumber: 2, name: 'A', email: 'a@x.io', match, sameAsRow: 1 },
        ],
      },
      [],
      'skip'
    );
    expect(second).toMatchObject({ action: 'skip', match, sameAsRow: null });
  });

  it('an invalid phone is a warning: commit saves it as written (DW-1296)', () => {
    const [row] = buildImportPreview(
      {
        sessionId: 's',
        totalRows: 1,
        rows: [
          {
            rowNumber: 1,
            name: 'P',
            email: 'p@x.io',
            match: null,
            sameAsRow: null,
          },
        ],
      },
      [
        {
          rowNumber: 1,
          fieldName: 'phone',
          errorType: 'invalid_format',
          errorMessage: 'Invalid phone number format',
        },
      ],
      'skip'
    );
    expect(row.action).toBe('create');
    expect(row.errors).toEqual([]);
    expect(row.warnings.map((w) => w.errorMessage)).toEqual([
      'Invalid phone number format',
    ]);
  });

  describe('the update forecast (DW-1305)', () => {
    const alan = { id: 'c-alan', name: 'Alan Turing', email: 'a@x.io' };
    // Row 1: Alan's email with a new phone. Row 2: only that new phone.
    // The skip lookup matches neither; update mode matches both.
    const changedPhone: CsvDuplicatePreview = {
      sessionId: 's',
      totalRows: 2,
      rows: [
        {
          rowNumber: 1,
          name: 'Alan Turing',
          email: 'a@x.io',
          match: null,
          sameAsRow: null,
          update: { match: alan, sameAsRow: null },
        },
        {
          rowNumber: 2,
          name: 'Alan Turing',
          email: null,
          match: null,
          sameAsRow: 1,
          update: { match: alan, sameAsRow: null },
        },
      ],
    };

    it('update handling uses it: both rows update Alan', () => {
      const rows = buildImportPreview(changedPhone, [], 'update');
      expect(
        rows.map((r) => [r.action, r.match?.id ?? null, r.sameAsRow])
      ).toEqual([
        ['update', 'c-alan', null],
        ['update', 'c-alan', null],
      ]);
    });

    it('skip and create-anyway keep the skip lookup', () => {
      expect(
        buildImportPreview(changedPhone, [], 'skip').map((r) => [
          r.action,
          r.match,
          r.sameAsRow,
        ])
      ).toEqual([
        ['create', null, null],
        ['skip', null, 1],
      ]);
      expect(
        buildImportPreview(changedPhone, [], 'create_anyway').map(
          (r) => r.action
        )
      ).toEqual(['create', 'create']);
    });

    it('a row without one uses the skip lookup under update too', () => {
      expect(actions('update')).toEqual([
        'update',
        'create',
        'error',
        'update',
      ]);
    });
  });
});
