// SPDX-License-Identifier: EUPL-1.2
import { SECURITY_LIMITS } from './limits';
import { fieldZod } from './internal/zod';
import type { Field, FieldOptions, FieldResult } from './types';
import { empty, failOne, ok } from './types';

export interface FileMeta {
  name: string;
  size: number;
  type: string;
  extension: string;
}

export interface FileFieldOptions {
  maxBytes?: number;
  allowedExtensions?: readonly string[];
  allowedMimeTypes?: readonly string[];
}

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.pif',
  '.scr',
  '.vbs',
  '.js',
  '.jar',
  '.ps1',
  '.sh',
]);

const RESERVED_FILENAME_CHARS = new Set([
  '<',
  '>',
  ':',
  '"',
  '/',
  '\\',
  '|',
  '?',
  '*',
]);

function hasInvalidFilenameChars(name: string): boolean {
  for (const ch of name) {
    const code = ch.charCodeAt(0);
    if (code < 0x20) return true;
    if (RESERVED_FILENAME_CHARS.has(ch)) return true;
  }
  return false;
}

interface FileInput {
  name?: unknown;
  size?: unknown;
  type?: unknown;
}

function isFileInput(input: unknown): input is FileInput {
  return typeof input === 'object' && input !== null;
}

function extractExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

function checkName(
  name: unknown,
  requiredOpt: boolean
): FieldResult<FileMeta> | null {
  if (typeof name !== 'string' || name.length === 0) {
    return requiredOpt
      ? failOne('format', 'File name is required')
      : empty<FileMeta>();
  }
  if (name.length > SECURITY_LIMITS.MAX_FILENAME_LENGTH) {
    return failOne(
      'length',
      `File name exceeds maximum length of ${SECURITY_LIMITS.MAX_FILENAME_LENGTH} characters`
    );
  }
  if (hasInvalidFilenameChars(name)) {
    return failOne('unsafe', 'File name contains invalid characters');
  }
  return null;
}

function checkSize(
  size: unknown,
  maxBytes: number
): FieldResult<FileMeta> | null {
  if (typeof size !== 'number' || size < 0 || !Number.isFinite(size)) {
    return failOne('format', 'File size must be a non-negative number');
  }
  if (size > maxBytes) {
    return failOne('length', `File exceeds maximum size of ${maxBytes} bytes`);
  }
  return null;
}

function checkExtension(
  extension: string,
  allowed: Set<string> | null
): FieldResult<FileMeta> | null {
  if (DANGEROUS_EXTENSIONS.has(extension)) {
    return failOne('unsafe', `File extension ${extension} is not allowed`);
  }
  if (allowed && !allowed.has(extension)) {
    return failOne(
      'unsupported',
      `File extension ${extension || '(none)'} is not in the allowed list`
    );
  }
  return null;
}

function checkMimeType(
  mimeType: string,
  allowed: Set<string> | null
): FieldResult<FileMeta> | null {
  if (allowed && !allowed.has(mimeType)) {
    return failOne(
      'unsupported',
      `MIME type ${mimeType || '(none)'} is not in the allowed list`
    );
  }
  return null;
}

export function makeFile(opts: FileFieldOptions = {}): Field<FileMeta> {
  const maxBytes = opts.maxBytes ?? SECURITY_LIMITS.MAX_FILE_SIZE;
  const allowedExtensions = opts.allowedExtensions
    ? new Set(opts.allowedExtensions.map((e) => e.toLowerCase()))
    : null;
  const allowedMimeTypes = opts.allowedMimeTypes
    ? new Set(opts.allowedMimeTypes)
    : null;

  function check(
    input: unknown,
    callOpts: FieldOptions
  ): FieldResult<FileMeta> {
    if (!isFileInput(input)) {
      return callOpts.required
        ? failOne('required', 'File is required')
        : empty<FileMeta>();
    }

    const { name, size, type } = input;

    const nameError = checkName(name, callOpts.required);
    if (nameError) return nameError;

    const sizeError = checkSize(size, maxBytes);
    if (sizeError) return sizeError;

    const safeName = name as string;
    const extension = extractExtension(safeName);

    const extError = checkExtension(extension, allowedExtensions);
    if (extError) return extError;

    const mimeType = typeof type === 'string' ? type : '';
    const mimeError = checkMimeType(mimeType, allowedMimeTypes);
    if (mimeError) return mimeError;

    return ok({
      name: safeName,
      size: size as number,
      type: mimeType,
      extension,
    });
  }

  let cachedZod: ReturnType<typeof fieldZod<FileMeta>> | null = null;

  return {
    check,
    get zod() {
      cachedZod ??= fieldZod(check);
      return cachedZod;
    },
  };
}

export const File = makeFile();
