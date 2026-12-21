// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 (Q3b) — the `mcp_allow_*` category settings are retired.
 *
 * No path reads them (green field, 2026-11-20: there is no upgrade step to
 * map them); they leave the seeded defaults and the consent audit.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import { walkFiles, readFileUtf8 } from './_helpers/walkFiles';
import { MCP_CONSENT_DEFAULT_SETTINGS } from '../../../src/services/kg/settings/appSettings/mcpConsentDefaults';

const REPO_ROOT = join(__dirname, '../../..');

function relPath(file: string): string {
  return relative(REPO_ROOT, file).split('\\').join('/');
}

describe('mcp_allow_* retired (Story 71.3)', { timeout: 30_000 }, () => {
  it('no file under src/ names mcp_allow_*', () => {
    const files = walkFiles(join(REPO_ROOT, 'src'), (name) =>
      /\.(tsx?|json|md)$/.test(name)
    );
    expect(files.length).toBeGreaterThan(500);
    const naming = files
      .filter((file) => /mcp_allow_/.test(readFileUtf8(file)))
      .map(relPath)
      .sort();
    expect(naming).toEqual([]);
  });

  it('the seeded defaults keep only mcp_enabled', () => {
    expect(MCP_CONSENT_DEFAULT_SETTINGS.map((s) => s.key)).toEqual([
      'mcp_enabled',
    ]);
  });
});
