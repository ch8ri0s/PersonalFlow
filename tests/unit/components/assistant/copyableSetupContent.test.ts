// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.6: the copyable setup's content per entry kind × info state
 * (ready, refused, missing field, unknown). Pure.
 */
import { describe, it, expect } from 'vitest';
import {
  copyableSetupContent,
  copyableSetupHostId,
  copyableSetupKind,
} from '../../../../src/renderer/src/components/assistant/copyableSetupContent';
import type { AssistantEntry } from '../../../../src/renderer/src/components/assistant/assistantEntries';
import type { DatabaseInfo } from '../../../../src/renderer/src/ipc/operations';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

function named(hostId: string, labelHostId = hostId): AssistantEntry {
  return {
    id: hostId,
    hostId,
    labelHostId,
    isOther: false,
    status: 'manualSetup',
    untested: false,
    isManual: true,
    route: 'copyableSetup',
  };
}

const other: AssistantEntry = {
  id: 'other',
  hostId: null,
  labelHostId: null,
  isOther: true,
  status: 'notVerified',
  untested: true,
  isManual: false,
  route: 'copyableSetup',
};

const info: DatabaseInfo = {
  database_path: '/db.sqlite',
  file_size_bytes: 1,
  last_modified: '2026-12-09T00:00:00.000Z',
  mcp_config_json: 'GENERIC',
  mcp_other_snippet: 'OTHER',
  mcp_codex_snippet: 'CODEX',
  mcp_claude_desktop_snippet: 'DESKTOP',
  mcp_skill_install_command: 'INSTALL',
};

const cases = [
  {
    label: 'Other',
    entry: other,
    kind: 'other',
    snippet: 'OTHER',
    watched: 'other-assistant',
  },
  {
    label: 'Manual codex-cli (ChatGPT)',
    entry: named('codex-cli', 'chatgpt-desktop'),
    kind: 'codex',
    snippet: 'CODEX',
    watched: 'codex-cli',
  },
  {
    label: 'Manual claude-desktop',
    entry: named('claude-desktop'),
    kind: 'claudeDesktop',
    snippet: 'DESKTOP',
    watched: 'claude-desktop',
  },
  {
    label: 'an unknown named host',
    entry: named('cursor'),
    kind: 'named',
    snippet: null,
    watched: null,
  },
] as const;

/** Reads a dotted key from the en catalog. */
function lookup(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      en
    );
}

describe('copyableSetupContent (Story 92.6)', () => {
  describe.each(cases)('$label', ({ entry, kind, snippet, watched }) => {
    it('watches its own host grant (Story 92.7)', () => {
      expect(copyableSetupHostId(entry)).toBe(watched);
    });

    it('ready: its configuration and the install command', () => {
      const content = copyableSetupContent(entry, info);
      expect(copyableSetupKind(entry)).toBe(kind);
      expect(content.kind).toBe(kind);
      expect(content.configSnippet).toBe(snippet);
      expect(content.installCommand).toBe('INSTALL');
      expect(content.refused).toBeNull();
    });

    it('refused: no snippet, no command, the reason', () => {
      const content = copyableSetupContent(entry, {
        ...info,
        mcp_snippets_refused: 'translocated',
      });
      expect(content.configSnippet).toBeNull();
      expect(content.installCommand).toBeNull();
      expect(content.refused).toBe('translocated');
    });

    it('missing fields or unknown info: nothing to copy, steps still listed', () => {
      const missing = copyableSetupContent(entry, {
        database_path: '/db.sqlite',
        file_size_bytes: 1,
        last_modified: '',
      });
      expect(missing.configSnippet).toBeNull();
      expect(missing.installCommand).toBeNull();
      const unknown = copyableSetupContent(entry, null);
      expect(unknown.configSnippet).toBeNull();
      expect(unknown.refused).toBeNull();
      expect(unknown.steps.length).toBeGreaterThan(0);
    });

    it('every key it names exists in en, with unique step ids', () => {
      const content = copyableSetupContent(entry, info);
      const keys = [
        content.configTitleKey,
        content.configHintKey,
        ...content.steps.map((step) => step.key),
      ];
      for (const key of keys) expect(typeof lookup(key)).toBe('string');
      const ids = content.steps.map((step) => step.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  it('Other never shows the generic host-less snippet (DW-1030)', () => {
    const content = copyableSetupContent(other, {
      ...info,
      mcp_other_snippet: undefined,
    });
    expect(content.configSnippet).toBeNull();
  });

  it("Other's steps name Cursor and LM Studio", () => {
    const text = copyableSetupContent(other, info)
      .steps.map((step) => lookup(step.key))
      .join(' ');
    expect(text).toContain('Cursor');
    expect(text).toContain('LM Studio');
  });
});
