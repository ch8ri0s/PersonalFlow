// SPDX-License-Identifier: EUPL-1.2

import type { ZodType } from 'zod/v4';

const GLOBAL_FLAGS = new Set([
  'verbose',
  'help',
  'standalone',
  'force',
  'data',
]);

/** Extract named flags from argv into a flat object. Skips global flags. */
/* eslint-disable security/detect-object-injection */
export function mergeFlags(argv: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2).replace(/-/g, '_');
    if (GLOBAL_FLAGS.has(key)) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      result[key] = value;
      i++; // skip value
    }
  }
  return result;
}
/* eslint-enable security/detect-object-injection */

/** Read all stdin synchronously (returns undefined if stdin is a TTY). */
export function readStdin(): string | undefined {
  if (process.stdin.isTTY) return undefined;
  try {
    const chunks: Buffer[] = [];
    const fd = require('node:fs').openSync('/dev/stdin', 'r');
    const buf = Buffer.alloc(65536);
    let bytesRead: number;
    while (
      (bytesRead = require('node:fs').readSync(fd, buf, 0, buf.length, null)) >
      0
    ) {
      chunks.push(buf.subarray(0, bytesRead));
    }
    require('node:fs').closeSync(fd);
    const text = Buffer.concat(chunks).toString('utf-8').trim();
    return text || undefined;
  } catch {
    return undefined;
  }
}

interface ParseInputOptions {
  dataFlag: string | undefined;
  stdinData: string | undefined;
  flagArgs: string[];
  schema: ZodType;
}

interface ParseSuccess<T = unknown> {
  success: true;
  data: T;
}

interface ParseFailure {
  success: false;
  error: string;
}

export type ParseResult<T = unknown> = ParseSuccess<T> | ParseFailure;

/** Parse and validate input from --data, stdin, or named flags. */
export function parseInput<T>(options: ParseInputOptions): ParseResult<T> {
  const { dataFlag, stdinData, flagArgs, schema } = options;

  let raw: unknown;

  // Priority: --data > stdin > named flags
  if (dataFlag !== undefined) {
    try {
      raw = JSON.parse(dataFlag);
    } catch {
      return { success: false, error: 'Invalid JSON in --data flag' };
    }
  } else if (stdinData !== undefined) {
    try {
      raw = JSON.parse(stdinData);
    } catch {
      return { success: false, error: 'Invalid JSON on stdin' };
    }
  } else {
    raw = mergeFlags(flagArgs);
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue: any) => `${issue.path.join('.')}: ${issue.message}`
    );
    return { success: false, error: issues.join('; ') };
  }

  return { success: true, data: result.data as T };
}
