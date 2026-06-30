// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  classifyHandle,
  deriveName,
  PLACEHOLDER_LAST_NAME,
} from '../../../../src/plugins/imessage/services/handleClassifier';

describe('classifyHandle', () => {
  it('classifies a valid US phone number to E.164', () => {
    const result = classifyHandle('+1 (415) 555-1234');
    expect(result.kind).toBe('phone');
    expect(result.normalized).toBe('+14155551234');
    expect(result.valid).toBe(true);
  });

  it('classifies and lowercases an email handle', () => {
    const result = classifyHandle('Jane.Doe@ICLOUD.com');
    expect(result.kind).toBe('email');
    expect(result.normalized).toBe('jane.doe@icloud.com');
    expect(result.valid).toBe(true);
  });

  it('flags a malformed email as invalid but still email-kinded', () => {
    const result = classifyHandle('not-an-email@');
    expect(result.kind).toBe('email');
    expect(result.valid).toBe(false);
  });

  it('falls back to raw value for an unparseable phone', () => {
    const result = classifyHandle('12345');
    expect(result.kind).toBe('phone');
    expect(result.valid).toBe(false);
    expect(result.normalized).toBe('12345');
  });
});

describe('deriveName', () => {
  it('splits a dotted email local part into first/last', () => {
    const name = deriveName(classifyHandle('jane.doe@icloud.com'));
    expect(name.first_name).toBe('Jane');
    expect(name.last_name).toBe('Doe');
  });

  it('uses a placeholder surname for a single-token email', () => {
    const name = deriveName(classifyHandle('jane@icloud.com'));
    expect(name.first_name).toBe('Jane');
    expect(name.last_name).toBe(PLACEHOLDER_LAST_NAME);
  });

  it('uses the number as the first name with a placeholder surname for phones', () => {
    const classified = classifyHandle('+14155551234');
    const name = deriveName(classified);
    expect(name.first_name).toBe('+14155551234');
    expect(name.last_name).toBe(PLACEHOLDER_LAST_NAME);
  });

  it('always yields non-empty first and last names (workflow requires both)', () => {
    for (const raw of ['a@b.com', 'x_y_z@b.com', '+14155551234', '12345']) {
      const name = deriveName(classifyHandle(raw));
      expect(name.first_name.length).toBeGreaterThan(0);
      expect(name.last_name.length).toBeGreaterThan(0);
    }
  });
});
