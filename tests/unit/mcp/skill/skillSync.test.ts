// SPDX-License-Identifier: EUPL-1.2
/**
 * SKILL.md drift gate.
 *
 * `src/mcp/skill/SKILL.md` and `skillContent.ts` are generated artifacts
 * committed to the repo — the first so the document is reviewable in a diff,
 * the second so the packaged app can load it as a compiled module without an
 * asset-copy step through electron-builder. Both are therefore free to drift
 * from the tool catalog, which is exactly the silent failure this file exists
 * to prevent: a skill that omits a tool means the agent never calls it, and
 * nothing else in the build would notice.
 *
 * Uses the real `node:fs` through CJS `require` because the shared setup mocks
 * the `fs` module globally (tests/setup/vitest.setup.base.ts) — under the mock
 * every read would return empty and every assertion here would pass vacuously.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectSkillCatalog } from '../../../../src/mcp/skill/collectSkillCatalog';
import { renderSkill } from '../../../../src/mcp/skill/renderSkill';
import { renderContentModule } from '../../../../src/mcp/skill/renderContentModule';
import { SKILL_MD } from '../../../../src/mcp/skill/skillContent';

const require_ = createRequire(import.meta.url);
const { readFileSync } = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const SKILL_DIR = join(REPO_ROOT, 'src/mcp/skill');

const REGENERATE = 'Run `npm run mcp:skill:gen` and commit the result.';

function packageVersion(): string {
  return JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))
    .version;
}

function freshRender(): string {
  const template = readFileSync(join(SKILL_DIR, 'SKILL.template.md'), 'utf8');
  return renderSkill(template, collectSkillCatalog(), {
    version: packageVersion(),
  });
}

describe('generated skill artifacts', () => {
  it('committed SKILL.md matches the current tool catalog', () => {
    const committed = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8');

    expect(committed, `SKILL.md is stale. ${REGENERATE}`).toBe(freshRender());
  });

  it('committed skillContent.ts carries the same bytes as SKILL.md', () => {
    const committed = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8');

    expect(SKILL_MD, `skillContent.ts is stale. ${REGENERATE}`).toBe(committed);
  });

  it('renderContentModule round-trips arbitrary markdown safely', () => {
    // Backticks and ${} are ordinary markdown but would break a template
    // literal, so the generated module must not use one.
    const hostile = 'a `backtick` and ${notAnExpression} and \\ backslash';
    const moduleSource = renderContentModule(hostile);

    expect(moduleSource).toContain(JSON.stringify(hostile));
  });

  it('stamps the package version into the document', () => {
    expect(SKILL_MD).toContain(`version: ${packageVersion()}`);
  });
});
