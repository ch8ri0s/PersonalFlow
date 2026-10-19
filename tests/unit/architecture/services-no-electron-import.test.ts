// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.1 (AD-28) — services import no Electron.
 *
 * Services emit graph changes through an injected `GraphChangePort`; only the
 * Electron adapter talks to `webContents`. `eslint.config.js` bans `electron`
 * imports under `src/services/**`. Two files predate the rule and are listed
 * exceptions (exit condition: move them out of src/services). Flat config
 * replaces `no-restricted-imports` per matched block, so this test also
 * checks the src/** node: protocol pattern still fires there.
 */
import { describe, it, expect } from 'vitest';
import { ESLint } from 'eslint';

const ELECTRON_BAN_MESSAGE = 'GraphChangePort';
const NODE_PROTOCOL_MESSAGE = 'Use the node: protocol';

const code = [
  "import { app } from 'electron';",
  "import * as nodePath from 'path';",
  'export const probe = [app, nodePath];',
  '',
].join('\n');

describe('Architecture: no electron imports under src/services (ESLint)', () => {
  it.each([
    'src/services/kg/TransactionManager.ts',
    'src/services/kg/graphChange/withAfterCommitDelivery.ts',
  ])(
    'AC-002: blocks an electron import from %s and keeps the node: rule',
    { timeout: 120_000 },
    async (filePath) => {
      const eslint = new ESLint();
      const [result] = await eslint.lintText(code, { filePath });

      const restricted = result!.messages.filter(
        (m) => m.ruleId === 'no-restricted-imports'
      );
      const electronBans = restricted.filter((m) =>
        m.message.includes(ELECTRON_BAN_MESSAGE)
      );
      expect(electronBans.map((m) => m.line)).toEqual([1]);
      expect(
        restricted.some((m) => m.message.includes(NODE_PROTOCOL_MESSAGE))
      ).toBe(true);
    }
  );

  it.each([
    'src/services/NetworkStatusService.ts',
    'src/services/update/SimpleVersionCheckService.ts',
  ])(
    'AC-002: %s is a listed pre-existing exception',
    { timeout: 120_000 },
    async (filePath) => {
      const eslint = new ESLint();
      const [result] = await eslint.lintText(code, { filePath });
      const electronBans = result!.messages.filter(
        (m) =>
          m.ruleId === 'no-restricted-imports' &&
          m.message.includes(ELECTRON_BAN_MESSAGE)
      );
      expect(electronBans).toEqual([]);
    }
  );
});
