// SPDX-License-Identifier: EUPL-1.2
/**
 * AD-31, Story 89.4: no assistant-facing text names a hidden source.
 *
 * One matcher (`tests/helpers/hiddenSourceText.ts`, keyed by `HiddenSource`)
 * runs over every surface an assistant or the system reads:
 * - the catalog: the real `tools/list` and the ledger `catalog` of every
 *   profile, the committed proxy snapshot and the committed tools/list
 *   snapshot;
 * - the Skill: the committed SKILL.md, a fresh render and the Skill Pack files;
 * - the prompts: `prompts/list` and each prompt rendered, with and without
 *   its optional arguments;
 * - the App Intents Swift string literals (`Sources/` only);
 * - every prose string literal in `src/mcp/**` (fixed tool results such as
 *   `propose-contact`'s `already_pending` message, proxy refusals, consent
 *   text): a literal with whitespace or a leading capital letter.
 *
 * Uses the real `node:fs` through CJS `require`: the shared setup mocks `fs`.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import {
  HIDDEN_SOURCE_PATTERNS,
  hiddenSourcesNamedIn,
} from '../../helpers/hiddenSourceText';
import { HIDDEN_SOURCES } from '../../../src/shared/hiddenSources';
import { AGENT_PROFILES } from '../../../src/mcp/catalog/types';
import { catalogForProfile } from '../../../src/mcp/catalog';
import { ledgerCatalog } from '../../../src/electron/main/agentDispatcher/ledgerCatalog';
import { collectSkillCatalog } from '../../../src/mcp/skill/collectSkillCatalog';
import { renderSkill } from '../../../src/mcp/skill/renderSkill';
import { SKILL_MD } from '../../../src/mcp/skill/skillContent';
import { renderSkillPackFiles } from '../../../src/mcp/skill/skillPack';
import { MCP_SERVER_INFO } from '../../../src/mcp/serverInfo';
import { ContactsPlugin } from '../../../src/mcp/plugins/contacts/contacts.plugin';
import { RelationshipsPlugin } from '../../../src/mcp/plugins/relationships/relationships.plugin';
import { MaintenancePlugin } from '../../../src/mcp/plugins/maintenance/maintenance.plugin';
import { GraphPlugin } from '../../../src/mcp/plugins/graph/graph.plugin';
import { startCatalogServer } from './catalog/catalogTestServer';

const require_ = createRequire(import.meta.url);
const realFs = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

function readRepoFile(path: string): string {
  return realFs.readFileSync(join(REPO_ROOT, path), 'utf8');
}

/** Every file under `dir` (repo-relative) whose name passes `keep`. */
function listFiles(dir: string, keep: (name: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of realFs.readdirSync(join(REPO_ROOT, dir), {
    withFileTypes: true,
  })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(path, keep));
    else if (keep(entry.name)) out.push(path);
  }
  return out.sort();
}

/** `{ where, sources }` for each text that names a hidden source. */
function offenders(texts: { where: string; text: string }[]) {
  return texts
    .map(({ where, text }) => ({ where, sources: hiddenSourcesNamedIn(text) }))
    .filter(({ sources }) => sources.length > 0);
}

describe('the hidden-source matcher', () => {
  it('has one pattern per hidden source', () => {
    expect(Object.keys(HIDDEN_SOURCE_PATTERNS).sort()).toEqual(
      [...HIDDEN_SOURCES].sort()
    );
  });

  it.each([
    ['missing_linkedin', ['linkedin']],
    ['the gmail_scan source', ['gmail']],
    ['Use the Gmail message id', ['gmail']],
    ['Sync your Outlook inbox', ['outlook']],
    ['events from your calendar', ['calendar']],
    ['the LinkedIn extension', ['linkedin']],
    ['https://linkedin.com/in/x', ['linkedin']],
  ])('catches %j', (text, expected) => {
    expect(hiddenSourcesNamedIn(text)).toEqual(expected);
  });

  it.each([
    'linkedin_url',
    'LinkedIn URL',
    'Updated LinkedIn URL',
    'LinkedIn profile URL',
    'gmailish', // inside a longer word
    'use your email tool',
  ])('does not flag %j', (text) => {
    expect(hiddenSourcesNamedIn(text)).toEqual([]);
  });

  it('gives the same answer on repeated calls (no stateful regex)', () => {
    expect(hiddenSourcesNamedIn('Gmail')).toEqual(['gmail']);
    expect(hiddenSourcesNamedIn('Gmail')).toEqual(['gmail']);
  });
});

/** Profiles with at least one tool: an empty one cannot register a server. */
const PROFILES_WITH_TOOLS = AGENT_PROFILES.filter(
  (profile) => catalogForProfile(profile).length > 0
);

describe('the catalog names no hidden source', () => {
  it('covers the full profile', () => {
    expect(PROFILES_WITH_TOOLS).toContain('full');
  });

  it.each(PROFILES_WITH_TOOLS)('tools/list (%s profile)', async (profile) => {
    const server = await startCatalogServer({ profile });
    try {
      const { tools } = await server.client.listTools();
      expect(
        offenders([{ where: profile, text: JSON.stringify(tools) }])
      ).toEqual([]);
    } finally {
      await server.close();
    }
  });

  it.each(AGENT_PROFILES)('ledger catalog (%s profile)', (profile) => {
    expect(
      offenders([
        { where: profile, text: JSON.stringify(ledgerCatalog(profile)) },
      ])
    ).toEqual([]);
  });

  it('committed snapshots', () => {
    expect(
      offenders(
        [
          'src/mcp/proxy/catalogSnapshot.json',
          'tests/unit/mcp/catalog/__snapshots__/catalogEntries.test.ts.snap',
        ].map((where) => ({ where, text: readRepoFile(where) }))
      )
    ).toEqual([]);
  });
});

describe('the Skill names no hidden source', () => {
  it('committed SKILL.md, its module, a fresh render and the Skill Pack', () => {
    const version: string = JSON.parse(readRepoFile('package.json')).version;
    const fresh = renderSkill(
      readRepoFile('src/mcp/skill/SKILL.template.md'),
      collectSkillCatalog(),
      { version }
    );
    const texts = [
      { where: 'SKILL.md', text: readRepoFile('src/mcp/skill/SKILL.md') },
      { where: 'skillContent.ts', text: SKILL_MD },
      { where: 'fresh render', text: fresh },
      ...renderSkillPackFiles(SKILL_MD).map((file) => ({
        where: file.path,
        text: file.content,
      })),
    ];
    expect(offenders(texts)).toEqual([]);
  });
});

describe('the prompts name no hidden source', () => {
  let client: Client;
  let server: McpServer;

  beforeAll(async () => {
    server = new McpServer({ ...MCP_SERVER_INFO });
    for (const plugin of [
      new ContactsPlugin(),
      new RelationshipsPlugin(),
      new MaintenancePlugin(),
      new GraphPlugin(),
    ]) {
      plugin.register(server);
    }
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'hidden-source-test', version: 'test' });
    await server.connect(serverSide);
    await client.connect(clientSide);
  });

  afterAll(async () => {
    await client.close();
    await server.close();
  });

  it('prompts/list and every rendered prompt', async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain('triage-inbox');

    const texts = [{ where: 'prompts/list', text: JSON.stringify(prompts) }];
    for (const prompt of prompts) {
      const args = prompt.arguments ?? [];
      const required = Object.fromEntries(
        args.filter((a) => a.required).map((a) => [a.name, 'Sam'])
      );
      const all = Object.fromEntries(args.map((a) => [a.name, 'Sam']));
      for (const [label, values] of [
        ['required args', required],
        ['all args', all],
      ] as const) {
        const rendered = await client.getPrompt({
          name: prompt.name,
          arguments: values,
        });
        texts.push({
          where: `${prompt.name} (${label})`,
          text: JSON.stringify(rendered.messages),
        });
      }
    }
    expect(offenders(texts)).toEqual([]);
  });
});

describe('the App Intents name no hidden source', () => {
  /** Swift `"…"` literals outside `//` comments. */
  function swiftStrings(source: string): string[] {
    return source
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .flatMap((line) => line.match(/"(?:[^"\\]|\\.)*"/g) ?? []);
  }

  it('every Swift string literal under Sources/', () => {
    const files = listFiles('src/macos/app-intents/Sources', (name) =>
      name.endsWith('.swift')
    );
    expect(files.length).toBeGreaterThan(0);
    const texts = files.flatMap((where) =>
      swiftStrings(readRepoFile(where)).map((text) => ({ where, text }))
    );
    expect(texts.length).toBeGreaterThan(0);
    expect(offenders(texts)).toEqual([]);
  });
});

describe('MCP prose names no hidden source', () => {
  /** String and template literal text (comments are not literals). */
  function stringLiterals(path: string, source: string): string[] {
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
    const out: string[] = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      ) {
        out.push(node.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    return out;
  }

  it('every prose string literal in src/mcp/**', () => {
    const files = listFiles(
      'src/mcp',
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts')
    );
    expect(files.length).toBeGreaterThan(0);
    const texts = files.flatMap((where) =>
      stringLiterals(where, readRepoFile(where))
        // Prose: whitespace or a leading capital; lowercase machine tokens
        // (identifiers, keys, enum values) are skipped.
        .filter((text) => /\s/.test(text) || /^[A-Z]/.test(text))
        .map((text) => ({ where: relative('.', where), text }))
    );
    expect(texts.length).toBeGreaterThan(0);
    expect(offenders(texts)).toEqual([]);
  });
});
