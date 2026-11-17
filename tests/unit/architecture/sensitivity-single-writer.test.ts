// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 (AD-22) — the Sensitive flag is set by the user only.
 *
 * "No Agent Surface path may write it": nothing under `src/mcp/**` or
 * `src/electron/main/agentLedger/**` may reference the flag's write path, and
 * the writers of the `entity_sensitivity` satellite are pinned:
 *  - SQL that writes the table lives only in `EntitySensitivityRepository`;
 *  - the repository's `mark` / `unmark` are called only by
 *    `EntitySensitivityService` (user toggle) and `carrySensitivity`
 *    (merge carry-over + undo restore);
 *  - `setSensitive` is reached only from the `kg:sensitivity:set` handler;
 *  - in the renderer, only `useEntitySensitivity` calls `sensitivityClient.set`.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import * as ts from 'typescript';
import { walkFiles, readFileUtf8 } from './_helpers/walkFiles';

const REPO_ROOT = join(__dirname, '../../..');
const SRC_ROOT = join(REPO_ROOT, 'src');

function relPath(file: string): string {
  return relative(REPO_ROOT, file).split('\\').join('/');
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Names of methods called as `<expr>.<name>(...)` in a source file. */
function calledMethods(file: string, source: string): Set<string> {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression)
    ) {
      names.add(node.expression.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return names;
}

const WHOLE_TREE_SCAN = { timeout: 30_000 };

describe(
  'Sensitive flag single-writer property (Story 72.1)',
  WHOLE_TREE_SCAN,
  () => {
    const srcFiles = walkFiles(SRC_ROOT, (name) => /\.tsx?$/.test(name));
    const agentSurfaceFiles = srcFiles.filter((file) => {
      const rel = relPath(file);
      return (
        rel.startsWith('src/mcp/') ||
        rel.startsWith('src/electron/main/agentLedger/') ||
        // In-bound plugins, including the Agent Sensor (AD-23).
        rel.startsWith('src/plugins/')
      );
    });

    it('finds the Agent Surface sources to sweep', () => {
      expect(agentSurfaceFiles.length).toBeGreaterThan(20);
    });

    it('no Agent Surface tool or ledger file references the flag write path', () => {
      const forbidden =
        /\b(entity_sensitivity|EntitySensitivity\w*|entitySensitivity\w*|carrySensitivity|restoreSensitivityFromSnapshots|setSensitive|kg:sensitivity|sensitivityClient|registerSensitivityHandlers)\b/;
      const offenders = agentSurfaceFiles
        .filter((file) => forbidden.test(stripComments(readFileUtf8(file))))
        .map(relPath);

      expect(offenders).toEqual([]);
    });

    it('only the repository holds SQL that writes entity_sensitivity', () => {
      const writes =
        /\b(INSERT\s+(OR\s+\w+\s+)?INTO|DELETE\s+FROM|UPDATE|REPLACE\s+INTO)\s+entity_sensitivity\b/i;
      const writers = srcFiles
        .filter((file) => !relPath(file).startsWith('src/database/migrations/'))
        .filter((file) => writes.test(stripComments(readFileUtf8(file))))
        .map(relPath);

      expect(writers).toEqual([
        'src/repositories/EntitySensitivityRepository.ts',
      ]);
    });

    it('repository mark/unmark callers are the service and the merge carry-over', () => {
      const callers = srcFiles
        .filter((file) => {
          const text = stripComments(readFileUtf8(file));
          if (!/EntitySensitivityRepository/.test(text)) return false;
          const methods = calledMethods(file, text);
          return methods.has('mark') || methods.has('unmark');
        })
        .map(relPath)
        .sort();

      expect(callers).toEqual([
        'src/services/kg/privacy/EntitySensitivityService.ts',
        'src/services/kg/workflows/merge/carrySensitivity.ts',
      ]);
    });

    it('the merge carry-over and undo restore run only from the merge steps', () => {
      const callers = srcFiles
        .filter((file) => !relPath(file).endsWith('/carrySensitivity.ts'))
        .filter((file) =>
          /\b(carrySensitivity|restoreSensitivityFromSnapshots)\s*\(/.test(
            stripComments(readFileUtf8(file))
          )
        )
        .map(relPath)
        .sort();

      expect(callers).toEqual([
        'src/services/kg/workflows/merge/deleteMergedDuplicates.ts',
        'src/services/kg/workflows/merge/executeUndoMerge.ts',
      ]);
    });

    it('setSensitive is reached only from the kg:sensitivity:set handler', () => {
      const callers = srcFiles
        .filter((file) => !relPath(file).startsWith('src/renderer/'))
        .filter((file) =>
          calledMethods(file, stripComments(readFileUtf8(file))).has(
            'setSensitive'
          )
        )
        .map(relPath);

      expect(callers).toEqual([
        'src/electron/handlers/migrated/sensitivityHandlers.ts',
      ]);
    });

    it('names the kg:sensitivity:set channel only in its handler', () => {
      const files = srcFiles
        .filter((file) =>
          /['"`]kg:sensitivity:set['"`]/.test(stripComments(readFileUtf8(file)))
        )
        .map(relPath);

      expect(files).toEqual([
        'src/electron/handlers/migrated/sensitivityHandlers.ts',
      ]);
    });

    it('only useEntitySensitivity calls sensitivityClient.set in the renderer', () => {
      const callers = srcFiles
        .filter((file) => relPath(file).startsWith('src/renderer/'))
        .filter((file) =>
          /sensitivityClient\s*\.\s*set\s*\(/.test(
            stripComments(readFileUtf8(file))
          )
        )
        .map(relPath);

      expect(callers).toEqual([
        'src/renderer/src/hooks/domain/useEntitySensitivity.ts',
      ]);
    });
  }
);
