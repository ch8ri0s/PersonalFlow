// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  sqliteToBool,
  boolToSqlite,
} from '../../../src/utils/sqliteBooleans';

describe('sqliteToBool', () => {
  it('returns true for SQLite 1', () => {
    expect(sqliteToBool(1)).toBe(true);
  });

  it('returns false for SQLite 0', () => {
    expect(sqliteToBool(0)).toBe(false);
  });

  it('returns false for null', () => {
    expect(sqliteToBool(null)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(sqliteToBool(undefined)).toBe(false);
  });

  it('returns true for boolean true', () => {
    expect(sqliteToBool(true)).toBe(true);
  });

  it('returns false for boolean false', () => {
    expect(sqliteToBool(false)).toBe(false);
  });
});

describe('boolToSqlite', () => {
  it('returns 1 for boolean true', () => {
    expect(boolToSqlite(true)).toBe(1);
  });

  it('returns 0 for boolean false', () => {
    expect(boolToSqlite(false)).toBe(0);
  });

  it('returns 0 for null', () => {
    expect(boolToSqlite(null)).toBe(0);
  });

  it('returns 0 for undefined', () => {
    expect(boolToSqlite(undefined)).toBe(0);
  });

  it('returns 1 for SQLite 1', () => {
    expect(boolToSqlite(1)).toBe(1);
  });

  it('returns 0 for SQLite 0', () => {
    expect(boolToSqlite(0)).toBe(0);
  });

  it('returns 1 for any truthy value', () => {
    expect(boolToSqlite('yes')).toBe(1);
    expect(boolToSqlite({})).toBe(1);
  });

  it('returns 0 for any falsy value', () => {
    expect(boolToSqlite('')).toBe(0);
    expect(boolToSqlite(NaN)).toBe(0);
  });

  it('return type narrows to literal 0 | 1 (compile-time check)', () => {
    const v: 0 | 1 = boolToSqlite(true);
    expect(v).toBe(1);
  });
});
