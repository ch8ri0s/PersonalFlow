// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill Pack (Story 92.2): the skill folder and the Skill Pack ZIP are both
 * built from one file list, and both carry the committed SKILL.md bytes.
 *
 * - The folder and ZIP snapshots pin paths, entry names and method. Contents
 *   are compared with the committed SKILL.md (itself pinned by skillSync), so
 *   no second copy of the text is snapshotted.
 * - The ZIP is parsed back here by a reader written against the format, not
 *   against the writer, so a size or offset slip fails.
 * - The rendered text is checked against Claude's skill frontmatter limits,
 *   the proxy refusal codes and the hidden sources.
 *
 * Uses the real `node:fs` through CJS `require`: the shared setup mocks `fs`.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { crc32 } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  renderSkillPackFiles,
  renderSkillPackZip,
  SKILL_DIR_NAME,
  SKILL_PACK_FILE_NAME,
} from '../../../../src/mcp/skill/skillPack';
import { installSkill } from '../../../../src/mcp/skill/installSkill';
import { SKILL_MD } from '../../../../src/mcp/skill/skillContent';
import { PROXY_REFUSAL_MESSAGES } from '../../../../src/mcp/proxy/toolRelay';
import {
  HIDDEN_SOURCES,
  type HiddenSource,
} from '../../../../src/shared/hiddenSources';

const require_ = createRequire(import.meta.url);
const realFs = require_('node:fs');
const os = require_('node:os');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const COMMITTED_SKILL_MD: string = realFs.readFileSync(
  join(REPO_ROOT, 'src/mcp/skill/SKILL.md'),
  'utf8'
);

interface ParsedEntry {
  name: string;
  method: number;
  dosTime: number;
  dosDate: number;
  crc: number;
  data: Buffer;
}

/** Reads a STORED ZIP through its central directory, checking each header. */
function readZip(zip: Buffer): ParsedEntry[] {
  const eocd = zip.length - 22;
  expect(zip.readUInt32LE(eocd)).toBe(0x06054b50);
  expect(zip.readUInt16LE(eocd + 20)).toBe(0); // no comment
  const count = zip.readUInt16LE(eocd + 10);
  const centralSize = zip.readUInt32LE(eocd + 12);
  let cursor = zip.readUInt32LE(eocd + 16);
  expect(cursor + centralSize).toBe(eocd);

  const entries: ParsedEntry[] = [];
  for (let i = 0; i < count; i++) {
    expect(zip.readUInt32LE(cursor)).toBe(0x02014b50);
    const method = zip.readUInt16LE(cursor + 10);
    const crc = zip.readUInt32LE(cursor + 16);
    const compressed = zip.readUInt32LE(cursor + 20);
    const size = zip.readUInt32LE(cursor + 24);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    expect(compressed).toBe(size);

    expect(zip.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    expect(zip.readUInt32LE(localOffset + 14)).toBe(crc);
    expect(zip.readUInt32LE(localOffset + 18)).toBe(size);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;

    entries.push({
      name,
      method,
      dosTime: zip.readUInt16LE(cursor + 12),
      dosDate: zip.readUInt16LE(cursor + 14),
      crc,
      data: zip.subarray(dataStart, dataStart + size),
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** The YAML frontmatter's top-level `name` and folded `description`. */
function frontmatter(markdown: string): { name: string; description: string } {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(markdown)?.[1] ?? '';
  const name = /^name: (.*)$/m.exec(block)?.[1]?.trim() ?? '';
  const folded = /^description: >-\n((?: {2}.*\n?)+)/m.exec(block)?.[1] ?? '';
  const description = folded
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
  return { name, description };
}

describe('renderSkillPackFiles', () => {
  it('is the folder-rooted SKILL.md, the committed render', () => {
    expect(renderSkillPackFiles(SKILL_MD)).toEqual([
      { path: 'use-personalflow/SKILL.md', content: COMMITTED_SKILL_MD },
    ]);
    expect(SKILL_DIR_NAME).toBe('use-personalflow');
  });
});

describe('renderSkillPackZip', () => {
  const zip = renderSkillPackZip(renderSkillPackFiles(SKILL_MD));

  it('is named for the skill folder', () => {
    expect(SKILL_PACK_FILE_NAME).toBe('use-personalflow.zip');
  });

  it('pins entry names, STORED method and the fixed 1980-01-01 timestamp', () => {
    const shape = readZip(zip).map(({ name, method, dosTime, dosDate }) => ({
      name,
      method,
      dosTime,
      dosDate,
    }));

    expect(shape).toMatchInlineSnapshot(`
      [
        {
          "dosDate": 33,
          "dosTime": 0,
          "method": 0,
          "name": "use-personalflow/",
        },
        {
          "dosDate": 33,
          "dosTime": 0,
          "method": 0,
          "name": "use-personalflow/SKILL.md",
        },
      ]
    `);
  });

  it('carries the committed SKILL.md bytes with a correct CRC-32', () => {
    const file = readZip(zip).find(
      (e) => e.name === 'use-personalflow/SKILL.md'
    );

    expect(file?.data.toString('utf8')).toBe(COMMITTED_SKILL_MD);
    expect(file?.data.length).toBe(Buffer.byteLength(COMMITTED_SKILL_MD));
    expect(file?.crc).toBe(crc32(Buffer.from(COMMITTED_SKILL_MD, 'utf8')));
  });

  it('is byte-identical when built twice from the same files', () => {
    const again = renderSkillPackZip(renderSkillPackFiles(SKILL_MD));

    expect(again.equals(zip)).toBe(true);
    expect(readZip(again)).toEqual(readZip(zip));
  });

  it('counts multi-byte text in bytes, not characters', () => {
    const files = [{ path: 'a/b.md', content: 'é — ✓' }];

    const [, entry] = readZip(renderSkillPackZip(files));

    expect(entry.data.toString('utf8')).toBe('é — ✓');
  });
});

describe('installSkill writes the pack list', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = realFs.mkdtempSync(join(os.tmpdir(), 'pf-skill-pack-'));
  });

  afterEach(() => {
    realFs.rmSync(tmp, { recursive: true, force: true });
  });

  it('writes the same files, with the same bytes, as the ZIP carries', () => {
    installSkill(tmp, SKILL_MD, realFs);

    for (const entry of readZip(
      renderSkillPackZip(renderSkillPackFiles(SKILL_MD))
    )) {
      if (entry.name.endsWith('/')) {
        expect(realFs.statSync(join(tmp, entry.name)).isDirectory()).toBe(true);
      } else {
        expect(
          realFs.readFileSync(join(tmp, entry.name)).equals(entry.data)
        ).toBe(true);
      }
    }
  });
});

describe('rendered skill text', () => {
  it('meets the Claude skill frontmatter limits', () => {
    const { name, description } = frontmatter(SKILL_MD);

    expect(name).toBe(SKILL_DIR_NAME);
    expect(name.length).toBeLessThanOrEqual(64);
    expect(name).toMatch(/^[a-z0-9-]+$/);
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(1024);
    expect(description).not.toMatch(/<[^>]+>/);
  });

  it('explains every proxy refusal code with its message', () => {
    for (const [code, message] of Object.entries(PROXY_REFUSAL_MESSAGES)) {
      expect(SKILL_MD).toContain(`| \`${code}\` | ${message} |`);
    }
    // LEDGER_NOT_RUNNING offers the proxy's start tool.
    expect(SKILL_MD).toMatch(/LEDGER_NOT_RUNNING[^\n]*start-personalflow/);
  });

  it('names no hidden source', () => {
    // The shared AD-31 list (Story 89.1). Story 89.4 generalises this check to
    // every catalog text. The contact field `linkedin_url`, "LinkedIn URL" and
    // the `missing_linkedin` gap type are catalog text 89.4 changes, so the
    // LinkedIn source is matched as the extension; an assistant's own mailbox
    // is allowed.
    const termFor = (source: HiddenSource): RegExp =>
      source === 'linkedin'
        ? /linkedin extension/i
        : new RegExp(String.raw`\b${source}\b`, 'i');

    const named = HIDDEN_SOURCES.filter((source) =>
      termFor(source).test(SKILL_MD)
    );

    expect(HIDDEN_SOURCES.length).toBeGreaterThan(0);
    expect(named).toEqual([]);
  });

  it('no longer says the server is read-only while the app is open', () => {
    expect(SKILL_MD).not.toMatch(/server is read-only/i);
    expect(SKILL_MD).not.toMatch(/in-app (mailbox )?scan/i);
    expect(SKILL_MD).toContain('## When PersonalFLOW cannot answer');
    expect(SKILL_MD).toContain('## Keeping this skill up to date');
  });
});
