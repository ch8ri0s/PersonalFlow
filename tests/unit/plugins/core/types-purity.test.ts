// SPDX-License-Identifier: EUPL-1.2
import { beforeAll, describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const TYPES_FILE = path.resolve(
  __dirname,
  '../../../../src/plugins/core/types.ts'
);

describe('src/plugins/core/types.ts purity', () => {
  let content: string;

  beforeAll(() => {
    content = fs.readFileSync(TYPES_FILE, 'utf-8');
  });

  it('contains zero implementation imports (only import type allowed)', () => {
    const lines = content.split('\n');
    const importLines = lines.filter(
      (line) => /^\s*import\s/.test(line) && !/^\s*import\s+type\s/.test(line)
    );
    expect(importLines).toEqual([]);
  });

  // A value re-export (`export { X } from …`, `export * from …`) is a runtime
  // import in disguise. outlook-boundary.test.ts trusts everything under
  // src/plugins/core, so one would carry src/services code into a
  // strict-boundary plugin unnoticed. `export type { … } from` stays allowed.
  it('contains no value re-exports (only export type … from allowed)', () => {
    const reExports =
      content.match(
        /^\s*export\s+(?:\*[^;]*?|\{[^}]*\})\s*from\s*['"][^'"]+['"]/gm
      ) ?? [];
    const valueReExports = reExports.filter((statement) => {
      const specifiers = /\{([^}]*)\}/.exec(statement);
      if (!specifiers) return true; // `export * from` re-exports values
      return specifiers[1]
        .split(',')
        .map((specifier) => specifier.trim())
        .some(
          (specifier) => specifier !== '' && !specifier.startsWith('type ')
        );
    });
    expect(valueReExports).toEqual([]);
  });

  it('contains no class, function, const, let, or var declarations', () => {
    const lines = content.split('\n');
    const declarationLines = lines.filter((line) => {
      const trimmed = line.trim();
      // Skip comments and empty lines
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed === '')
        return false;
      // Check for implementation declarations
      return /^(export\s+)?(class|function|const|let|var)\s/.test(trimmed);
    });
    expect(declarationLines).toEqual([]);
  });

  it('contains no eslint-disable comments', () => {
    expect(content).not.toMatch(/eslint-disable/);
  });

  it('exports Plugin, PluginContext, PluginStatus, and PluginSettingsAccessor', () => {
    expect(content).toMatch(/export\s+(interface|type)\s+Plugin\b/);
    expect(content).toMatch(/export\s+(interface|type)\s+PluginContext/);
    expect(content).toMatch(/export\s+(interface|type)\s+PluginStatus/);
    expect(content).toMatch(
      /export\s+(interface|type)\s+PluginSettingsAccessor/
    );
  });
});
