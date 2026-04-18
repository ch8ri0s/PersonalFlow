// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { validateFileUpload } from '../../../../src/utils/validation/fileValidation';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

function makeFile(name: string, size: number, type?: string) {
  return { name, size, type };
}

describe('validateFileUpload', () => {
  it('accepts a valid CSV file', () => {
    const result = validateFileUpload(
      makeFile('contacts.csv', 1024, 'text/csv')
    );
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('accepts a .vcf file', () => {
    const result = validateFileUpload(
      makeFile('contact.vcf', 512, 'text/vcard')
    );
    expect(result.isValid).toBe(true);
  });

  it('accepts a .json file', () => {
    const result = validateFileUpload(
      makeFile('data.json', 2048, 'application/json')
    );
    expect(result.isValid).toBe(true);
  });

  it('accepts a .pdf file', () => {
    const result = validateFileUpload(
      makeFile('document.pdf', 4096, 'application/pdf')
    );
    expect(result.isValid).toBe(true);
  });

  it('blocks .exe extension', () => {
    const result = validateFileUpload(makeFile('malware.exe', 1024));
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.includes('exe'))).toBe(true);
  });

  it('blocks .bat extension', () => {
    const result = validateFileUpload(makeFile('script.bat', 512));
    expect(result.isValid).toBe(false);
  });

  it('blocks .sh extension', () => {
    const result = validateFileUpload(makeFile('run.sh', 256));
    expect(result.isValid).toBe(false);
  });

  it('blocks .php extension', () => {
    const result = validateFileUpload(makeFile('index.php', 1024));
    expect(result.isValid).toBe(false);
  });

  it('blocks empty file (size 0)', () => {
    const result = validateFileUpload(makeFile('empty.csv', 0, 'text/csv'));
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes('empty'))).toBe(
      true
    );
  });

  it('blocks file exceeding 10MB', () => {
    const result = validateFileUpload(
      makeFile('big.csv', MAX_FILE_SIZE + 1, 'text/csv')
    );
    expect(result.isValid).toBe(false);
    expect(
      result.errors.some(
        (e) =>
          e.toLowerCase().includes('size') || e.toLowerCase().includes('exceed')
      )
    ).toBe(true);
  });

  it('accepts file exactly at the 10MB limit', () => {
    const result = validateFileUpload(
      makeFile('ok.csv', MAX_FILE_SIZE, 'text/csv')
    );
    expect(result.isValid).toBe(true);
  });

  it('blocks directory traversal in filename', () => {
    const result = validateFileUpload(makeFile('../../../etc/passwd', 100));
    expect(result.isValid).toBe(false);
    expect(
      result.errors.some(
        (e) =>
          e.toLowerCase().includes('traversal') ||
          e.toLowerCase().includes('directory')
      )
    ).toBe(true);
  });

  it('adds a warning for unknown MIME type', () => {
    const result = validateFileUpload(
      makeFile('data.csv', 1024, 'application/x-unknown')
    );
    expect(
      result.warnings.some(
        (w) =>
          w.toLowerCase().includes('mime') ||
          w.toLowerCase().includes('not be supported')
      )
    ).toBe(true);
  });

  it('provides fileInfo on successful validation', () => {
    const result = validateFileUpload(
      makeFile('contacts.csv', 1024, 'text/csv')
    );
    expect(result.fileInfo).toBeDefined();
    expect(result.fileInfo?.name).toBe('contacts.csv');
    expect(result.fileInfo?.extension).toBe('csv');
    expect(result.fileInfo?.isSecure).toBe(true);
  });

  it('returns isValid false when no file is provided', () => {
    const result = validateFileUpload(null as any);
    expect(result.isValid).toBe(false);
  });
});
