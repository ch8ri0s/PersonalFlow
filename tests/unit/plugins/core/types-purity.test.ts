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

  it('exports IConnectorPlugin, IPluginContext, ConnectorResult, PluginStatus, and PluginSettingsAccessor', () => {
    expect(content).toMatch(/export\s+(interface|type)\s+IConnectorPlugin/);
    expect(content).toMatch(/export\s+(interface|type)\s+IPluginContext/);
    expect(content).toMatch(/export\s+(interface|type)\s+ConnectorResult/);
    expect(content).toMatch(/export\s+(interface|type)\s+PluginStatus/);
    expect(content).toMatch(
      /export\s+(interface|type)\s+PluginSettingsAccessor/
    );
  });
});
