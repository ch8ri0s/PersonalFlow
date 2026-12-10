// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 (Q2a, A) — per-host grants have one writer.
 *
 * `AgentHostGrantService` is the only writer of `agent_host_grants` and of
 * Assistant Host `Consent` lifecycle. Pinned here:
 *  - SQL that writes the table lives only in `AgentHostGrantRepository`
 *    (and the migration that creates it);
 *  - the repository's `insertPending` / `upsert` and ConsentService's host
 *    writes (`grantHostConsent`, `revokeHostConsent`, `runHostGrantWrite`)
 *    are called only by `AgentHostGrantService`;
 *  - the service's writes have exactly the four named callers: the privacy
 *    handlers (`enableHost`, `revokeHost`, `updateGrant`), the ledger gate
 *    (`ensurePendingGrant` only), the settings handler
 *    (`enableLegacyOnAgentAccess` only) and the assistant connect handler
 *    (`connectHost`, Story 92.5, and `revokeHost`, Story 92.8). There is no
 *    upgrade step;
 *  - readers: the ledger gate, the headless gate and the service itself;
 *  - the headless server (`src/mcp/**`) never writes a grant.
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

/** Names of methods called as `<expr>.<name>(...)` or `<name>(...)`. */
function calledNames(file: string, source: string): Set<string> {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      if (ts.isPropertyAccessExpression(node.expression)) {
        names.add(node.expression.name.text);
      } else if (ts.isIdentifier(node.expression)) {
        names.add(node.expression.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return names;
}

const WHOLE_TREE_SCAN = { timeout: 30_000 };

describe(
  'agent host grants single-writer property (Story 71.3)',
  WHOLE_TREE_SCAN,
  () => {
    const sources = walkFiles(SRC_ROOT, (name) => /\.tsx?$/.test(name))
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .map((file) => {
        const code = stripComments(readFileUtf8(file));
        return { file: relPath(file), code, calls: calledNames(file, code) };
      });

    function callersOf(
      name: string,
      options: { exclude?: (file: string) => boolean } = {}
    ): string[] {
      return sources
        .filter(
          ({ file, calls }) => calls.has(name) && !options.exclude?.(file)
        )
        .map(({ file }) => file)
        .sort();
    }

    it('sweeps a real tree', () => {
      expect(sources.length).toBeGreaterThan(500);
      expect(
        sources.some(
          ({ file }) =>
            file === 'src/services/kg/privacy/AgentHostGrantService.ts'
        )
      ).toBe(true);
    });

    it('only the repository (and its migration) holds SQL that writes agent_host_grants', () => {
      const writers = sources
        .filter(({ code }) =>
          /(INSERT\s+INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+agent_host_grants\b/i.test(
            code
          )
        )
        .map(({ file }) => file)
        .sort();
      expect(writers).toEqual(['src/repositories/AgentHostGrantRepository.ts']);
    });

    it.each(['insertPending'])(
      'the repository write %s is called only by AgentHostGrantService',
      (name) => {
        expect(callersOf(name)).toEqual([
          'src/services/kg/privacy/AgentHostGrantService.ts',
        ]);
      }
    );

    it('the repository upsert is called only by AgentHostGrantService among grant users', () => {
      const grantFiles = sources.filter(({ code }) =>
        /AgentHostGrantRepository|getAgentHostGrantRepository|agentHostGrantRepository/.test(
          code
        )
      );
      const upserters = grantFiles
        .filter(({ calls }) => calls.has('upsert'))
        .map(({ file }) => file);
      expect(upserters).toEqual([
        'src/services/kg/privacy/AgentHostGrantService.ts',
      ]);
    });

    it.each(['grantHostConsent', 'revokeHostConsent', 'runHostGrantWrite'])(
      'ConsentService.%s is called only by AgentHostGrantService',
      (name) => {
        // ConsentService's own host methods share runHostGrantWrite.
        expect(
          callersOf(name, {
            exclude: (file) =>
              file === 'src/services/kg/privacy/ConsentService.ts',
          })
        ).toEqual(['src/services/kg/privacy/AgentHostGrantService.ts']);
      }
    );

    it('the service writes have exactly the four named callers', () => {
      expect(callersOf('enableHost')).toEqual([
        'src/electron/handlers/migrated/privacyHandlers.ts',
      ]);
      // `revokeHost` is also the ledger session registry's own method (70.1).
      expect(
        callersOf('revokeHost', {
          exclude: (file) => file.startsWith('src/electron/main/agentLedger/'),
        })
      ).toEqual([
        // Story 92.8: revoking one assistant, then removing its entry.
        'src/electron/handlers/migrated/assistantConnectHandlers.ts',
        'src/electron/handlers/migrated/privacyHandlers.ts',
      ]);
      expect(callersOf('updateGrant')).toEqual([
        'src/electron/handlers/migrated/privacyHandlers.ts',
      ]);
      expect(callersOf('ensurePendingGrant')).toEqual([
        'src/electron/main/agentDispatcher/hostGrantGate.ts',
      ]);
      // Green field (2026-11-20): no upgrade step writes a grant.
      expect(callersOf('upgradeLegacy')).toEqual([]);
      expect(
        sources.some(({ file }) => file.includes('agent-host-upgrade'))
      ).toBe(false);
      expect(callersOf('enableLegacyOnAgentAccess')).toEqual([
        'src/electron/handlers/migrated/settingsHandlers.ts',
      ]);
      // Story 92.5: the guided connect grants one named assistant.
      expect(callersOf('connectHost')).toEqual([
        'src/electron/handlers/migrated/assistantConnectHandlers.ts',
      ]);
    });

    it('readers: the ledger gate, the headless gate and the service itself', () => {
      expect(callersOf('loadAgentHostGrantState')).toEqual([
        'src/mcp/hostGrantGate.ts',
        'src/services/kg/privacy/AgentHostGrantService.ts',
      ]);
      // `loadState` is also a renderer-local helper name (MCPSettingsSection).
      expect(
        callersOf('loadState', {
          exclude: (file) => file.startsWith('src/renderer/'),
        })
      ).toEqual([
        // Story 92.7: the approve handler checks the host is waiting before
        // it grants (it only reads; the grant goes through `connectHost`).
        'src/electron/handlers/migrated/assistantConnectHandlers.ts',
        // Story 72.4: the ledger gate's snapshot store, shared with the
        // response filter (it only reads).
        'src/electron/main/agentDispatcher/hostGrantSnapshots.ts',
        // Story 92.9: the launch repair reads each host's state (it writes
        // only the assistant's config file, never a grant).
        'src/electron/main/assistantRepair/startAssistantRepair.ts',
        'src/services/kg/privacy/AgentHostGrantService.ts',
      ]);
      expect(callersOf('getAgentHostGrantRepository')).toEqual([
        // composition root: builds the one service
        'src/core/composition/adapters/ElectronAdapter.ts',
        // the one headless reader, for the gate of headlessServer and pflow
        'src/mcp/hostGrantGate.ts',
      ]);
    });

    it('the headless server never writes a grant or a host Consent', () => {
      const writes = [
        'insertPending',
        'upsert',
        'grantHostConsent',
        'revokeHostConsent',
        'runHostGrantWrite',
        'enableHost',
        'updateGrant',
        'ensurePendingGrant',
        'enableLegacyOnAgentAccess',
        'connectHost',
      ];
      const offenders = sources
        .filter(({ file }) => file.startsWith('src/mcp/'))
        .filter(({ calls }) => writes.some((name) => calls.has(name)))
        .map(({ file }) => file);
      expect(offenders).toEqual([]);
    });
  }
);
