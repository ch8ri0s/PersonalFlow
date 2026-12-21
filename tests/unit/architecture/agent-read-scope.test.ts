// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 (AD-22) — agent reads are scoped by construction:
 *
 * 1. Every `AgentReadService` method takes an `AgentReadScope` as its first,
 *    required parameter (only `buildScope`, which produces it, takes none).
 * 2. No agent tool calls a raw read: tools read only through
 *    `agentReadService`; the write members are used for writes only.
 * 3. Every id-like argument of a catalog entry is declared in
 *    `entity_id_args` / `relation_id_args`, so the pre-tool id check sees it.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import * as ts from 'typescript';
import { walkFiles, readFileUtf8 } from './_helpers/walkFiles';
import { AGENT_CATALOG } from '../../../src/mcp/catalog';

const REPO_ROOT = join(__dirname, '../../..');
const READ_SERVICE = join(
  REPO_ROOT,
  'src/services/kg/agentSurface/AgentReadService.ts'
);

function sourceFile(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileUtf8(path),
    ts.ScriptTarget.Latest,
    true
  );
}

/** Public methods of the class `name`, with their first parameter. */
function publicMethods(file: ts.SourceFile, name: string) {
  const methods: Array<{
    name: string;
    first?: { name: string; type: string; optional: boolean };
  }> = [];
  file.forEachChild((node) => {
    if (!ts.isClassDeclaration(node) || node.name?.text !== name) return;
    for (const member of node.members) {
      if (!ts.isMethodDeclaration(member)) continue;
      const isPrivate = member.modifiers?.some(
        (m) =>
          m.kind === ts.SyntaxKind.PrivateKeyword ||
          m.kind === ts.SyntaxKind.ProtectedKeyword
      );
      if (isPrivate) continue;
      const param = member.parameters[0];
      methods.push({
        name: member.name.getText(file),
        first: param
          ? {
              name: param.name.getText(file),
              type: param.type?.getText(file) ?? '',
              optional: !!param.questionToken || !!param.initializer,
            }
          : undefined,
      });
    }
  });
  return methods;
}

describe('agent read scope architecture (Story 72.5)', () => {
  it('every AgentReadService method takes the scope first, required', () => {
    const methods = publicMethods(sourceFile(READ_SERVICE), 'AgentReadService');
    expect(methods.length).toBeGreaterThanOrEqual(20);
    const unscoped = methods.filter(
      (m) =>
        m.name !== 'buildScope' &&
        !(m.first?.type === 'AgentReadScope' && !m.first.optional)
    );
    expect(unscoped.map((m) => m.name)).toEqual([]);
    expect(methods.find((m) => m.name === 'buildScope')?.first).toBeUndefined();
  });

  const TOOL_FILES = walkFiles(join(REPO_ROOT, 'src/mcp/plugins'), (f) =>
    f.endsWith('.ts')
  ).filter((f) => f.includes('/tools/'));

  /** Raw reads a tool must never reach (only `agentReadService` reads). */
  const RAW_READ = [
    /\bservices\.(entityService|searchService|noteFileService|duplicateDetectionService|crmSummaryService|insightsService)\b/,
    /\brelationshipService\.(getEntityRelations|queryRelations|findPath|findCommonConnections|getRelation|getNetwork|traverseRelations)\b/,
    /\bKgContactEmailResolver\b/,
  ];

  it('scans every tool handler (guard against a vacuous pass)', () => {
    expect(TOOL_FILES).toHaveLength(19);
  });

  it('no tool handler calls a raw read', () => {
    const offenders: string[] = [];
    for (const file of TOOL_FILES) {
      const code = readFileUtf8(file)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const pattern of RAW_READ) {
        if (pattern.test(code)) {
          offenders.push(`${relative(REPO_ROOT, file)}: ${pattern}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every tool that reads does so through agentReadService', () => {
    const readers = TOOL_FILES.filter((f) =>
      /\bagentReadService\b/.test(readFileUtf8(f))
    ).map((f) => relative(join(REPO_ROOT, 'src/mcp/plugins'), f));
    // Only remove-relation reads nothing itself: its relation and both
    // endpoints are checked before it runs (`relation_id_args`). Story 77.3:
    // propose-batch reads through propose-contact's per-item path, whose
    // file is counted here.
    expect(readers).toHaveLength(17);
    expect(readers.some((f) => f.endsWith('proposeBatch.ts'))).toBe(false);
    expect(readers.some((f) => f.endsWith('removeRelation.ts'))).toBe(false);
  });

  it('every id-like argument is declared for the pre-tool check', () => {
    const ID_LIKE = /^(id|.+_id|.+_id_[a-z])$/;
    const problems: string[] = [];
    for (const entry of AGENT_CATALOG) {
      const keys = Object.keys(entry.input.shape);
      const declared = new Set([
        ...((entry as { entity_id_args?: readonly string[] }).entity_id_args ??
          []),
        ...((entry as { relation_id_args?: readonly string[] })
          .relation_id_args ?? []),
      ]);
      for (const key of keys) {
        if (ID_LIKE.test(key) && !declared.has(key)) {
          problems.push(`${entry.name}.${key} is not declared`);
        }
      }
      for (const key of declared) {
        if (!keys.includes(key)) {
          problems.push(`${entry.name}.${key} is declared but not an input`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
