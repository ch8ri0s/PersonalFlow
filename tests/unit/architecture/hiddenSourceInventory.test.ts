// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.6 (FR-L9, AD-31): keeps the hidden-source entry-point inventory
 * honest.
 *
 * - every backticked repo path it cites exists, so a moved or deleted file
 *   fails here instead of leaving a stale row;
 * - every table row is well formed and has a status, and every upgrade cell
 *   points to Epic 94
 *   (the upgraded half is checked by Story 94.6, not by this story);
 * - it names the three reused screens;
 * - the strings of those reused screens (en, fr) name no hidden source, with
 *   the one matcher from `tests/helpers/hiddenSourceText.ts`.
 *
 * Uses the real `node:fs` through CJS `require`: the shared setup mocks `fs`.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hiddenSourcesNamedIn } from '../../helpers/hiddenSourceText';

const require_ = createRequire(import.meta.url);
const realFs = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const INVENTORY_PATH =
  'docs/05-implementation/89-6-hidden-source-inventory/inventory.md';

function readRepoFile(path: string): string {
  return realFs.readFileSync(join(REPO_ROOT, path), 'utf8');
}

const inventory = readRepoFile(INVENTORY_PATH);

/** Table body rows (not the header or the `---` separator). */
function tableRows(markdown: string): string[][] {
  return markdown
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .slice(1, -1)
        .split(' | ')
        .map((cell) => cell.trim())
    )
    .filter(
      (cells) =>
        !cells.every((cell) => /^-+$/.test(cell)) &&
        !['Entry point', 'Screen'].includes(cells[0])
    );
}

/** Rows of the two entry-point tables (7 columns: … · Status · … · Upgrade). */
const rows = tableRows(inventory);
const entryRows = rows.filter((cells) => cells.length === 7);

const STATUSES = ['closed', 'dead', 'kept', 'open'];
const REUSED_SCREENS = [
  'OnboardingComplete',
  'AppleContactsWelcomeModal',
  'ManualOnboarding',
];

describe('the hidden-source inventory', () => {
  it('cites only repo paths that exist', () => {
    const cited = [
      ...new Set(
        [
          ...inventory.matchAll(
            /`((?:src|tests|docs|_bmad-output)\/[^`\s]+)`/g
          ),
        ].map((match) => match[1])
      ),
    ];
    expect(cited.length).toBeGreaterThan(20);
    const missing = cited.filter(
      (path) => !realFs.existsSync(join(REPO_ROOT, path))
    );
    expect(missing).toEqual([]);
  });

  it('gives every entry point a status', () => {
    expect(entryRows.length).toBeGreaterThan(20);
    const unclassified = entryRows
      .filter(([, , status]) => !STATUSES.some((s) => status.startsWith(s)))
      .map(([entry]) => entry);
    expect(unclassified).toEqual([]);
  });

  it('has only well-formed rows (7 cells per entry point, 4 per screen)', () => {
    const malformed = rows
      .filter((cells) => cells.length !== 7 && cells.length !== 4)
      .map((cells) => cells[0]);
    expect(malformed).toEqual([]);
  });

  // Story 94.6 flips each cell from "pending" to "checked — Story 94.6".
  it('leaves the upgraded half of every row to Epic 94', () => {
    const elsewhere = entryRows
      .filter(
        ([, , , , , , upgrade]) =>
          !/Epic 94 \(Story 94\.6\)|checked — Story 94\.6/.test(upgrade)
      )
      .map(([entry]) => entry);
    expect(elsewhere).toEqual([]);
  });

  it('names the three reused screens with a status and how each is walked', () => {
    const screens = tableRows(inventory).filter((cells) => cells.length === 4);
    for (const screen of REUSED_SCREENS) {
      const row = screens.find(([name]) => name === `\`${screen}\``);
      expect(row, screen).toBeDefined();
      expect(
        STATUSES.some((s) => row![2].startsWith(s)),
        screen
      ).toBe(true);
      expect(row![3].length, screen).toBeGreaterThan(0);
    }
  });
});

describe('the reused screens name no hidden source', () => {
  /** The locale subtrees those screens read (their `t()` keys). */
  const SUBTREES = [
    'onboarding.summary',
    // Story 93.6 replaced ManualOnboarding with the step-1 form.
    'onboarding.contacts.createContact',
    'settings.integrations.macContacts',
  ];

  function strings(
    node: unknown,
    path: string
  ): { where: string; text: string }[] {
    if (typeof node === 'string') return [{ where: path, text: node }];
    if (node && typeof node === 'object') {
      return Object.entries(node).flatMap(([key, value]) =>
        strings(value, `${path}.${key}`)
      );
    }
    return [];
  }

  it.each(['en', 'fr'])('%s', (locale) => {
    const messages = JSON.parse(
      readRepoFile(`src/renderer/src/i18n/locales/${locale}.json`)
    );
    const texts = SUBTREES.flatMap((subtree) => {
      const node = subtree
        .split('.')
        .reduce<unknown>(
          (value, key) => (value as Record<string, unknown>)?.[key],
          messages
        );
      expect(node, `${locale}: ${subtree}`).toBeDefined();
      return strings(node, subtree);
    });
    expect(texts.length).toBeGreaterThan(20);
    const offenders = texts.filter(
      ({ text }) => hiddenSourcesNamedIn(text).length > 0
    );
    expect(offenders).toEqual([]);
  });
});
