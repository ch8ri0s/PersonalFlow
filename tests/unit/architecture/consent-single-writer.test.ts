// SPDX-License-Identifier: EUPL-1.2
/**
 * NFR4 — activation-consent single-writer property (Story 62.2 AC14, Story 62.5 AC9).
 *
 * Epic 62 turns "the user clicked Allow" into an auditable claim. Activation
 * consents (`integration_type`-keyed) may only be granted via ConsentService
 * → privacyHandlers / backfill → useConsent → the disclosure gate and the
 * settings IntegrationConsentRow. Feature (`consent_type`) writers are out of
 * scope.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import * as ts from 'typescript';
import { walkFiles, readFileUtf8, fileExists } from './_helpers/walkFiles';

const REPO_ROOT = join(__dirname, '../../..');
const RENDERER_ROOT = join(REPO_ROOT, 'src/renderer');
const SRC_ROOT = join(REPO_ROOT, 'src');

/** Repo-relative, POSIX separators, so a failure names the offending file. */
function relPath(file: string): string {
  return relative(REPO_ROOT, file).split('\\').join('/');
}

/** Strip // and /* *\/ comments so prose cannot trip activation sweeps. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * True when an object literal has both `integration_type` and `granted: true`
 * property assignments (activation grant shape).
 */
function objectLiteralIsActivationGrant(
  node: ts.ObjectLiteralExpression
): boolean {
  let hasIntegrationType = false;
  let hasGrantedTrue = false;
  for (const prop of node.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const name = prop.name.getText();
    if (name === 'integration_type' || name === 'integrationType') {
      hasIntegrationType = true;
    }
    if (name === 'granted' && prop.initializer.getText() === 'true') {
      hasGrantedTrue = true;
    }
  }
  return hasIntegrationType && hasGrantedTrue;
}

describe('consent grant single-writer property (NFR4)', () => {
  const rendererFiles = walkFiles(RENDERER_ROOT, (name) =>
    /\.tsx?$/.test(name)
  );
  const srcFiles = walkFiles(SRC_ROOT, (name) => /\.tsx?$/.test(name));

  it('finds renderer sources to sweep', () => {
    expect(rendererFiles.length).toBeGreaterThan(100);
  });

  it('only useConsent reaches privacyClient.grantConsent', () => {
    const callers = rendererFiles
      .filter((file) =>
        /privacyClient\s*\.\s*grantConsent/.test(readFileUtf8(file))
      )
      .map(relPath)
      .sort();

    expect(callers).toEqual(['src/renderer/src/hooks/useConsent.ts']);
  });

  it('main-process ConsentService.grantConsent callers are exactly backfill + privacyHandlers', () => {
    const callers = srcFiles
      .filter((file) => {
        if (file.includes(`${join('src', 'renderer')}`)) return false;
        const text = readFileUtf8(file);
        // Match `.grantConsent(` on a consentService / getConsentService() receiver.
        return (
          /\bconsentService\.grantConsent\s*\(/.test(text) ||
          /getConsentService\(\)\.grantConsent\s*\(/.test(text)
        );
      })
      .map(relPath)
      .sort();

    expect(callers).toEqual([
      'src/electron/handlers/migrated/privacyHandlers.ts',
      'src/electron/initialization/consent-backfill.ts',
    ]);
  });

  it('import+mention proxy: grantConsent consumers are gate hook + IntegrationConsentRow', () => {
    // Proxy — not a call-graph fact. Files that import useConsent AND mention
    // grantConsent (destructured). useConsent.ts declares the method.
    const callers = rendererFiles
      .filter((file) => {
        if (
          file.endsWith(
            join('src', 'renderer', 'src', 'hooks', 'useConsent.ts')
          )
        ) {
          return false;
        }
        const text = readFileUtf8(file);
        const importsUseConsent =
          /from ['"].*useConsent['"]/.test(text) ||
          /from ['"].*\/useConsent['"]/.test(text);
        return importsUseConsent && /\bgrantConsent\b/.test(text);
      })
      .map(relPath)
      .sort();

    expect(callers).toEqual([
      'src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx',
      'src/renderer/src/hooks/privacy/useConsentGatedConnect.ts',
    ]);
  });

  it('AC9(a): no object literal outside ConsentService carries integration_type + granted: true', () => {
    const offenders: string[] = [];
    for (const file of srcFiles) {
      if (file.endsWith(join('privacy', 'ConsentService.ts'))) continue;
      const raw = readFileUtf8(file);
      const stripped = stripComments(raw);
      const sourceFile = ts.createSourceFile(
        file,
        stripped,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
      );

      const visit = (node: ts.Node): void => {
        if (
          ts.isObjectLiteralExpression(node) &&
          objectLiteralIsActivationGrant(node)
        ) {
          offenders.push(relPath(file));
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    }

    expect(offenders).toEqual([]);
  });

  it('the dead parallel writer consentGate.ts stays deleted (AC14)', () => {
    expect(fileExists(join(RENDERER_ROOT, 'src/utils/consentGate.ts'))).toBe(
      false
    );
  });
});
