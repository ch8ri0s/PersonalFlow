import { describe, it, expect } from 'vitest';
import {
  successEnvelope,
  errorEnvelope,
  exitCodeForError,
  ErrorCode,
} from '../../../src/cli/lib/output';

describe('output', () => {
  describe('successEnvelope', () => {
    it('wraps data with ok:true and mode', () => {
      const result = successEnvelope({ id: '123' }, 'standalone');
      expect(result).toEqual({
        ok: true,
        mode: 'standalone',
        data: { id: '123' },
      });
    });

    it('includes connected mode', () => {
      const result = successEnvelope({ id: '123' }, 'connected');
      expect(result).toEqual({
        ok: true,
        mode: 'connected',
        data: { id: '123' },
      });
    });
  });

  describe('errorEnvelope', () => {
    it('wraps error with ok:false and code', () => {
      const result = errorEnvelope(
        ErrorCode.ENTITY_NOT_FOUND,
        'No entity abc123'
      );
      expect(result).toEqual({
        ok: false,
        error: { code: 'ENTITY_NOT_FOUND', message: 'No entity abc123' },
      });
    });

    it('includes data when provided (e.g. duplicates)', () => {
      const dupes = [{ id: '1', score: 0.95 }];
      const result = errorEnvelope(
        ErrorCode.DUPLICATE_DETECTED,
        'Duplicates found',
        dupes
      );
      expect(result).toEqual({
        ok: false,
        error: { code: 'DUPLICATE_DETECTED', message: 'Duplicates found' },
        data: { duplicates: [{ id: '1', score: 0.95 }] },
      });
    });
  });

  describe('exitCodeForError', () => {
    it('returns 1 for user errors', () => {
      expect(exitCodeForError(ErrorCode.VALIDATION_ERROR)).toBe(1);
      expect(exitCodeForError(ErrorCode.ENTITY_NOT_FOUND)).toBe(1);
      expect(exitCodeForError(ErrorCode.DUPLICATE_DETECTED)).toBe(1);
    });

    it('returns 2 for system errors', () => {
      expect(exitCodeForError(ErrorCode.DB_UNAVAILABLE)).toBe(2);
      expect(exitCodeForError(ErrorCode.DB_LOCKED)).toBe(2);
      expect(exitCodeForError(ErrorCode.APP_UNREACHABLE)).toBe(2);
      expect(exitCodeForError(ErrorCode.INTERNAL_ERROR)).toBe(2);
    });
  });
});
