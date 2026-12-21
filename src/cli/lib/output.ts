// SPDX-License-Identifier: EUPL-1.2

import {
  isAgentErrorCode,
  type AgentErrorCode,
} from '../../shared/agentSurface/agentSurfaceTypes';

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
  code: ErrorCode | AgentErrorCode,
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

/**
 * Exit 1 for a caller-side outcome — bad input, not found, duplicates, or a
 * typed agent refusal (`MCP_DISABLED`, `HOST_NOT_ENABLED`, `TOOL_OFF`, …);
 * exit 2 for an internal failure.
 */
export function exitCodeForError(code: string): number {
  return USER_ERRORS.has(code as ErrorCode) || isAgentErrorCode(code) ? 1 : 2;
}

/** Write JSON to stdout and exit with given code. */
export function writeAndExit(
  response: SuccessResponse | ErrorResponse,
  exitCode: number
): never {
  process.stdout.write(JSON.stringify(response) + '\n');
  process.exit(exitCode);
}
