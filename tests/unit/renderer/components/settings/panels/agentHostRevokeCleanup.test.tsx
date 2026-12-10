// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.8: a revoke result becomes cleanup lines (removed / by hand /
 * leftover), and the notice words them with Try again on a leftover.
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import {
  AgentHostRevokeCleanup,
  hasWriterEntry,
  revokeCleanupLines,
} from '../../../../../../src/renderer/src/components/settings/panels/agentHostRevokeCleanup';
import type { AssistantRevokeResult } from '../../../../../../src/renderer/src/ipc/operations';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';

const cleanup = en.settings.integrations.mcp.hosts.cleanup;
const PATH = '/Users/u/.codex/config.toml';
const SKILLS = '/Users/u/.agents/skills';

function result(
  removal: AssistantRevokeResult['removal']
): AssistantRevokeResult {
  return { consent: { status: 'revoked', outcome: 'revoked' }, removal };
}

function removal(
  server: unknown,
  skills: unknown = { status: 'absent', path: SKILLS }
): AssistantRevokeResult {
  return result({ host_id: 'codex-cli', server, skills } as never);
}

const ids = (r: AssistantRevokeResult | null) =>
  revokeCleanupLines(r).map((l) => `${l.id}:${l.kind}:${l.key}`);

describe('revokeCleanupLines', () => {
  it('no result or no removal gives no line', () => {
    expect(revokeCleanupLines(null)).toEqual([]);
    expect(revokeCleanupLines(result(null))).toEqual([]);
  });

  it('absent steps give no line', () => {
    expect(ids(removal({ status: 'absent', path: PATH }))).toEqual([]);
  });

  it('removed entry plus another proxy key left in place', () => {
    expect(
      ids(
        removal(
          {
            status: 'removed',
            path: PATH,
            backup_path: null,
            other_key: 'pf-plugin',
          },
          { status: 'removed', path: SKILLS }
        )
      )
    ).toEqual([
      'server:removed:serverRemoved',
      'other-key:manual:otherKey',
      'skills:removed:skillsRemoved',
    ]);
  });

  it.each([
    ['other_key', 'otherKey'],
    ['not_ours', 'notOurs'],
    ['unsupported_layout', 'unsupportedLayout'],
    ['no_row', 'noRow'],
  ])('manual %s → %s', (reason, key) => {
    expect(
      ids(
        removal(
          { status: 'manual', reason, path: PATH, existing_key: 'k' },
          { status: 'skipped' }
        )
      )
    ).toEqual([`server:manual:${key}`]);
  });

  it('failures are leftovers carrying their code', () => {
    const lines = revokeCleanupLines(
      removal(
        {
          status: 'failed',
          code: 'CONFIG_SYMLINK',
          retryable: true,
          path: PATH,
        },
        {
          status: 'failed',
          code: 'WRITE_FAILED',
          retryable: true,
          path: SKILLS,
        }
      )
    );
    expect(lines.map((l) => [l.id, l.kind, l.reason])).toEqual([
      ['server', 'leftover', 'CONFIG_SYMLINK'],
      ['skills', 'leftover', 'WRITE_FAILED'],
    ]);
  });

  it('Claude Desktop skills are a step by hand', () => {
    expect(
      ids(
        removal(
          { status: 'absent', path: PATH },
          { status: 'manual', path: null }
        )
      )
    ).toEqual(['skills:manual:claudeSkills']);
  });
});

describe('hasWriterEntry', () => {
  it('is true only for the host-table hosts', () => {
    expect(hasWriterEntry('claude-desktop')).toBe(true);
    expect(hasWriterEntry('codex-cli')).toBe(true);
    expect(hasWriterEntry('chatgpt-desktop')).toBe(false);
    expect(hasWriterEntry('other-assistant')).toBe(false);
  });
});

describe('AgentHostRevokeCleanup', () => {
  it('renders nothing without lines', () => {
    const { container } = render(
      <AgentHostRevokeCleanup
        hostId="codex-cli"
        hostLabel="ChatGPT desktop"
        result={result(null)}
        busy={false}
        onRetry={vi.fn()}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('words a skills leftover with its reason; Try again calls back and is labelled', () => {
    const onRetry = vi.fn();
    render(
      <AgentHostRevokeCleanup
        hostId="codex-cli"
        hostLabel="ChatGPT desktop"
        result={removal(
          { status: 'absent', path: PATH },
          {
            status: 'failed',
            code: 'ENTRY_LOST_RESTART',
            retryable: true,
            path: SKILLS,
          }
        )}
        busy={false}
        onRetry={onRetry}
      />
    );
    expect(screen.getByTestId('agent-host-cleanup-codex-cli')).toHaveAttribute(
      'aria-live',
      'assertive'
    );
    const line = screen.getByTestId('agent-host-cleanup-codex-cli-skills');
    expect(line).toHaveTextContent(SKILLS);
    expect(line).toHaveTextContent(cleanup.reasons.ENTRY_LOST_RESTART);
    const retry = screen.getByTestId('agent-host-cleanup-retry-codex-cli');
    expect(retry).toHaveAccessibleName(
      cleanup.retryLabel.replace('{{host}}', 'ChatGPT desktop')
    );
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('an unknown failure code falls back to the generic reason; busy disables Try again', () => {
    render(
      <AgentHostRevokeCleanup
        hostId="codex-cli"
        hostLabel="ChatGPT desktop"
        result={removal({
          status: 'failed',
          code: 'LAUNCH_REFUSED',
          retryable: true,
          path: PATH,
        })}
        busy
        onRetry={vi.fn()}
      />
    );
    expect(
      screen.getByTestId('agent-host-cleanup-codex-cli-server')
    ).toHaveTextContent(cleanup.reasons.WRITE_FAILED);
    expect(
      screen.getByTestId('agent-host-cleanup-retry-codex-cli')
    ).toBeDisabled();
  });
});
