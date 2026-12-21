// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.6: the copyable setup view (UX-DR31/44). Order, the Codex notice
 * only for ChatGPT, "not tested", focus on the heading, distinct copy names,
 * the refusal note and the load failure. The IPC bridge is mocked; the only
 * call is the `getDatabaseInfo` read.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AssistantCopyableSetup } from '../../../../src/renderer/src/components/assistant/AssistantCopyableSetup';
import type { AssistantEntry } from '../../../../src/renderer/src/components/assistant/assistantEntries';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;
const mcpCopy = en.settings.integrations.mcp;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

const other: AssistantEntry = {
  id: 'other',
  hostId: null,
  labelHostId: null,
  isOther: true,
  status: 'notVerified',
  untested: true,
  isManual: false,
  route: 'copyableSetup',
};

const chatgpt: AssistantEntry = {
  id: 'codex-cli',
  hostId: 'codex-cli',
  labelHostId: 'chatgpt-desktop',
  isOther: false,
  status: 'manualSetup',
  untested: false,
  isManual: true,
  route: 'copyableSetup',
};

const readyInfo = {
  database_path: '/db.sqlite',
  mcp_config_json: 'GENERIC_JSON',
  mcp_other_snippet: 'OTHER_JSON',
  mcp_codex_snippet: 'CODEX_TOML',
  mcp_skill_install_command: 'INSTALL_CMD',
};

function mockInfo(response: unknown | (() => Promise<unknown>)) {
  mockInvoke.mockImplementation(async (channel: string) => {
    if (channel === 'kg:settings:getDatabaseInfo') {
      return typeof response === 'function'
        ? (response as () => Promise<unknown>)()
        : response;
    }
    return { success: true, data: null };
  });
}

function copyLabel(title: string): string {
  return mcpCopy.copySnippetLabel.replace('{{snippet}}', title);
}

function renderSetup(entry: AssistantEntry, name = '') {
  const onBackToList = vi.fn();
  render(
    <AssistantCopyableSetup
      entry={entry}
      name={name}
      onBackToList={onBackToList}
    />
  );
  return { onBackToList };
}

describe('AssistantCopyableSetup (Story 92.6)', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it('Other: heading focused, then not tested, steps, both snippets, skills link, status, Back to the list — in order', async () => {
    mockInfo({ success: true, data: readyInfo });
    const { onBackToList } = renderSetup(other);

    const heading = screen.getByRole('heading', {
      level: 3,
      name: copy.copyable.title,
    });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(heading);

    const config = await screen.findByTestId('assistant-copyable-config');
    expect(config.textContent).toBe('OTHER_JSON');
    const install = screen.getByTestId('assistant-copyable-install');
    expect(install.textContent).toBe('INSTALL_CMD');

    expect(screen.queryByTestId('assistant-copyable-notice-codex')).toBeNull();
    const ordered = [
      heading,
      screen.getByTestId('assistant-copyable-notice-notTested'),
      screen.getByTestId('assistant-copyable-steps'),
      config,
      install,
      screen.getByTestId('agent-skill-link'),
      screen.getByTestId('assistant-copyable-status'),
      screen.getByRole('button', { name: copy.result.backToList }),
    ];
    for (let i = 1; i < ordered.length; i += 1) {
      expect(
        ordered[i - 1].compareDocumentPosition(ordered[i]) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }

    const steps = screen.getByTestId('assistant-copyable-steps');
    expect(steps.tagName).toBe('OL');
    expect(steps.textContent).toContain('Cursor');
    expect(steps.textContent).toContain('LM Studio');
    await waitFor(() =>
      expect(screen.getByTestId('assistant-copyable-status')).toHaveAttribute(
        'data-state',
        'none'
      )
    );
    expect(screen.getByTestId('assistant-copyable-status').textContent).toBe(
      copy.copyable.status.notConnectedYet
    );

    fireEvent.click(
      screen.getByRole('button', { name: copy.result.backToList })
    );
    expect(onBackToList).toHaveBeenCalledTimes(1);
    // Read-only: the info read and the watched host's grant read.
    expect(
      [...new Set(mockInvoke.mock.calls.map(([channel]) => channel))].sort()
    ).toEqual([
      'kg:privacy:listAgentHostGrants',
      'kg:settings:getDatabaseInfo',
    ]);
  });

  it('the two copy buttons have distinct accessible names', async () => {
    mockInfo({ success: true, data: readyInfo });
    renderSetup(other);
    await screen.findByTestId('assistant-copyable-config');
    const configCopy = screen.getByRole('button', {
      name: copyLabel(copy.copyable.config.other.title),
    });
    const installCopy = screen.getByRole('button', {
      name: copyLabel(copy.copyable.install.title),
    });
    expect(configCopy).not.toBe(installCopy);
  });

  it('ChatGPT (Manual): the Codex notice first, the codex TOML, no "not tested"', async () => {
    mockInfo({ success: true, data: readyInfo });
    renderSetup(chatgpt, 'ChatGPT');
    const heading = screen.getByRole('heading', {
      level: 3,
      name: copy.copyable.titleNamed.replace('{{name}}', 'ChatGPT'),
    });
    const notice = screen.getByTestId('assistant-copyable-notice-codex');
    expect(notice.textContent).toBe(copy.manualSetupCodexNotice);
    expect(
      heading.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      screen.queryByTestId('assistant-copyable-notice-notTested')
    ).toBeNull();
    expect(
      (await screen.findByTestId('assistant-copyable-config')).textContent
    ).toBe('CODEX_TOML');
  });

  it('a refused path: the refusal note in place of both snippets; skills link and status stay', async () => {
    mockInfo({
      success: true,
      data: {
        database_path: '/db.sqlite',
        mcp_snippets_refused: 'translocated',
      },
    });
    renderSetup(other);
    const note = await screen.findByTestId('assistant-copyable-refused');
    expect(note).toHaveAttribute('data-reason', 'translocated');
    expect(note.textContent).toBe(mcpCopy.snippetsRefused.translocated);
    expect(screen.queryByTestId('assistant-copyable-config')).toBeNull();
    expect(screen.queryByTestId('assistant-copyable-install')).toBeNull();
    // No steps that point at a snippet or command that is not shown.
    expect(screen.queryByTestId('assistant-copyable-steps')).toBeNull();
    expect(screen.getByTestId('agent-skill-link')).toBeTruthy();
    expect(screen.getByTestId('assistant-copyable-status')).toBeTruthy();
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('boom'))],
    ['fails', async () => ({ success: false, error: 'nope' })],
  ])(
    'the info read %s: the view still opens with a short "couldn\'t load" line',
    async (_label, response) => {
      mockInfo(response);
      renderSetup(other);
      expect(
        screen.getByRole('heading', { level: 3, name: copy.copyable.title })
      ).toBeTruthy();
      await waitFor(() =>
        expect(
          screen.getByTestId('assistant-copyable-load-failed').textContent
        ).toBe(copy.copyable.loadFailed)
      );
      expect(screen.queryByTestId('assistant-copyable-config')).toBeNull();
      expect(screen.getByTestId('assistant-copyable-status')).toBeTruthy();
    }
  );
});
