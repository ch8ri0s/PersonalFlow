// SPDX-License-Identifier: EUPL-1.2
/**
 * The UX-DR69 exception for the Windows export hints (Story 90.2, FR-L5).
 *
 * No screen names a hidden source (AD-31, UX-DR69), with one exception: the
 * export hints may name Outlook, Outlook.com, Google and iCloud as apps to
 * export a file from, never as sources to connect. This test pins that
 * exception, with the one matcher from `tests/helpers/hiddenSourceText.ts`
 * (no exemption is added to the matcher itself, so every other surface keeps
 * the full check):
 *
 * - the only hidden source any `import.exportHints.*` string (en, fr) may
 *   name is `outlook`, and only in the Outlook and Outlook.com blocks;
 * - no other `import.*` string names a hidden source;
 * - no export-hint string offers to connect or sync anything.
 *
 * On screen the strings render inside `[data-testid="import-export-hints"]`
 * (`ExportHints`): a hidden-source walk that ever visits `/import-contacts`
 * must exclude that root (DW-1040; the Story 89.6 walk does not visit it).
 */
import { describe, it, expect } from 'vitest';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';
import { hiddenSourcesNamedIn } from '../../../helpers/hiddenSourceText';
import { EXPORT_HINT_SOURCES } from '../../../../src/renderer/src/components/BulkImport/ExportHints';

/** Sources whose blocks may name Outlook (the UX-DR69 exception). */
const OUTLOOK_BLOCKS = new Set(['outlook', 'outlookCom']);

/** Every string leaf of `node` as `[dotted key, text]`. */
function leaves(node: unknown, prefix: string): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([key, value]) =>
      leaves(value, `${prefix}.${key}`)
    );
  }
  return [];
}

const LOCALES = [
  ['en', en],
  ['fr', fr],
] as const;

describe.each(LOCALES)('import.* strings (%s)', (_locale, catalog) => {
  const all = leaves(catalog.import, 'import');
  const hints = all.filter(([key]) => key.startsWith('import.exportHints.'));

  it('has every step the component renders', () => {
    for (const source of EXPORT_HINT_SOURCES) {
      for (const key of ['name', ...source.steps]) {
        const text = (
          catalog.import.exportHints.sources[source.id] as Record<
            string,
            string
          >
        )[key];
        expect(text, `${source.id}.${key}`).toEqual(expect.any(String));
        expect(text.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('names Outlook only in the Outlook and Outlook.com blocks', () => {
    const offenders = hints
      .map(([key, text]) => {
        const source = key.split('.')[3];
        const allowed =
          key.startsWith('import.exportHints.sources.') &&
          OUTLOOK_BLOCKS.has(source)
            ? ['outlook']
            : [];
        const named = hiddenSourcesNamedIn(text).filter(
          (hidden) => !allowed.includes(hidden)
        );
        return { key, named };
      })
      .filter(({ named }) => named.length > 0);
    expect(offenders).toEqual([]);
  });

  it('names no hidden source outside the export hints', () => {
    const offenders = all
      .filter(([key]) => !key.startsWith('import.exportHints.'))
      .filter(([, text]) => hiddenSourcesNamedIn(text).length > 0);
    expect(offenders).toEqual([]);
  });

  it('never offers to connect or sync a source', () => {
    const offenders = hints.filter(([, text]) => /connect|sync/i.test(text));
    expect(offenders).toEqual([]);
  });
});

describe('the export hints in en and fr', () => {
  it('have the same keys', () => {
    const keys = (catalog: typeof en) =>
      leaves(catalog.import, 'import').map(([key]) => key);
    expect(keys(fr as typeof en)).toEqual(keys(en));
  });
});

describe('the matcher still sees the exception', () => {
  it('flags Outlook in the hints, so the exception is deliberate', () => {
    expect(
      hiddenSourcesNamedIn(en.import.exportHints.sources.outlookCom.name)
    ).toEqual(['outlook']);
  });
});
