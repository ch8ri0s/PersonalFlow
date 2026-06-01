// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { findEntityInterfaces } from './_helpers/scanEntityCasts';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as typeof import('node:fs');

const SRC_DIR = join(__dirname, '../../../src');

describe('Architecture: Entity type is canonical', () => {
  it('declares exactly one `export interface Entity` in src/', () => {
    const found = findEntityInterfaces(SRC_DIR);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('src/types/kg/entity.types.ts');
  });

  it('IEntityRepository.ts exports the 5 non-Entity symbols and not Entity', () => {
    const src = fs.readFileSync(
      join(
        __dirname,
        '../../../src/repositories/interfaces/IEntityRepository.ts'
      ),
      'utf8'
    );
    expect(src).toMatch(/export interface EntityData\b/);
    expect(src).toMatch(/export interface EntitySearchOptions\b/);
    expect(src).toMatch(/export interface EntityCreateData\b/);
    expect(src).toMatch(/export interface EntityUpdateData\b/);
    expect(src).toMatch(/export interface IEntityRepository\b/);
    expect(src).not.toMatch(/^export interface Entity\b/m);
  });
});
