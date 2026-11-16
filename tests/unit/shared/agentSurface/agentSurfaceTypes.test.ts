// SPDX-License-Identifier: EUPL-1.2
/** Shared agent-surface vocabulary (Story 69.3). */
import { describe, it, expect } from 'vitest';

import {
  AGENT_ERROR_CODES,
  ASSISTANT_HOST_IDS,
  LEGACY_UNNAMED_HOST_ID,
  agentErrorResult,
  isAgentErrorCode,
  isAssistantHostId,
  readAgentErrorCode,
} from '../../../../src/shared/agentSurface/agentSurfaceTypes';

describe('agent surface types', () => {
  it('closes the host id union, with legacy-unnamed reserved', () => {
    expect(ASSISTANT_HOST_IDS).toEqual([
      'claude-desktop',
      'claude-code',
      'codex-cli',
      'chatgpt-desktop',
      'cursor',
      'goose',
      'hermes',
      'lm-studio',
      'anythingllm',
      'legacy-unnamed',
    ]);
    expect(LEGACY_UNNAMED_HOST_ID).toBe('legacy-unnamed');
    expect(isAssistantHostId('cursor')).toBe(true);
    expect(isAssistantHostId('vscode')).toBe(false);
    expect(isAssistantHostId(42)).toBe(false);
  });

  it('defines the nine typed codes plus INVALID_INPUT', () => {
    expect(AGENT_ERROR_CODES).toEqual([
      'LEDGER_NOT_RUNNING',
      'MCP_DISABLED',
      'HOST_NOT_ENABLED',
      'CONSENT_REVOKED',
      'TOOL_OFF',
      'NOT_AVAILABLE_TO_HOSTS',
      'RATE_LIMITED',
      'PROTOCOL_MISMATCH',
      'TIMEOUT',
      'INVALID_INPUT',
    ]);
    expect(isAgentErrorCode('TOOL_OFF')).toBe(true);
    expect(isAgentErrorCode('NOPE')).toBe(false);
  });

  it('builds a typed error result that round-trips its code', () => {
    const result = agentErrorResult('TOOL_OFF', 'Read access is off');

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toEqual({
      error: { code: 'TOOL_OFF', message: 'Read access is off' },
    });
    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
  });

  it('reads no code from a success or an untyped error', () => {
    expect(readAgentErrorCode(null)).toBeNull();
    expect(
      readAgentErrorCode({ content: [{ type: 'text', text: '{}' }] })
    ).toBeNull();
    expect(
      readAgentErrorCode({
        isError: true,
        content: [{ type: 'text', text: 'plain message' }],
      })
    ).toBeNull();
    expect(
      readAgentErrorCode({
        isError: true,
        content: [
          { type: 'text', text: '{"error":{"code":"MADE_UP","message":"x"}}' },
        ],
      })
    ).toBeNull();
    expect(readAgentErrorCode({ isError: true, content: [] })).toBeNull();
  });
});
