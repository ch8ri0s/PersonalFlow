// SPDX-License-Identifier: EUPL-1.2
/**
 * pflow commands are agent tool calls (src/cli/lib/agentCall.ts). A command
 * that reaches a raw service or the database bypasses every agent gate.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const COMMANDS_DIR = path.resolve(__dirname, '../../../src/cli/commands');
const FORBIDDEN =
  /\b(searchService|entityService|relationshipService|contactWorkflowService|ServiceContainer)\b|services\.db\b/;

describe('src/cli/commands boundary', () => {
  const files = fs.readdirSync(COMMANDS_DIR).filter((f) => f.endsWith('.ts'));

  it('finds the command files', () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
  });

  it.each(files)('%s reaches no raw service or database', (file) => {
    const source = fs.readFileSync(path.join(COMMANDS_DIR, file), 'utf8');
    expect(source).not.toMatch(FORBIDDEN);
  });
});
