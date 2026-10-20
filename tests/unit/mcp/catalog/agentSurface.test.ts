// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared agent-surface identifiers (AR-29) and the headless projection onto
 * `AgentSurfaceServices` (D1).
 */
import { describe, it, expect, vi } from 'vitest';

import {
  AGENT_ERROR_CODES,
  ASSISTANT_HOST_IDS,
  RESERVED_ASSISTANT_HOST_IDS,
  agentError,
  isAssistantHostId,
} from '../../../../src/shared/agentSurface';
import { agentSurfaceFromHeadless } from '../../../../src/mcp/types';

describe('AssistantHostId', () => {
  it('is the closed set of supported hosts plus the reserved legacy grant', () => {
    expect([...ASSISTANT_HOST_IDS]).toEqual([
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
    expect(RESERVED_ASSISTANT_HOST_IDS).toEqual(['legacy-unnamed']);
  });

  it('recognizes only listed ids', () => {
    expect(isAssistantHostId('cursor')).toBe(true);
    expect(isAssistantHostId('Cursor')).toBe(false);
    expect(isAssistantHostId('vscode')).toBe(false);
    expect(isAssistantHostId(undefined)).toBe(false);
  });
});

describe('agent error codes', () => {
  it('defines every typed code once', () => {
    expect([...AGENT_ERROR_CODES]).toEqual([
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
  });

  it('agentError builds an error tool result carrying the code twice', () => {
    expect(agentError('TOOL_OFF', 'add-note is off')).toEqual({
      content: [{ type: 'text', text: 'TOOL_OFF: add-note is off' }],
      isError: true,
      structuredContent: {
        error: { code: 'TOOL_OFF', message: 'add-note is off' },
      },
    });
  });
});

describe('agentSurfaceFromHeadless', () => {
  it('projects services and the transitional legacyDataAccess, lazily', () => {
    const interactionRepo = { recordInteraction: vi.fn() };
    const container: any = {
      db: { name: 'db' },
      repositoryManager: {
        getContactInteractionRepository: vi.fn(() => interactionRepo),
      },
      transactionManager: {},
      entityMergeService: {},
      entityService: { e: 1 },
      relationshipService: { r: 1 },
      searchService: { s: 1 },
      noteFileService: { n: 1 },
      duplicateDetectionService: { d: 1 },
      contactWorkflowService: { w: 1 },
      contactRelationService: { c: 1 },
      settingsService: {},
      auditLogService: {},
      aiSuggestionRepository: { a: 1 },
      insightsService: undefined,
    };

    const surface = agentSurfaceFromHeadless(container);

    expect(Object.keys(surface).sort()).toEqual([
      'contactRelationService',
      'contactWorkflowService',
      'duplicateDetectionService',
      'entityService',
      'insightsService',
      'legacyDataAccess',
      'noteFileService',
      'relationshipService',
      'searchService',
    ]);
    expect(surface.entityService).toBe(container.entityService);
    expect(
      container.repositoryManager.getContactInteractionRepository
    ).not.toHaveBeenCalled();
    expect(surface.legacyDataAccess.contactInteractionRepository).toBe(
      interactionRepo
    );
    expect(surface.legacyDataAccess.db).toBe(container.db);
    expect(surface.legacyDataAccess.aiSuggestionRepository).toBe(
      container.aiSuggestionRepository
    );
  });
});
