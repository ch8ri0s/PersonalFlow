// SPDX-License-Identifier: EUPL-1.2
/**
 * Regenerates the committed MCP skill artifacts.
 *
 *   npm run mcp:skill:gen
 *
 * Writes `src/mcp/skill/SKILL.md` (reviewable in a diff) and
 * `src/mcp/skill/skillContent.ts` (loaded by the packaged app). Both are
 * committed; `tests/unit/mcp/skill/skillSync.test.ts` fails when they drift
 * from the tool catalog.
 *
 * Lives in `scripts/` rather than `src/mcp/` so build tooling stays out of
 * `dist-mcp` — `tsconfig.mcp.json` only includes `src/**`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectSkillCatalog } from '../src/mcp/skill/collectSkillCatalog';
import { renderSkill } from '../src/mcp/skill/renderSkill';
import { renderContentModule } from '../src/mcp/skill/renderContentModule';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = join(REPO_ROOT, 'src/mcp/skill');

const version: string = JSON.parse(
  readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')
).version;

const template = readFileSync(join(SKILL_DIR, 'SKILL.template.md'), 'utf8');
const markdown = renderSkill(template, collectSkillCatalog(), { version });

writeFileSync(join(SKILL_DIR, 'SKILL.md'), markdown, 'utf8');
writeFileSync(
  join(SKILL_DIR, 'skillContent.ts'),
  renderContentModule(markdown),
  'utf8'
);

console.log(`Generated SKILL.md (${markdown.length} bytes) + skillContent.ts`);
