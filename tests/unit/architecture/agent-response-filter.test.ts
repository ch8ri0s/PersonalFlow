// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4 (AD-22) — field redaction happens only in the agent response
 * filter (`src/mcp/catalog/responseFilter/`):
 *
 * 1. Nothing under `src/services`, `src/repositories` or `src/mcp/plugins`
 *    imports the filter or names `redacted_fields` / `summaries_only`,
 *    except the grant's own service, repository and state files.
 * 2. The filter calls no service: its modules import only shared
 *    vocabulary, catalog types and each other (Summaries Only builds its
 *    line in place, no Intelligence call, no LLM).
 * 3. The agent pack holds no Intelligence member.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import { walkFiles, readFileUtf8 } from './_helpers/walkFiles';

const REPO_ROOT = join(__dirname, '../../..');
const rel = (path: string) => relative(REPO_ROOT, path).split('\\').join('/');

const GUARDED_DIRS = ['src/services', 'src/repositories', 'src/mcp/plugins'];
const GRANT_FILES = new Set([
  'src/services/kg/privacy/AgentHostGrantService.ts',
  'src/services/kg/privacy/agentHostGrantState.ts',
  'src/repositories/AgentHostGrantRepository.ts',
  'src/repositories/AgentHostGrantRepository.types.ts',
]);
const FILTER_DIR = 'src/mcp/catalog/responseFilter';

const isSource = (name: string) =>
  /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name);

function importsOf(source: string): string[] {
  return [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

describe('agent response filter boundary (72.4)', () => {
  it('no service, repository or plugin redacts or reads the redaction settings', () => {
    const offenders: string[] = [];
    for (const dir of GUARDED_DIRS) {
      for (const file of walkFiles(join(REPO_ROOT, dir), isSource)) {
        const path = rel(file);
        if (GRANT_FILES.has(path)) continue;
        const source = readFileUtf8(file);
        if (/\b(redacted_fields|summaries_only)\b/.test(source)) {
          offenders.push(`${path}: names a redaction setting`);
        }
        if (importsOf(source).some((spec) => spec.includes('responseFilter'))) {
          offenders.push(`${path}: imports the response filter`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the guard can see: the grant files do name the settings', () => {
    for (const path of GRANT_FILES) {
      if (path.endsWith('agentHostGrantState.ts')) continue;
      expect(readFileUtf8(join(REPO_ROOT, path))).toMatch(/redacted_fields/);
    }
  });

  it('the filter imports no service, repository or plugin', () => {
    const files = walkFiles(join(REPO_ROOT, FILTER_DIR), isSource);
    expect(files.length).toBeGreaterThanOrEqual(8);
    const offenders = files.flatMap((file) =>
      importsOf(readFileUtf8(file))
        .filter(
          (spec) =>
            /\/(services|repositories|plugins|electron)\//.test(spec) ||
            /^(electron|better-sqlite3)/.test(spec)
        )
        .map((spec) => `${rel(file)} → ${spec}`)
    );
    expect(offenders).toEqual([]);
  });

  it('the agent pack holds no Intelligence member', () => {
    const pack = readFileUtf8(join(REPO_ROOT, 'src/mcp/catalog/types.ts'));
    const body = pack.slice(
      pack.indexOf('export interface AgentSurfaceServices'),
      pack.indexOf('export type AgentSurfaceServiceKey')
    );
    expect(body.length).toBeGreaterThan(0);
    expect(body).not.toMatch(/intelligence|llm|aiProvider|aiWorkflow/i);
    const reads = readFileUtf8(
      join(REPO_ROOT, 'src/services/kg/agentSurface/AgentReadService.ts')
    );
    expect(reads).not.toMatch(
      /import[^;]*(IntelligenceServiceFacade|AIProviderManager|AIWorkflowService)/
    );
  });
});
