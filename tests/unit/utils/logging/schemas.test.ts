// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for logging schemas (pure Zod — no mocks needed)
 */

import { describe, it, expect } from 'vitest';
import {
  LogContextBuilder,
  validateLogEntry,
  safeValidateLogEntry,
} from '../../../../src/utils/logging/schemas';

const VALID_ISO = new Date().toISOString();

describe('LogContextBuilder', () => {
  it('should build a valid BaseLogContext via fluent chain', () => {
    const ctx = new LogContextBuilder()
      .withCorrelationId('c1')
      .withRequestId('r1')
      .withUserId('u1')
      .withSource('test-source')
      .withTimestamp(VALID_ISO)
      .build();

    expect(ctx.correlationId).toBe('c1');
    expect(ctx.requestId).toBe('r1');
    expect(ctx.userId).toBe('u1');
    expect(ctx.source).toBe('test-source');
    expect(ctx.timestamp).toBe(VALID_ISO);
  });

  it('should allow optional fields (environment, version) to be absent', () => {
    const ctx = new LogContextBuilder()
      .withCorrelationId('c2')
      .withRequestId('r2')
      .withSource('src')
      .withTimestamp(VALID_ISO)
      .build();

    expect(ctx.correlationId).toBe('c2');
    expect(ctx.environment).toBeUndefined();
    expect(ctx.version).toBeUndefined();
  });

  it('should include optional fields when set', () => {
    const ctx = new LogContextBuilder()
      .withCorrelationId('c3')
      .withRequestId('r3')
      .withSource('src')
      .withTimestamp(VALID_ISO)
      .withEnvironment('test')
      .withVersion('1.2.3')
      .build();

    expect(ctx.environment).toBe('test');
    expect(ctx.version).toBe('1.2.3');
  });

  it('should throw when required field (correlationId) is missing', () => {
    const builder = new LogContextBuilder()
      .withRequestId('r1')
      .withSource('src')
      .withTimestamp(VALID_ISO);

    // correlationId is required by BaseLogContextSchema
    expect(() => builder.build()).toThrow();
  });

  it('should throw when required field (requestId) is missing', () => {
    const builder = new LogContextBuilder()
      .withCorrelationId('c1')
      .withSource('src')
      .withTimestamp(VALID_ISO);

    expect(() => builder.build()).toThrow();
  });

  it('should throw when required field (source) is missing', () => {
    const builder = new LogContextBuilder()
      .withCorrelationId('c1')
      .withRequestId('r1')
      .withTimestamp(VALID_ISO);

    expect(() => builder.build()).toThrow();
  });

  it('should throw when timestamp is not a valid ISO datetime', () => {
    const builder = new LogContextBuilder()
      .withCorrelationId('c1')
      .withRequestId('r1')
      .withSource('src')
      .withTimestamp('not-a-date');

    expect(() => builder.build()).toThrow();
  });
});

describe('safeValidateLogEntry', () => {
  const makeValidEntry = () => ({
    level: 'info',
    message: 'Test message',
    context: {
      correlationId: 'c1',
      requestId: 'r1',
      source: 'test',
      timestamp: VALID_ISO,
    },
  });

  it('should return parsed entry for a valid log entry', () => {
    const result = safeValidateLogEntry(makeValidEntry());

    expect(result).not.toBeNull();
    expect(result!.level).toBe('info');
    expect(result!.message).toBe('Test message');
  });

  it('should return null for an invalid log entry', () => {
    const result = safeValidateLogEntry({ invalid: true });
    expect(result).toBeNull();
  });

  it('should return null when level is not a valid LogLevel', () => {
    const result = safeValidateLogEntry({
      ...makeValidEntry(),
      level: 'verbose',
    });
    expect(result).toBeNull();
  });

  it('should return null when context is missing required fields', () => {
    const result = safeValidateLogEntry({
      level: 'info',
      message: 'msg',
      context: { correlationId: 'c1' }, // missing requestId, source, timestamp
    });
    expect(result).toBeNull();
  });

  it('should accept all valid log levels', () => {
    const levels = [
      'fatal',
      'error',
      'warn',
      'info',
      'debug',
      'trace',
    ] as const;
    for (const level of levels) {
      const result = safeValidateLogEntry({ ...makeValidEntry(), level });
      expect(result).not.toBeNull();
    }
  });
});

describe('validateLogEntry', () => {
  it('should return parsed entry for a valid entry', () => {
    const entry = {
      level: 'warn',
      message: 'Warning',
      context: {
        correlationId: 'c1',
        requestId: 'r1',
        source: 'test',
        timestamp: VALID_ISO,
      },
    };

    const result = validateLogEntry(entry);
    expect(result.level).toBe('warn');
    expect(result.message).toBe('Warning');
  });

  it('should throw ZodError for an invalid entry', () => {
    expect(() => validateLogEntry({ invalid: true })).toThrow();
  });

  it('should throw when message is missing', () => {
    expect(() =>
      validateLogEntry({
        level: 'info',
        context: {
          correlationId: 'c1',
          requestId: 'r1',
          source: 'src',
          timestamp: VALID_ISO,
        },
      })
    ).toThrow();
  });

  it('should accept optional raw field', () => {
    const entry = {
      level: 'info',
      message: 'msg',
      context: {
        correlationId: 'c1',
        requestId: 'r1',
        source: 'src',
        timestamp: VALID_ISO,
      },
      raw: { legacyField: 'value' },
    };

    const result = validateLogEntry(entry);
    expect(result.raw).toEqual({ legacyField: 'value' });
  });
});
