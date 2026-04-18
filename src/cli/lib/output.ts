// SPDX-License-Identifier: EUPL-1.2

export type Mode = 'standalone' | 'connected';

export enum ErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  ENTITY_NOT_FOUND = 'ENTITY_NOT_FOUND',
  DUPLICATE_DETECTED = 'DUPLICATE_DETECTED',
  DB_UNAVAILABLE = 'DB_UNAVAILABLE',
  DB_LOCKED = 'DB_LOCKED',
  APP_UNREACHABLE = 'APP_UNREACHABLE',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

const USER_ERRORS = new Set([
  ErrorCode.VALIDATION_ERROR,
  ErrorCode.ENTITY_NOT_FOUND,
  ErrorCode.DUPLICATE_DETECTED,
]);

export interface SuccessResponse {
  ok: true;
  mode: Mode;
  data: unknown;
}

export interface ErrorResponse {
  ok: false;
  error: { code: string; message: string };
  data?: unknown;
}

export function successEnvelope(data: unknown, mode: Mode): SuccessResponse {
  return { ok: true, mode, data };
}

export function errorEnvelope(
  code: ErrorCode,
  message: string,
  duplicates?: unknown[]
): ErrorResponse {
  const response: ErrorResponse = {
    ok: false,
    error: { code, message },
  };
  if (duplicates) {
    response.data = { duplicates };
  }
  return response;
}

export function exitCodeForError(code: ErrorCode): number {
  return USER_ERRORS.has(code) ? 1 : 2;
}

/** Write JSON to stdout and exit with given code. */
export function writeAndExit(
  response: SuccessResponse | ErrorResponse,
  exitCode: number
): never {
  process.stdout.write(JSON.stringify(response) + '\n');
  process.exit(exitCode);
}
