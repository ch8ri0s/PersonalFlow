// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.4: the settings host matrix. Every I/O matrix row at the
 * renderer: state labels (text, not colour alone), Enable / Ignore on a
 * pending host, Revoke with a confirmation, re-Enable, a tool mode change,
 * Direct disabled, the merge line, redaction and Summaries Only, the empty
 * state and a load failure. Writes go through `kg:privacy:*` (Approve and,
 * since Story 92.8, Revoke through `kg:settings:*`); the IPC bridge
 * (`window.kg.invoke`) is mocked, so params arrive snake_case.
 */
import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AgentHostMatrix from '../../../../../../src/renderer/src/components/settings/panels/AgentHostMatrix';
import { AGENT_CATALOG } from '../../../../../../src/mcp/catalog';
import { resolveToolMode } from '../../../../../../src/shared/agentSurface/agentHostGrant';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../../src/renderer/src/i18n/locales/fr.json';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const hosts = en.settings.integrations.mcp.hosts;
const approveCopy = en.onboarding.assistant.approve;
const confirmCopy = en.onboarding.assistant.confirm;
let approveFails = false;
let revokeFails = false;
/** Main refuses a retry although the host is still revoked. */
let retryRefused = false;
type Removal = Record<string, unknown>;
const noRowRemoval = (host: string): Removal => ({
  host_id: host,
  server: { status: 'manual', reason: 'no_row', path: null },
  skills: { status: 'skipped' },
});
/** What main's removal answers for a revoke (Story 92.8). */
let revokeRemoval: (host: string) => Removal = noRowRemoval;
/** What main's removal answers for a retry (`retry_removal`). */
let retryRemoval: (host: string) => Removal = noRowRemoval;
/** Main's launch-repair outcomes (Story 92.9). */
let repairOutcomes: Record<string, unknown>[] = [];
type Callback = (...args: unknown[]) => void;
let listeners: Map<string, Callback>;

type State = 'none' | 'pending' | 'enabled' | 'revoked';

/** A grant as main sends it (snake_case; the client camelCases it). */
function grant(
  host_id: string,
  state: State,
  modes: Record<string, string> = {}
) {
  return {
    host_id,
    state,
    display_name: null,
    tool_modes: AGENT_CATALOG.map((e) => ({
      tool: e.name,
      mode: modes[e.name] ?? resolveToolMode({}, e.name, e.class),
      tool_class: e.class,
    })),
    merge_mode: 'off',
    redacted_fields: ['email', 'phone', 'notes', 'observations'],
    summaries_only: false,
  };
}

type Grant = ReturnType<typeof grant>;

function mockIpc(initial: Grant[] | 'fail' | 'throw') {
  const store = new Map<string, Grant>();
  if (Array.isArray(initial)) initial.forEach((g) => store.set(g.host_id, g));
  mockInvoke.mockImplementation(
    async (channel: string, params?: Record<string, any>) => {
      if (channel === 'kg:privacy:listAgentHostGrants') {
        if (initial === 'throw') throw new Error('ipc down');
        if (initial === 'fail') return { success: false, error: 'boom' };
        return { success: true, data: [...store.values()] };
      }
      if (channel === 'kg:settings:getAssistantRepairs') {
        return { success: true, data: repairOutcomes };
      }
      const host = params?.host_id as string;
      const current = store.get(host);
      if (!current) return { success: false, error: 'Unknown host' };
      let next: Grant = current;
      if (channel === 'kg:settings:approveAssistant') {
        // Story 92.7: codes, not a grant (the matrix reloads).
        if (approveFails) {
          return {
            success: true,
            data: {
              consent: { status: 'failed' },
              access: { status: 'skipped' },
            },
          };
        }
        store.set(host, { ...current, state: 'enabled' });
        return {
          success: true,
          data: {
            consent: { status: 'granted', outcome: 'created' },
            access: { status: 'turned_on' },
          },
        };
      }
      if (channel === 'kg:settings:revokeAssistant') {
        // Story 92.8: codes, not a grant (the matrix reloads).
        const refused = {
          success: true,
          data: { consent: { status: 'failed' }, removal: null },
        };
        if (params?.retry_removal) {
          if (retryRefused || current.state !== 'revoked') return refused;
          return {
            success: true,
            data: {
              consent: { status: 'revoked', outcome: 'already' },
              removal: retryRemoval(host),
            },
          };
        }
        if (revokeFails) return refused;
        store.set(host, { ...current, state: 'revoked' });
        return {
          success: true,
          data: {
            consent: { status: 'revoked', outcome: 'revoked' },
            removal: revokeRemoval(host),
          },
        };
      }
      if (channel === 'kg:privacy:grantConsent') {
        next = { ...current, state: 'enabled' };
      } else if (channel === 'kg:privacy:revokeConsent') {
        next = { ...current, state: 'revoked' };
      } else if (channel === 'kg:privacy:updateAgentHostGrant') {
        const modes = Object.fromEntries(
          current.tool_modes.map((t) => [t.tool, t.mode])
        );
        for (const { tool, mode } of params?.tool_modes ?? []) {
          modes[tool] = mode;
        }
        next = {
          ...grant(host, current.state, modes),
          merge_mode: params?.merge_mode ?? current.merge_mode,
          redacted_fields: params?.redacted_fields ?? current.redacted_fields,
          summaries_only: params?.summaries_only ?? current.summaries_only,
        };
      } else {
        return { success: true, data: null };
      }
      store.set(host, next);
      return { success: true, data: next };
    }
  );
}

const READS = new Set([
  'kg:privacy:listAgentHostGrants',
  'kg:settings:getAssistantRepairs',
]);
const writes = () =>
  mockInvoke.mock.calls.filter(([channel]) => !READS.has(channel));

async function renderMatrix() {
  await act(async () => {
    render(<AgentHostMatrix agentAccessEnabled />);
  });
}

async function expandPermissions(hostId: string) {
  await act(async () => {
    fireEvent.click(
      screen.getByTestId(`agent-host-toggle-permissions-${hostId}`)
    );
  });
}

async function chooseMode(testId: string, optionText: string) {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testId));
  });
  const option = await screen.findByRole('option', { name: optionText });
  await act(async () => {
    fireEvent.click(option);
  });
}

describe('AgentHostMatrix (Story 71.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    approveFails = false;
    revokeFails = false;
    retryRefused = false;
    revokeRemoval = noRowRemoval;
    retryRemoval = noRowRemoval;
    repairOutcomes = [];
    listeners = new Map();
    vi.mocked(window.kg.on).mockImplementation(
      (channel: string, cb: Callback) => {
        listeners.set(channel, cb);
        return () => listeners.delete(channel);
      }
    );
  });

  it('lists every host with its state as text; a pending host shows Enable and Ignore', async () => {
    mockIpc([
      grant('claude-code', 'enabled'),
      grant('codex-cli', 'pending'),
      grant('cursor', 'revoked'),
    ]);
    await renderMatrix();

    expect(
      screen.getByTestId('agent-host-state-claude-code')
    ).toHaveTextContent(hosts.state.enabled);
    expect(screen.getByTestId('agent-host-state-codex-cli')).toHaveTextContent(
      hosts.state.pending
    );
    expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
      hosts.state.revoked
    );
    const pending = screen.getByTestId('agent-host-row-codex-cli');
    expect(
      within(pending).getByTestId('agent-host-enable-codex-cli')
    ).toBeInTheDocument();
    expect(
      within(pending).getByTestId('agent-host-ignore-codex-cli')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-host-revoke-claude-code')
    ).toBeInTheDocument();
    expect(screen.getByTestId('agent-host-enable-cursor')).toBeInTheDocument();
    // Labels come from i18n keys, legacy-unnamed included.
    expect(screen.getByTestId('agent-host-row-codex-cli')).toHaveTextContent(
      hosts.hostLabels['codex-cli']
    );
  });

  it('labels the legacy-unnamed host from its own i18n key', async () => {
    mockIpc([grant('legacy-unnamed', 'enabled')]);
    await renderMatrix();
    expect(
      screen.getByTestId('agent-host-row-legacy-unnamed')
    ).toHaveTextContent(hosts.hostLabels['legacy-unnamed']);
  });

  it('Story 92.7: Enable on a pending host opens the approval dialog, then approveAssistant; focus on the badge', async () => {
    mockIpc([grant('codex-cli', 'pending')]);
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-codex-cli'));
    });
    const dialog = await screen.findByRole('alertdialog', {
      name: approveCopy.title.replace('{{name}}', 'Codex CLI'),
    });
    // Access on: rights, then the Codex sentence; no configuration or skills.
    expect(
      Array.from(dialog.querySelectorAll('li')).map((li) =>
        li.getAttribute('data-item')
      )
    ).toEqual(['rights', 'codex']);
    expect(writes()).toEqual([]);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: approveCopy.confirm })
      );
    });
    expect(writes()).toEqual([
      ['kg:settings:approveAssistant', { host_id: 'codex-cli' }],
    ]);
    await waitFor(() =>
      expect(
        screen.getByTestId('agent-host-state-codex-cli')
      ).toHaveTextContent(hosts.state.enabled)
    );
    const focusTarget = screen.getByTestId('agent-host-state-focus-codex-cli');
    expect(focusTarget).toHaveAttribute('tabindex', '-1');
    await waitFor(() => expect(document.activeElement).toBe(focusTarget));
    expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
      'Codex CLI'
    );
  });

  it('Story 92.7: the switch off adds its sentence; an approval tells the panel access is on', async () => {
    mockIpc([grant('other-assistant', 'pending')]);
    const onAgentAccessOn = vi.fn();
    await act(async () => {
      render(
        <AgentHostMatrix
          agentAccessEnabled={false}
          onAgentAccessOn={onAgentAccessOn}
        />
      );
    });
    expect(
      screen.getByTestId('agent-host-row-other-assistant')
    ).toHaveTextContent(hosts.hostLabels['other-assistant']);
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-other-assistant'));
    });
    const dialog = await screen.findByRole('alertdialog');
    expect(
      Array.from(dialog.querySelectorAll('li')).map((li) =>
        li.getAttribute('data-item')
      )
    ).toEqual(['rights', 'globalSwitch', 'notTested']);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: approveCopy.confirm })
      );
    });
    await waitFor(() => expect(onAgentAccessOn).toHaveBeenCalledTimes(1));
  });

  it('Story 92.7: cancelling the approval writes nothing and returns focus to Enable', async () => {
    mockIpc([grant('codex-cli', 'pending')]);
    await renderMatrix();
    const enable = screen.getByTestId('agent-host-enable-codex-cli');
    enable.focus();
    await act(async () => {
      fireEvent.click(enable);
    });
    await screen.findByRole('alertdialog');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: confirmCopy.cancel }));
    });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(enable));
    expect(writes()).toEqual([]);
    expect(screen.getByTestId('agent-host-state-codex-cli')).toHaveTextContent(
      hosts.state.pending
    );
  });

  it('Story 92.7: a failed approval says so and leaves the host pending', async () => {
    approveFails = true;
    mockIpc([grant('codex-cli', 'pending')]);
    const onAgentAccessOn = vi.fn();
    await act(async () => {
      render(
        <AgentHostMatrix agentAccessEnabled onAgentAccessOn={onAgentAccessOn} />
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-codex-cli'));
    });
    await screen.findByRole('alertdialog');
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: approveCopy.confirm })
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
        hosts.notes.updateFailed.replace('{{host}}', 'Codex CLI')
      )
    );
    expect(screen.getByTestId('agent-host-state-codex-cli')).toHaveTextContent(
      hosts.state.pending
    );
    expect(onAgentAccessOn).not.toHaveBeenCalled();
  });

  it('Story 92.7: app:agent-host-grants-changed reloads the list (a first call shows live)', async () => {
    mockIpc([]);
    await renderMatrix();
    expect(screen.getByTestId('agent-host-empty')).toBeInTheDocument();
    mockIpc([grant('other-assistant', 'pending')]);
    await act(async () => {
      listeners.get('app:agent-host-grants-changed')?.();
    });
    await waitFor(() =>
      expect(
        screen.getByTestId('agent-host-state-other-assistant')
      ).toHaveTextContent(hosts.state.pending)
    );
    expect(
      screen.getByTestId('agent-host-ignore-other-assistant')
    ).toBeInTheDocument();
  });

  it('Ignore on a pending host revokes it (Ignore = revoke), without a dialog', async () => {
    mockIpc([grant('codex-cli', 'pending')]);
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-ignore-codex-cli'));
    });
    expect(writes()).toEqual([
      [
        'kg:privacy:revokeConsent',
        { integration_type: 'agent_host', host_id: 'codex-cli' },
      ],
    ]);
    expect(screen.queryByTestId('agent-host-revoke-dialog')).toBeNull();
    expect(screen.getByTestId('agent-host-state-codex-cli')).toHaveTextContent(
      hosts.state.revoked
    );
  });

  it('Revoke asks first, revokes only that host, and leaves the others as they are', async () => {
    mockIpc([grant('cursor', 'enabled'), grant('claude-code', 'enabled')]);
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-revoke-cursor'));
    });
    const dialog = await screen.findByTestId('agent-host-revoke-dialog');
    expect(dialog).toHaveTextContent('Cursor');
    expect(writes()).toEqual([]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-revoke-confirm'));
    });
    expect(writes()).toEqual([
      ['kg:settings:revokeAssistant', { host_id: 'cursor' }],
    ]);
    // The revoke answers codes: the list re-reads the grant.
    await waitFor(() =>
      expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
        hosts.state.revoked
      )
    );
    expect(
      screen.getByTestId('agent-host-state-claude-code')
    ).toHaveTextContent(hosts.state.enabled);
  });

  it('cancelling the revoke dialog writes nothing', async () => {
    mockIpc([grant('cursor', 'enabled')]);
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-revoke-cursor'));
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId('agent-host-revoke-cancel'));
    });
    expect(writes()).toEqual([]);
    expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
      hosts.state.enabled
    );
  });

  it('Enable on a revoked host enables it again', async () => {
    mockIpc([grant('cursor', 'revoked')]);
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-cursor'));
    });
    expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
      hosts.state.enabled
    );
  });

  it('a tool mode change writes that tool only, as an array', async () => {
    mockIpc([grant('claude-code', 'enabled')]);
    await renderMatrix();
    await expandPermissions('claude-code');
    await chooseMode(
      'agent-host-mode-claude-code-add-contact',
      hosts.modes.off
    );
    expect(writes()).toEqual([
      [
        'kg:privacy:updateAgentHostGrant',
        {
          host_id: 'claude-code',
          tool_modes: [{ tool: 'add-contact', mode: 'off' }],
        },
      ],
    ]);
    expect(
      screen.getByTestId('agent-host-mode-claude-code-add-contact')
    ).toHaveTextContent(hosts.modes.off);
    expect(
      screen.getByTestId('agent-host-mode-claude-code-add-note')
    ).toHaveTextContent(hosts.modes.propose);
    expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
      'Claude Code'
    );
  });

  it('Direct is a disabled option: "not yet available" for add-note, not for other write tools', async () => {
    mockIpc([grant('claude-code', 'enabled')]);
    await renderMatrix();
    await expandPermissions('claude-code');
    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-host-mode-claude-code-add-note')
      );
    });
    const direct = await screen.findByRole('option', {
      name: hosts.modes.directNotYet,
    });
    expect(direct).toHaveAttribute('aria-disabled', 'true');
    await act(async () => {
      fireEvent.click(direct);
    });
    expect(writes()).toEqual([]);
    await act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape',
      });
    });

    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-host-mode-claude-code-add-contact')
      );
    });
    expect(
      await screen.findByRole('option', { name: hosts.modes.directNotForTool })
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('a read tool offers On and Off only', async () => {
    mockIpc([grant('claude-code', 'enabled')]);
    await renderMatrix();
    await expandPermissions('claude-code');
    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-host-mode-claude-code-find-contacts')
      );
    });
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      hosts.modes.on,
      hosts.modes.off,
    ]);
  });

  it('merge line, redaction and Summaries Only write through updateAgentHostGrant', async () => {
    mockIpc([grant('claude-code', 'enabled')]);
    await renderMatrix();
    await expandPermissions('claude-code');
    await chooseMode('agent-host-merge-claude-code', hosts.modes.propose);
    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-host-redact-claude-code-phone')
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-summaries-claude-code'));
    });
    expect(writes().map(([, params]) => params)).toEqual([
      { host_id: 'claude-code', merge_mode: 'propose' },
      {
        host_id: 'claude-code',
        redacted_fields: ['email', 'notes', 'observations'],
      },
      { host_id: 'claude-code', summaries_only: true },
    ]);
    expect(
      screen.getByTestId('agent-host-redact-claude-code-phone')
    ).toHaveAttribute('aria-checked', 'false');
    expect(
      screen.getByTestId('agent-host-summaries-claude-code')
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('a refused write says so and keeps the row as it was', async () => {
    // A revoked host's Enable stays direct (Story 92.7).
    mockIpc([grant('cursor', 'revoked')]);
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'kg:privacy:listAgentHostGrants'
        ? { success: true, data: [grant('cursor', 'revoked')] }
        : { success: false, error: 'nope' }
    );
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-cursor'));
    });
    expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
      hosts.notes.updateFailed
    );
    expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
      hosts.state.revoked
    );
  });

  it('no hosts: the empty state explains hosts appear after their first call', async () => {
    mockIpc([]);
    await renderMatrix();
    expect(screen.getByTestId('agent-host-empty')).toHaveTextContent(
      hosts.empty
    );
  });

  it.each(['fail', 'throw'] as const)(
    'service unavailable (%s): error text, no matrix, no crash',
    async (mode) => {
      mockIpc(mode);
      await renderMatrix();
      await waitFor(() =>
        expect(screen.getByTestId('agent-host-error')).toHaveTextContent(
          hosts.loadFailed
        )
      );
      expect(screen.queryByTestId(/agent-host-row-/)).toBeNull();
    }
  );

  it('reloads when agent access flips, without a remount, and shows the new legacy row', async () => {
    let listed: Grant[] = [];
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'kg:privacy:listAgentHostGrants'
        ? { success: true, data: listed }
        : { success: true, data: null }
    );
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentHostMatrix agentAccessEnabled={false} />);
    });
    expect(screen.getByTestId('agent-host-empty')).toBeInTheDocument();
    const section = screen.getByTestId('agent-host-matrix');

    listed = [grant('legacy-unnamed', 'enabled')];
    await act(async () => {
      view.rerender(<AgentHostMatrix agentAccessEnabled />);
    });

    const listCalls = mockInvoke.mock.calls.filter(
      ([channel]) => channel === 'kg:privacy:listAgentHostGrants'
    );
    expect(listCalls).toHaveLength(2);
    expect(
      await screen.findByTestId('agent-host-row-legacy-unnamed')
    ).toHaveTextContent(hosts.hostLabels['legacy-unnamed']);
    // Same element: rerendered in place, not remounted.
    expect(screen.getByTestId('agent-host-matrix')).toBe(section);
  });

  it('Retry after a load error reloads the list', async () => {
    let fail = true;
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel !== 'kg:privacy:listAgentHostGrants') {
        return { success: true, data: null };
      }
      return fail
        ? { success: false, error: 'boom' }
        : { success: true, data: [grant('cursor', 'pending')] };
    });
    await renderMatrix();
    const error = await screen.findByTestId('agent-host-error');
    fail = false;
    await act(async () => {
      fireEvent.click(within(error).getByRole('button', { name: hosts.retry }));
    });
    expect(
      await screen.findByTestId('agent-host-row-cursor')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('agent-host-error')).toBeNull();
    expect(
      mockInvoke.mock.calls.filter(
        ([channel]) => channel === 'kg:privacy:listAgentHostGrants'
      )
    ).toHaveLength(2);
  });

  it('two concurrent writes on different hosts keep each host busy until its own write resolves', async () => {
    const releases = new Map<string, () => void>();
    // Revoked hosts: Enable is a direct write (pending ones ask, 92.7).
    const listed = [grant('cursor', 'revoked'), grant('goose', 'revoked')];
    mockInvoke.mockImplementation(
      async (channel: string, params?: Record<string, any>) => {
        if (channel === 'kg:privacy:listAgentHostGrants') {
          return { success: true, data: listed };
        }
        const host = params?.host_id as string;
        return new Promise((resolve) => {
          releases.set(host, () =>
            resolve({ success: true, data: grant(host, 'enabled') })
          );
        });
      }
    );
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-cursor'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-goose'));
    });
    expect(screen.getByTestId('agent-host-enable-cursor')).toBeDisabled();
    expect(screen.getByTestId('agent-host-enable-goose')).toBeDisabled();

    await act(async () => {
      releases.get('cursor')?.();
    });
    expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
      hosts.state.enabled
    );
    // goose's write is still in flight: it stays busy.
    expect(screen.getByTestId('agent-host-enable-goose')).toBeDisabled();

    await act(async () => {
      releases.get('goose')?.();
    });
    expect(screen.getByTestId('agent-host-state-goose')).toHaveTextContent(
      hosts.state.enabled
    );
    expect(screen.getByTestId('agent-host-revoke-goose')).toBeEnabled();
  });

  it('a committed grant for a host not in the list reloads the list', async () => {
    let listed: Grant[] = [grant('cursor', 'revoked')];
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:privacy:listAgentHostGrants') {
        return { success: true, data: listed };
      }
      // Main answers with another host's grant (not listed yet).
      listed = [grant('cursor', 'enabled'), grant('goose', 'pending')];
      return { success: true, data: grant('goose', 'pending') };
    });
    await renderMatrix();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-cursor'));
    });
    expect(
      await screen.findByTestId('agent-host-row-goose')
    ).toBeInTheDocument();
    expect(screen.getByTestId('agent-host-state-cursor')).toHaveTextContent(
      hosts.state.enabled
    );
  });

  describe('Revoke removes the entry (Story 92.8)', () => {
    const CODEX_PATH = '/Users/u/.codex/config.toml';
    const CLAUDE_PATH =
      '/Users/u/Library/Application Support/Claude/claude_desktop_config.json';
    const cleanup = hosts.cleanup;

    async function revokeHost(hostId: string) {
      await act(async () => {
        fireEvent.click(screen.getByTestId(`agent-host-revoke-${hostId}`));
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('agent-host-revoke-confirm'));
      });
    }

    it('the confirmation for codex-cli says the entry and skills go, and that ChatGPT and Codex disconnect together', async () => {
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await act(async () => {
        fireEvent.click(screen.getByTestId('agent-host-revoke-codex-cli'));
      });
      const dialog = await screen.findByTestId('agent-host-revoke-dialog');
      const host = hosts.hostLabels['codex-cli'];
      expect(dialog).toHaveTextContent(
        hosts.revokeConfirm.description.replaceAll('{{host}}', host)
      );
      expect(dialog).toHaveTextContent(
        hosts.revokeConfirm.removesEntry.replaceAll('{{host}}', host)
      );
      expect(dialog).toHaveTextContent(hosts.revokeConfirm.sharedConnection);
    });

    it('Claude Desktop: entry sentence, no shared-connection sentence; Other: neither', async () => {
      mockIpc([
        grant('claude-desktop', 'enabled'),
        grant('other-assistant', 'enabled'),
      ]);
      await renderMatrix();
      await act(async () => {
        fireEvent.click(screen.getByTestId('agent-host-revoke-claude-desktop'));
      });
      let dialog = await screen.findByTestId('agent-host-revoke-dialog');
      expect(
        within(dialog).getByTestId(
          'agent-host-revoke-revokeConfirm.removesEntry'
        )
      ).toBeInTheDocument();
      expect(
        within(dialog).queryByTestId(
          'agent-host-revoke-revokeConfirm.sharedConnection'
        )
      ).toBeNull();
      await act(async () => {
        fireEvent.click(screen.getByTestId('agent-host-revoke-cancel'));
      });
      await act(async () => {
        fireEvent.click(
          screen.getByTestId('agent-host-revoke-other-assistant')
        );
      });
      dialog = await screen.findByTestId('agent-host-revoke-dialog');
      expect(
        within(dialog).queryByTestId(
          'agent-host-revoke-revokeConfirm.removesEntry'
        )
      ).toBeNull();
      expect(dialog).toHaveTextContent(
        hosts.revokeConfirm.description.replaceAll(
          '{{host}}',
          hosts.hostLabels['other-assistant']
        )
      );
    });

    it('Codex: the row says the entry and the skills were removed', async () => {
      revokeRemoval = (host) => ({
        host_id: host,
        server: { status: 'removed', path: CODEX_PATH, backup_path: null },
        skills: { status: 'removed', path: '/Users/u/.agents/skills' },
      });
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await revokeHost('codex-cli');
      const box = await screen.findByTestId('agent-host-cleanup-codex-cli');
      expect(box).toHaveAttribute('role', 'status');
      expect(
        screen.getByTestId('agent-host-cleanup-codex-cli-server')
      ).toHaveTextContent(
        cleanup.serverRemoved.replace('{{path}}', CODEX_PATH)
      );
      expect(
        screen.getByTestId('agent-host-cleanup-codex-cli-skills')
      ).toHaveTextContent(
        cleanup.skillsRemoved.replace('{{path}}', '/Users/u/.agents/skills')
      );
      expect(
        screen.queryByTestId('agent-host-cleanup-retry-codex-cli')
      ).toBeNull();
    });

    it('Claude Desktop: the skills are a step by hand (Customize > Skills)', async () => {
      revokeRemoval = (host) => ({
        host_id: host,
        server: { status: 'removed', path: CLAUDE_PATH, backup_path: 'b' },
        skills: { status: 'manual', path: null },
      });
      mockIpc([grant('claude-desktop', 'enabled')]);
      await renderMatrix();
      await revokeHost('claude-desktop');
      expect(
        await screen.findByTestId('agent-host-cleanup-claude-desktop-skills')
      ).toHaveTextContent(cleanup.claudeSkills);
    });

    it('an entry under another key is named with its path for removal by hand', async () => {
      revokeRemoval = (host) => ({
        host_id: host,
        server: {
          status: 'manual',
          reason: 'other_key',
          path: CLAUDE_PATH,
          existing_key: 'personalflow-mcpb',
        },
        skills: { status: 'manual', path: null },
      });
      mockIpc([grant('claude-desktop', 'enabled')]);
      await renderMatrix();
      await revokeHost('claude-desktop');
      const line = await screen.findByTestId(
        'agent-host-cleanup-claude-desktop-server'
      );
      expect(line).toHaveTextContent('personalflow-mcpb');
      expect(line).toHaveTextContent(CLAUDE_PATH);
      expect(line).toHaveAttribute('data-kind', 'manual');
    });

    it('a host without a config writer says to remove PersonalFLOW from its settings', async () => {
      mockIpc([grant('cursor', 'enabled')]);
      await renderMatrix();
      await revokeHost('cursor');
      expect(
        await screen.findByTestId('agent-host-cleanup-cursor-server')
      ).toHaveTextContent(cleanup.noRow.replace('{{host}}', 'Cursor'));
    });

    it('a failed removal: the grant stays revoked, the leftover is announced assertively, Try again retries only the removal', async () => {
      revokeRemoval = (host) => ({
        host_id: host,
        server: {
          status: 'failed',
          code: 'CONFIG_READ_ONLY',
          retryable: true,
          path: CODEX_PATH,
        },
        skills: { status: 'removed', path: '/Users/u/.agents/skills' },
      });
      retryRemoval = (host) => ({
        host_id: host,
        server: { status: 'removed', path: CODEX_PATH, backup_path: null },
        skills: { status: 'absent', path: '/Users/u/.agents/skills' },
      });
      mockIpc([
        grant('codex-cli', 'enabled'),
        grant('claude-desktop', 'enabled'),
      ]);
      await renderMatrix();
      await revokeHost('codex-cli');
      const box = await screen.findByTestId('agent-host-cleanup-codex-cli');
      expect(box).toHaveAttribute('role', 'alert');
      expect(box.className).not.toMatch(/destructive|red/);
      const leftover = screen.getByTestId(
        'agent-host-cleanup-codex-cli-server'
      );
      expect(leftover).toHaveTextContent(CODEX_PATH);
      expect(leftover).toHaveTextContent(cleanup.reasons.CONFIG_READ_ONLY);
      await waitFor(() =>
        expect(
          screen.getByTestId('agent-host-state-codex-cli')
        ).toHaveTextContent(hosts.state.revoked)
      );
      // The other assistant keeps working.
      expect(
        screen.getByTestId('agent-host-state-claude-desktop')
      ).toHaveTextContent(hosts.state.enabled);

      mockInvoke.mockClear();
      await act(async () => {
        fireEvent.click(
          screen.getByTestId('agent-host-cleanup-retry-codex-cli')
        );
      });
      expect(writes()).toEqual([
        [
          'kg:settings:revokeAssistant',
          { host_id: 'codex-cli', retry_removal: true },
        ],
      ]);
      await waitFor(() =>
        expect(
          screen.getByTestId('agent-host-cleanup-codex-cli-server')
        ).toHaveAttribute('data-kind', 'removed')
      );
      expect(
        screen.queryByTestId('agent-host-cleanup-retry-codex-cli')
      ).toBeNull();
    });

    const readOnlyLeftover = (host: string) => ({
      host_id: host,
      server: {
        status: 'failed',
        code: 'CONFIG_READ_ONLY',
        retryable: true,
        path: CODEX_PATH,
      },
      skills: { status: 'absent', path: '/Users/u/.agents/skills' },
    });

    it('a refused retry keeps the leftover and its Try again, and says the update failed', async () => {
      revokeRemoval = readOnlyLeftover;
      retryRefused = true;
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await revokeHost('codex-cli');
      await screen.findByTestId('agent-host-cleanup-retry-codex-cli');
      await act(async () => {
        fireEvent.click(
          screen.getByTestId('agent-host-cleanup-retry-codex-cli')
        );
      });
      expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
        hosts.notes.updateFailed
      );
      expect(
        screen.getByTestId('agent-host-cleanup-codex-cli-server')
      ).toHaveAttribute('data-kind', 'leftover');
      expect(
        screen.getByTestId('agent-host-cleanup-retry-codex-cli')
      ).toBeInTheDocument();
    });

    it('a retry that leaves nothing says so in the note', async () => {
      revokeRemoval = readOnlyLeftover;
      retryRemoval = (host) => ({
        host_id: host,
        server: { status: 'absent', path: CODEX_PATH },
        skills: { status: 'absent', path: '/Users/u/.agents/skills' },
      });
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await revokeHost('codex-cli');
      await screen.findByTestId('agent-host-cleanup-retry-codex-cli');
      await act(async () => {
        fireEvent.click(
          screen.getByTestId('agent-host-cleanup-retry-codex-cli')
        );
      });
      expect(screen.queryByTestId('agent-host-cleanup-codex-cli')).toBeNull();
      expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
        cleanup.nothingLeft.replace('{{host}}', hosts.hostLabels['codex-cli'])
      );
    });

    it('a retry with the same leftover remounts the alert (re-announced)', async () => {
      revokeRemoval = readOnlyLeftover;
      retryRemoval = readOnlyLeftover;
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await revokeHost('codex-cli');
      const first = await screen.findByTestId('agent-host-cleanup-codex-cli');
      await act(async () => {
        fireEvent.click(
          screen.getByTestId('agent-host-cleanup-retry-codex-cli')
        );
      });
      const second = screen.getByTestId('agent-host-cleanup-codex-cli');
      expect(second).toHaveAttribute('role', 'alert');
      expect(second).not.toBe(first);
    });

    it('a failed revoke says the update failed and shows no cleanup', async () => {
      revokeFails = true;
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await revokeHost('codex-cli');
      expect(screen.getByTestId('agent-host-note')).toHaveTextContent(
        hosts.notes.updateFailed
      );
      expect(screen.queryByTestId('agent-host-cleanup-codex-cli')).toBeNull();
      expect(
        screen.getByTestId('agent-host-state-codex-cli')
      ).toHaveTextContent(hosts.state.enabled);
    });

    it('the leftover goes away once the host is enabled again', async () => {
      revokeRemoval = (host) => ({
        host_id: host,
        server: {
          status: 'failed',
          code: 'CONFIG_MALFORMED',
          retryable: true,
          path: CODEX_PATH,
        },
        skills: { status: 'absent', path: '/Users/u/.agents/skills' },
      });
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      await revokeHost('codex-cli');
      expect(
        await screen.findByTestId('agent-host-cleanup-codex-cli')
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(
          screen.getByTestId('agent-host-enable-codex-cli')
        ).toBeInTheDocument()
      );
      await act(async () => {
        fireEvent.click(screen.getByTestId('agent-host-enable-codex-cli'));
      });
      await waitFor(() =>
        expect(screen.queryByTestId('agent-host-cleanup-codex-cli')).toBeNull()
      );
    });
  });

  describe('Launch repair outcomes (Story 92.9)', () => {
    const repair = hosts.repair;
    const CODEX_PATH = '/Users/u/.codex/config.toml';
    const leftover = {
      host_id: 'codex-cli',
      status: 'removal_failed',
      removal: {
        host_id: 'codex-cli',
        server: {
          status: 'failed',
          code: 'CONFIG_READ_ONLY',
          retryable: true,
          path: CODEX_PATH,
        },
        skills: { status: 'absent', path: '/Users/u/.agents/skills' },
      },
    };

    it('an enabled host shows "repaired, restart {host}"', async () => {
      repairOutcomes = [{ host_id: 'codex-cli', status: 'repaired' }];
      mockIpc([grant('codex-cli', 'enabled'), grant('cursor', 'enabled')]);
      await renderMatrix();
      const line = await screen.findByTestId('agent-host-repair-codex-cli');
      expect(line).toHaveTextContent(
        repair.repaired.replaceAll('{{host}}', repair.codexHost)
      );
      expect(line).toHaveAttribute('role', 'status');
      expect(screen.queryByTestId('agent-host-repair-cursor')).toBeNull();
    });

    it('an enabled host whose entry could not be repaired shows the reason and the path', async () => {
      repairOutcomes = [
        {
          host_id: 'claude-desktop',
          status: 'repair_failed',
          code: 'CONFIG_MALFORMED',
          path: '/Users/u/claude.json',
        },
      ];
      mockIpc([grant('claude-desktop', 'enabled')]);
      await renderMatrix();
      const line = await screen.findByTestId(
        'agent-host-repair-claude-desktop'
      );
      expect(line).toHaveAttribute('data-kind', 'repair_failed');
      expect(line).toHaveTextContent(repair.reasons.CONFIG_MALFORMED);
      expect(line).toHaveTextContent('(/Users/u/claude.json)');
    });

    it('a revoked host shows its leftover after a remount, with Try again that retries only the removal', async () => {
      repairOutcomes = [leftover];
      retryRemoval = (host) => ({
        host_id: host,
        server: { status: 'removed', path: CODEX_PATH, backup_path: null },
        skills: { status: 'absent', path: '/Users/u/.agents/skills' },
      });
      mockIpc([grant('codex-cli', 'revoked')]);
      let view!: ReturnType<typeof render>;
      await act(async () => {
        view = render(<AgentHostMatrix agentAccessEnabled />);
      });
      view.unmount();
      await renderMatrix();
      const row = await screen.findByTestId(
        'agent-host-cleanup-codex-cli-server'
      );
      expect(row).toHaveAttribute('data-kind', 'leftover');
      expect(row).toHaveTextContent(CODEX_PATH);
      mockInvoke.mockClear();
      await act(async () => {
        fireEvent.click(
          screen.getByTestId('agent-host-cleanup-retry-codex-cli')
        );
      });
      expect(writes()).toEqual([
        [
          'kg:settings:revokeAssistant',
          { host_id: 'codex-cli', retry_removal: true },
        ],
      ]);
      await waitFor(() =>
        expect(
          screen.getByTestId('agent-host-cleanup-codex-cli-server')
        ).toHaveAttribute('data-kind', 'removed')
      );
    });

    it('a line shows only while the host state matches it', async () => {
      repairOutcomes = [
        { host_id: 'codex-cli', status: 'repaired' },
        { ...leftover, host_id: 'claude-desktop' },
      ];
      mockIpc([
        grant('codex-cli', 'revoked'),
        grant('claude-desktop', 'enabled'),
      ]);
      await renderMatrix();
      await screen.findByTestId('agent-host-row-codex-cli');
      expect(screen.queryByTestId('agent-host-repair-codex-cli')).toBeNull();
      expect(
        screen.queryByTestId('agent-host-cleanup-claude-desktop')
      ).toBeNull();
      expect(
        screen.queryByTestId('agent-host-repair-claude-desktop')
      ).toBeNull();
    });

    it('app:agent-host-grants-changed re-reads the outcomes (the launch job ran)', async () => {
      mockIpc([grant('codex-cli', 'enabled')]);
      await renderMatrix();
      expect(screen.queryByTestId('agent-host-repair-codex-cli')).toBeNull();
      repairOutcomes = [{ host_id: 'codex-cli', status: 'repaired' }];
      await act(async () => {
        listeners.get('app:agent-host-grants-changed')?.();
      });
      expect(
        await screen.findByTestId('agent-host-repair-codex-cli')
      ).toBeInTheDocument();
    });

    describe('a newer skill for Claude Desktop', () => {
      const outdated = { host_id: 'claude-desktop', status: 'skill_outdated' };

      /** The mock, with `kg:settings:revealSkillPack` answering `answer`. */
      function withReveal(grants: Grant[], answer: () => unknown) {
        mockIpc(grants);
        const base = mockInvoke.getMockImplementation()!;
        mockInvoke.mockImplementation(async (channel: string, params?: any) =>
          channel === 'kg:settings:revealSkillPack'
            ? answer()
            : base(channel, params)
        );
      }

      it('shows beside a repaired line; Save the new skill saves it, then the line goes', async () => {
        repairOutcomes = [
          { host_id: 'claude-desktop', status: 'repaired' },
          outdated,
        ];
        withReveal([grant('claude-desktop', 'enabled')], () => {
          repairOutcomes = [{ host_id: 'claude-desktop', status: 'repaired' }];
          return { success: true, data: true };
        });
        await renderMatrix();
        const line = await screen.findByTestId(
          'agent-host-skill-claude-desktop'
        );
        expect(line).toHaveTextContent(
          repair.skillOutdated.replaceAll('{{host}}', 'Claude Desktop')
        );
        expect(
          screen.getByTestId('agent-host-repair-claude-desktop')
        ).toHaveTextContent(
          repair.repaired.replaceAll('{{host}}', 'Claude Desktop')
        );

        await act(async () => {
          fireEvent.click(
            screen.getByRole('button', { name: repair.saveSkill })
          );
        });
        expect(
          mockInvoke.mock.calls.filter(
            ([channel]) => channel === 'kg:settings:revealSkillPack'
          )
        ).toHaveLength(1);
        await waitFor(() =>
          expect(
            screen.queryByTestId('agent-host-skill-claude-desktop')
          ).toBeNull()
        );
        expect(
          screen.getByTestId('agent-host-repair-claude-desktop')
        ).toBeInTheDocument();
      });

      it('a save that fails says so and keeps the button', async () => {
        repairOutcomes = [outdated];
        withReveal([grant('claude-desktop', 'enabled')], () => ({
          success: false,
          code: 'CONFIG_SYMLINK',
        }));
        await renderMatrix();
        await act(async () => {
          fireEvent.click(
            await screen.findByRole('button', { name: repair.saveSkill })
          );
        });
        expect(
          await screen.findByTestId('agent-host-skill-claude-desktop')
        ).toHaveTextContent(repair.skillNotSaved);
        expect(
          screen.getByRole('button', { name: repair.saveSkill })
        ).toBeEnabled();
      });

      it('is not shown for a host that is not enabled', async () => {
        repairOutcomes = [outdated];
        mockIpc([grant('claude-desktop', 'revoked')]);
        await renderMatrix();
        await screen.findByTestId('agent-host-row-claude-desktop');
        expect(
          screen.queryByTestId('agent-host-skill-claude-desktop')
        ).toBeNull();
        expect(
          screen.queryByTestId('agent-host-repair-claude-desktop')
        ).toBeNull();
      });
    });

    it('a failed read shows no line and keeps the matrix working', async () => {
      mockIpc([grant('codex-cli', 'enabled')]);
      const base = mockInvoke.getMockImplementation()!;
      mockInvoke.mockImplementation(async (channel: string, params?: any) =>
        channel === 'kg:settings:getAssistantRepairs'
          ? Promise.reject(new Error('down'))
          : base(channel, params)
      );
      await renderMatrix();
      expect(
        screen.getByTestId('agent-host-state-codex-cli')
      ).toHaveTextContent(hosts.state.enabled);
      expect(screen.queryByTestId('agent-host-repair-codex-cli')).toBeNull();
    });
  });

  it('has matching en and fr keys for the matrix', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
        : [prefix];
    expect(keys(fr.settings.integrations.mcp.hosts).sort()).toEqual(
      keys(hosts).sort()
    );
    // A label for every catalog tool.
    for (const entry of AGENT_CATALOG) {
      expect(Object.keys(hosts.tools)).toContain(entry.name);
    }
  });
});
