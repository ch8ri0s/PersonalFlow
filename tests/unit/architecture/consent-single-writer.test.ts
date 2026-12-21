// SPDX-License-Identifier: EUPL-1.2
/**
 * NFR4 — activation-consent single-writer property (Story 62.2 AC14, Story 62.5 AC9).
 *
 * Story 71.3 adds Assistant Host consents (`agent_host`, keyed per host):
 * written only by AgentHostGrantService through ConsentService's host methods.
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
 * True when an object literal has both an activation discriminator and a
 * `granted` property. This is deliberately conservative: shorthand,
 * computed names and non-literal values can all carry `true` at runtime.
 */
function objectLiteralIsActivationGrant(
  node: ts.ObjectLiteralExpression
): boolean {
  let hasIntegrationType = false;
  let hasGranted = false;
  for (const prop of node.properties) {
    if (
      !ts.isPropertyAssignment(prop) &&
      !ts.isShorthandPropertyAssignment(prop)
    ) {
      continue;
    }
    const propertyName = prop.name;
    const name =
      ts.isComputedPropertyName(propertyName) &&
      ts.isStringLiteral(propertyName.expression)
        ? propertyName.expression.text
        : ts.isIdentifier(propertyName) || ts.isStringLiteral(propertyName)
          ? propertyName.text
          : propertyName.getText();
    if (name === 'integration_type' || name === 'integrationType') {
      hasIntegrationType = true;
    }
    if (name === 'granted') {
      hasGranted = true;
    }
  }
  return hasIntegrationType && hasGranted;
}

function sourceContainsGrantConsentCall(source: string): boolean {
  const sourceFile = ts.createSourceFile(
    'grant-call.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  let found = false;
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (
        (ts.isPropertyAccessExpression(callee) &&
          callee.name.text === 'grantConsent') ||
        (ts.isElementAccessExpression(callee) &&
          ts.isStringLiteral(callee.argumentExpression) &&
          callee.argumentExpression.text === 'grantConsent')
      ) {
        found = true;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

function sourceContainsActivationGrant(source: string): boolean {
  const sourceFile = ts.createSourceFile(
    'fixture.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isObjectLiteralExpression(node) &&
      objectLiteralIsActivationGrant(node)
    ) {
      found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

// Every case parses the whole src tree with the TypeScript compiler: ~1s
// locally, 6-8s on CI under coverage with parallel workers -- past the 5s
// vitest default (projects do not inherit the root testTimeout).
const WHOLE_TREE_SCAN = { timeout: 30_000 };

describe('consent grant single-writer property (NFR4)', WHOLE_TREE_SCAN, () => {
  const rendererFiles = walkFiles(RENDERER_ROOT, (name) =>
    /\.tsx?$/.test(name)
  );
  const srcFiles = walkFiles(SRC_ROOT, (name) => /\.tsx?$/.test(name));

  it('finds renderer sources to sweep', () => {
    expect(rendererFiles.length).toBeGreaterThan(100);
  });

  it('recognizes grantConsent calls through an aliased receiver', () => {
    expect(
      sourceContainsGrantConsentCall(
        'const authority = consentService; authority.grantConsent("gmail");'
      )
    ).toBe(true);
  });

  it('recognizes activation grants built with shorthand properties', () => {
    expect(
      sourceContainsActivationGrant(
        "const integration_type = 'gmail'; const granted = true; const payload = { integration_type, granted };"
      )
    ).toBe(true);
  });

  it('recognizes activation grants built with computed property names', () => {
    expect(
      sourceContainsActivationGrant(
        "const payload = { ['integration_type']: 'gmail', ['granted']: true };"
      )
    ).toBe(true);
  });

  it('only useConsent reaches privacyClient.grantConsent', () => {
    const callers = rendererFiles
      .filter((file) =>
        /privacyClient\s*\.\s*grantConsent/.test(readFileUtf8(file))
      )
      .map(relPath)
      .sort();

    // Story 71.4: the settings host matrix enables an Assistant Host
    // (`agent_host`, keyed per host) — written by AgentHostGrantService in
    // main, not an activation consent. It may name no other integration.
    expect(callers).toEqual([
      'src/renderer/src/hooks/privacy/useAgentHostGrants.ts',
      'src/renderer/src/hooks/useConsent.ts',
    ]);
    const matrixHook = readFileUtf8(
      join(RENDERER_ROOT, 'src/hooks/privacy/useAgentHostGrants.ts')
    );
    const integrations = [
      ...matrixHook.matchAll(/integrationType:\s*'([^']+)'/g),
    ].map((match) => match[1]);
    expect(integrations.length).toBeGreaterThan(0);
    expect(new Set(integrations)).toEqual(new Set(['agent_host']));
  });

  it('main-process ConsentService.grantConsent callers are exactly backfill + privacyHandlers', () => {
    const callers = srcFiles
      .filter((file) => {
        if (file.includes(`${join('src', 'renderer')}`)) return false;
        const text = readFileUtf8(file);
        return sourceContainsGrantConsentCall(text);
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

  it('AC9(a): no object literal outside ConsentService carries integration_type + granted', () => {
    const offenders: string[] = [];
    for (const file of srcFiles) {
      if (file.endsWith(join('privacy', 'ConsentService.ts'))) continue;
      // Story 71.3 split ConsentService's pure helpers out (file-size limit);
      // their only literal is the `granted: false` absent-record shape.
      if (file.endsWith(join('privacy', 'consentRecords.ts'))) continue;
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

  it('Story 71.3: Assistant Host consents are written only by AgentHostGrantService', () => {
    // `agent_host` is keyed on (agent_host, host_id); the generic
    // grantConsent refuses it, and privacyHandlers routes an agent_host grant
    // to AgentHostGrantService.enableHost. The host writes themselves have one
    // caller (see agent-host-grants-single-writer.test.ts for the full pin).
    const hostWriters = srcFiles
      .filter((file) => !file.endsWith(join('privacy', 'ConsentService.ts')))
      .filter((file) =>
        /\.\s*(grantHostConsent|revokeHostConsent)\s*\(/.test(
          stripComments(readFileUtf8(file))
        )
      )
      .map(relPath)
      .sort();
    expect(hostWriters).toEqual([
      'src/services/kg/privacy/AgentHostGrantService.ts',
    ]);
    const handlers = stripComments(
      readFileUtf8(
        join(SRC_ROOT, 'electron/handlers/migrated/privacyHandlers.ts')
      )
    );
    expect(handlers).toMatch(/integration_type === 'agent_host'/);
    expect(handlers).toMatch(/\.enableHost\(/);
  });

  it('the dead parallel writer consentGate.ts stays deleted (AC14)', () => {
    expect(fileExists(join(RENDERER_ROOT, 'src/utils/consentGate.ts'))).toBe(
      false
    );
  });
});
