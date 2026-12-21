// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Agent Access panel (Story 69.9).
 *
 * Copy assertions read the SHIPPED locale files and the demystifier sample is
 * checked against the real `mapEntityToContact` run through the real response
 * filter (Story 72.4), so these tests fail when the product drifts — not when
 * a copy of itself does.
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
import MCPSettingsSection from '../../../../../../src/renderer/src/components/settings/panels/MCPSettingsSection';
import {
  AGENT_ACCESS_SAMPLE_ENTITIES,
  AGENT_ACCESS_SAMPLE_REQUEST,
  AGENT_ACCESS_SAMPLE_REQUEST_JSON,
  AGENT_ACCESS_SAMPLE_RESPONSE,
  AGENT_ACCESS_SAMPLE_RESPONSE_JSON,
} from '../../../../../../src/renderer/src/components/settings/panels/agentAccessDemystifierFixture';
import { SETTINGS_NAVIGATE_EVENT } from '../../../../../../src/renderer/src/pages/settings/settingsNavigation';
import {
  mapEntityToContact,
  textResponse,
} from '../../../../../../src/mcp/utils';
import { applyResponseFilter } from '../../../../../../src/mcp/catalog/responseFilter';
import { DEFAULT_REDACTED_FIELDS } from '../../../../../../src/shared/agentSurface/agentHostGrant';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../../src/renderer/src/i18n/locales/fr.json';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const enMcp = en.settings.integrations.mcp;

type UpdateResponse = unknown | (() => Promise<unknown>);

function mockIpc(options: {
  enabled?: boolean;
  update?: UpdateResponse;
  allow?: Record<string, unknown>;
  /** Replaces the `getDatabaseInfo` payload (Story 92.1 refusal cases). */
  dbInfo?: Record<string, unknown>;
}) {
  const {
    enabled = true,
    update = {
      success: true,
      data: {
        setting: {},
        audit_entry_id: 'audit-123',
        audit_status: 'recorded',
      },
    },
    allow = {},
    dbInfo,
  } = options;
  mockInvoke.mockImplementation(
    async (channel: string, params?: { key?: string }) => {
      if (channel === 'kg:settings:get') {
        if (params?.key === 'mcp_enabled')
          return { success: true, data: enabled };
        if (params?.key && params.key in allow) {
          return { success: true, data: allow[params.key] };
        }
        return { success: true, data: null };
      }
      if (channel === 'kg:settings:getDatabaseInfo') {
        if (dbInfo) return { success: true, data: dbInfo };
        return {
          success: true,
          data: {
            database_path: '/Users/test/.personalflow/data/personalflow.db',
            mcp_claude_code_snippet:
              'claude mcp add --scope user personalflow -- node /app/dist-mcp/mcp/server.js --descriptor /ud/agent-ledger/descriptor.json --host claude-code --profile full',
            mcp_codex_snippet:
              '[mcp_servers.personalflow]\ncommand = "node"\nargs = ["/app/dist-mcp/mcp/server.js", "--descriptor", "/ud/agent-ledger/descriptor.json", "--host", "codex-cli", "--profile", "full"]',
            mcp_config_json: JSON.stringify({
              mcpServers: {
                personalflow: {
                  command: 'node',
                  args: ['/app/dist-mcp/mcp/server.js'],
                },
              },
            }),
          },
        };
      }
      if (channel === 'kg:privacy:listAgentHostGrants') {
        return { success: true, data: [] };
      }
      if (channel === 'kg:settings:update') {
        return typeof update === 'function'
          ? (update as () => Promise<unknown>)()
          : update;
      }
      return { success: true, data: null };
    }
  );
}

async function renderPanel() {
  await act(async () => {
    render(<MCPSettingsSection />);
  });
}

async function enableThroughConsent() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
  });
  await act(async () => {
    fireEvent.click(await screen.findByTestId('agent-access-confirm-enable'));
  });
}

function updateCalls() {
  return mockInvoke.mock.calls.filter(
    ([channel, params]) =>
      channel === 'kg:settings:update' &&
      (params as { key?: string })?.key === 'mcp_enabled'
  );
}

/** Text of `root` excluding <pre> and <code> (technical snippets). */
function proseText(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('pre, code').forEach((node) => node.remove());
  return clone.textContent ?? '';
}

describe('MCPSettingsSection (Story 69.9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIpc({});
  });

  it('renders the AI Agent Access panel', async () => {
    await renderPanel();
    expect(screen.getByTestId('mcp-settings-section')).toHaveTextContent(
      'AI Agent Access'
    );
  });

  it('shows the data-flow sentence from the shipped en.json', async () => {
    await renderPanel();
    expect(screen.getByTestId('mcp-data-flow-sentence')).toHaveTextContent(
      enMcp.dataFlowSentence
    );
  });

  it('Story 70.6: says the app keeps running in the system tray while access is on', async () => {
    await renderPanel();
    expect(
      await screen.findByTestId('mcp-keeps-running-in-tray')
    ).toHaveTextContent(enMcp.keepsRunningInTray);
  });

  it('Story 70.6: no system-tray sentence while access is off', async () => {
    mockIpc({ enabled: false });
    await renderPanel();
    expect(
      screen.queryByTestId('mcp-keeps-running-in-tray')
    ).not.toBeInTheDocument();
  });

  it('hosts the agent-host matrix and the agent-activity entry', async () => {
    await renderPanel();
    expect(screen.getByTestId('agent-host-matrix')).toBeInTheDocument();
    expect(screen.getByTestId('agent-activity-entry')).toBeInTheDocument();
  });

  it('shows no "MCP" outside snippets except the literal MCP_DISABLED', async () => {
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });
    // Disable (no audit outcome → plain note naming MCP_DISABLED) so the
    // status line is on screen too.
    mockIpc({ update: { success: true, data: {} } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
    });
    await waitFor(() =>
      expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
        enMcp.disableNote
      )
    );

    const prose = proseText(screen.getByTestId('mcp-settings-section'));
    expect(prose.replaceAll('MCP_DISABLED', '')).not.toMatch(/mcp/i);
    // The snippet itself still carries the technical names.
    expect(screen.getByTestId('mcp-json-snippet')).toHaveTextContent(
      'mcpServers'
    );
  });

  describe('enable', () => {
    beforeEach(() => mockIpc({ enabled: false }));

    it('opens the consent dialog, then links the recorded audit entry', async () => {
      mockIpc({
        enabled: false,
        update: {
          success: true,
          data: {
            setting: {},
            audit_entry_id: 'audit-456',
            audit_status: 'recorded',
          },
        },
      });
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });

      const dialog = await screen.findByTestId('agent-access-consent-dialog');
      expect(
        within(dialog).getByTestId('agent-access-consent-you-can')
      ).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByTestId('agent-access-confirm-enable'));
      });

      expect(mockInvoke).toHaveBeenCalledWith('kg:settings:update', {
        key: 'mcp_enabled',
        value: true,
      });
      const status = await screen.findByTestId('mcp-audit-entry-link');
      expect(status).toHaveTextContent(enMcp.viewAuditEntry);
      // A human label (time), never the raw entry id.
      expect(screen.getByTestId('mcp-status-message')).not.toHaveTextContent(
        'audit-456'
      );
      expect(screen.getByTestId('mcp-status-badge')).toHaveTextContent(
        enMcp.enabled
      );
    });

    it('lists what assistants receive, never receive by default, and can change', async () => {
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });
      const dialog = await screen.findByTestId('agent-access-consent-dialog');

      const receives = within(dialog).getByTestId(
        'agent-access-consent-receives'
      );
      expect(receives).toHaveTextContent(enMcp.consent.receivesProfile);
      expect(receives).toHaveTextContent(enMcp.consent.receivesDetails);
      expect(receives).toHaveTextContent(enMcp.consent.receivesRelationships);
      expect(
        within(dialog).getByTestId('agent-access-consent-changes')
      ).toHaveTextContent(enMcp.consent.changesWrite);
      // Story 72.4 (DW-288): the filter now keeps the "never receives by
      // default" promise, one line per default redaction kind.
      const never = within(dialog).getByTestId('agent-access-consent-never');
      expect(never).toHaveTextContent(enMcp.consent.neverTitle);
      expect(within(never).getAllByRole('listitem')).toHaveLength(
        DEFAULT_REDACTED_FIELDS.length
      );
      for (const key of [
        'neverEmail',
        'neverPhone',
        'neverNotes',
        'neverObservations',
      ] as const) {
        // eslint-disable-next-line security/detect-object-injection -- fixed keys
        expect(never).toHaveTextContent(enMcp.consent[key]);
      }
      expect(receives.textContent).not.toMatch(/email|phone/i);
    });

    it('sends exactly one update when Confirm is clicked twice', async () => {
      let release: (value: unknown) => void = () => undefined;
      mockIpc({
        enabled: false,
        update: () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      });
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });
      const confirm = await screen.findByTestId('agent-access-confirm-enable');

      await act(async () => {
        fireEvent.click(confirm);
        fireEvent.click(confirm);
      });
      expect(updateCalls()).toHaveLength(1);

      await act(async () => {
        release({ success: true, data: {} });
      });
    });

    it('shows the audit-failed copy when audit_entry_id is null', async () => {
      mockIpc({
        enabled: false,
        update: {
          success: true,
          data: { setting: {}, audit_entry_id: null, audit_status: 'failed' },
        },
      });
      await renderPanel();
      await enableThroughConsent();

      await waitFor(() =>
        expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
          enMcp.enableConfirmationAuditFailed
        )
      );
      expect(screen.queryByTestId('mcp-audit-entry-link')).toBeNull();
    });

    it('shows the plain confirmation for a no-op save', async () => {
      mockIpc({
        enabled: false,
        update: {
          success: true,
          data: {
            setting: {},
            audit_entry_id: null,
            audit_status: 'unchanged',
          },
        },
      });
      await renderPanel();
      await enableThroughConsent();

      await waitFor(() =>
        expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
          enMcp.enableConfirmation
        )
      );
      expect(screen.queryByTestId('mcp-audit-entry-link')).toBeNull();
    });

    it.each([
      [
        'resolves success:false',
        { success: false, error: 'SERVICE_UNAVAILABLE' },
      ],
      ['throws', 'throw'],
    ])(
      'keeps the switch off and shows an error when the write %s',
      async (_label, outcome) => {
        mockIpc({
          enabled: false,
          update:
            outcome === 'throw'
              ? () => Promise.reject(new Error('ipc down'))
              : outcome,
        });
        await renderPanel();
        await enableThroughConsent();

        await waitFor(() =>
          expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
            enMcp.updateFailed
          )
        );
        expect(screen.getByTestId('mcp-enabled-toggle')).toHaveAttribute(
          'aria-checked',
          'false'
        );
        expect(screen.getByTestId('mcp-status-badge')).toHaveTextContent(
          enMcp.disabled
        );
      }
    );
  });

  describe('disable', () => {
    it('skips the consent dialog and links the audit entry', async () => {
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });

      expect(
        screen.queryByTestId('agent-access-consent-dialog')
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByTestId('mcp-audit-entry-link')).toBeInTheDocument()
      );
      expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
        'Connected assistants are refused from their next call'
      );
    });

    it('admits the audit could not be recorded', async () => {
      mockIpc({
        update: {
          success: true,
          data: { setting: {}, audit_entry_id: null, audit_status: 'failed' },
        },
      });
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });

      await waitFor(() =>
        expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
          enMcp.disableNoteAuditFailed
        )
      );
      expect(screen.queryByTestId('mcp-audit-entry-link')).toBeNull();
    });
  });

  it('announces status through a polite live region', async () => {
    await renderPanel();
    const status = screen.getByTestId('mcp-status-message');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });

  it('opens the recorded entry in Privacy → Audit Log, and Agent Activity in its tab (71.6)', async () => {
    const onNavigate = vi.fn();
    window.addEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
    try {
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });
      fireEvent.click(await screen.findByTestId('mcp-audit-entry-link'));
      fireEvent.click(screen.getByTestId('agent-activity-entry'));

      expect(onNavigate.mock.calls.map(([event]) => event.detail)).toEqual([
        { tab: 'privacy', section: 'audit', entryId: 'audit-123' },
        { tab: 'agentActivity' },
      ]);
    } finally {
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
    }
  });

  describe('What assistants may do (Story 71.4: the host matrix)', () => {
    it('lists hosts through kg:privacy, never an mcp_allow_* setting, and has no interim switches', async () => {
      await renderPanel();
      await waitFor(() =>
        expect(
          mockInvoke.mock.calls.some(
            ([channel]) => channel === 'kg:privacy:listAgentHostGrants'
          )
        ).toBe(true)
      );
      const settingKeys = mockInvoke.mock.calls
        .filter(([channel]) => channel === 'kg:settings:get')
        .map(([, params]) => (params as { key?: string })?.key);
      expect(settingKeys.some((key) => key?.startsWith('mcp_allow'))).toBe(
        false
      );
      expect(screen.queryByTestId('mcp-permission-toggles')).toBeNull();
      expect(screen.queryByTestId('mcp-allow-read-toggle')).toBeNull();
      expect(await screen.findByTestId('agent-host-empty')).toHaveTextContent(
        enMcp.hosts.empty
      );
    });

    it('promises call-time effect, not a reconnect, in en and fr', () => {
      for (const locale of [en, fr]) {
        const hosts = locale.settings.integrations.mcp.hosts;
        expect(hosts.description).not.toMatch(/reconn/i);
        expect(hosts.notes.saved).not.toMatch(/reconn/i);
      }
    });
  });

  it('opens the demystifier with the real find-contacts shape', async () => {
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-access-demystifier-open'));
    });

    const dialog = await screen.findByTestId('agent-access-demystifier-dialog');
    expect(
      within(dialog).getByTestId('agent-access-sample-request').textContent
    ).toBe(AGENT_ACCESS_SAMPLE_REQUEST_JSON);
    expect(
      within(dialog).getByTestId('agent-access-sample-response').textContent
    ).toBe(AGENT_ACCESS_SAMPLE_RESPONSE_JSON);
  });

  it('expands and copies the config snippet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await renderPanel();

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-copy-button'));
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('personalflow');
  });

  it('offers the skills link in the expanded snippet panel (Story 92.2)', async () => {
    await renderPanel();
    expect(screen.queryByRole('button', { name: enMcp.skill.link })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });

    expect(
      within(screen.getByTestId('mcp-config-section')).getByRole('button', {
        name: enMcp.skill.link,
      })
    ).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('shows copyable Claude Code and Codex snippets from the main process (Story 70.5)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });

    const claude = screen.getByTestId('mcp-claude-code-snippet');
    const codex = screen.getByTestId('mcp-codex-snippet');
    for (const flag of ['--host', '--profile', '--descriptor']) {
      expect(claude.textContent).toContain(flag);
      expect(codex.textContent).toContain(flag);
    }
    expect(claude.textContent).toContain('claude-code');
    expect(codex.textContent).toContain('codex-cli');
    expect(screen.getByTestId('mcp-named-host-note')).toHaveTextContent(
      enMcp.namedHostNote
    );
    expect(screen.getByTestId('mcp-codex-copy-button')).toHaveAttribute(
      'aria-label',
      `Copy ${enMcp.codexTitle}`
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-claude-code-copy-button'));
    });
    expect(writeText).toHaveBeenCalledWith(claude.textContent);
  });

  it.each([
    ['translocated', enMcp.snippetsRefused.translocated],
    ['unstable-path', enMcp.snippetsRefused.unstablePath],
  ])(
    'shows the refusal note instead of any snippet when the launch path is %s (Story 92.1)',
    async (reason, copy) => {
      mockIpc({
        dbInfo: {
          database_path: '/Users/test/.personalflow/data/personalflow.db',
          mcp_server_path: '/x/server.js',
          mcp_snippets_refused: reason,
        },
      });
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-config-toggle'));
      });

      const note = screen.getByTestId('mcp-snippets-refused');
      expect(note).toHaveTextContent(copy);
      expect(note).toHaveAttribute('data-reason', reason);
      // The placeholder mcp.json fallback must not stand in for a refusal.
      expect(screen.queryByTestId('mcp-json-snippet')).toBeNull();
      expect(screen.queryByTestId('mcp-claude-code-snippet')).toBeNull();
      expect(screen.queryByTestId('mcp-codex-snippet')).toBeNull();
      expect(screen.queryByTestId('mcp-named-host-note')).toBeNull();
      // Nor the proxy path, which moves with the app.
      expect(screen.queryByTestId('mcp-server-path')).toBeNull();
    }
  );

  it('ships the refusal copy in French too (Story 92.1)', () => {
    const frMcp = fr.settings.integrations.mcp;
    expect(frMcp.snippetsRefused.translocated).toBeTruthy();
    expect(frMcp.snippetsRefused.unstablePath).toBeTruthy();
    expect(frMcp.snippetsRefused.translocated).not.toBe(
      enMcp.snippetsRefused.translocated
    );
  });

  it('toggle has an accessible aria-label', async () => {
    await renderPanel();
    expect(screen.getByTestId('mcp-enabled-toggle')).toHaveAttribute(
      'aria-label',
      enMcp.toggleLabel
    );
  });
});

describe('shipped data-flow sentence (AC: pinned en + fr)', () => {
  it('matches the exact AC strings in en.json and fr.json', () => {
    expect(en.settings.integrations.mcp.dataFlowSentence).toBe(
      "PersonalFLOW sends nothing itself. Whatever an assistant reads is sent to that assistant's AI provider."
    );
    expect(fr.settings.integrations.mcp.dataFlowSentence).toBe(
      "PersonalFLOW n'envoie rien lui-même. Tout ce qu'un assistant lit est envoyé au fournisseur d'IA de cet assistant."
    );
  });
});

describe('agentAccessDemystifierFixture', () => {
  /** What `find-contacts` really returns for the sample, through the filter. */
  function filteredSample() {
    const contacts = AGENT_ACCESS_SAMPLE_ENTITIES.map((entity) =>
      mapEntityToContact(entity)
    );
    const result = applyResponseFilter(
      { name: 'find-contacts' },
      textResponse({ contacts, total: contacts.length }),
      { redacted_fields: DEFAULT_REDACTED_FIELDS, summaries_only: false }
    );
    return JSON.parse(result.content[0].text);
  }

  it('the response equals the real response filter output under the defaults (drift gate, 72.4)', () => {
    const real = filteredSample();
    expect(AGENT_ACCESS_SAMPLE_RESPONSE).toEqual(real);
    // Same keys in the same order, so the rendered JSON is the real text.
    expect(AGENT_ACCESS_SAMPLE_RESPONSE_JSON).toBe(
      JSON.stringify(real, null, 2)
    );
    expect(AGENT_ACCESS_SAMPLE_RESPONSE_JSON).not.toContain('@acme.example');
  });

  it('uses the MCP tools/call request shape', () => {
    expect(AGENT_ACCESS_SAMPLE_REQUEST.method).toBe('tools/call');
    expect(AGENT_ACCESS_SAMPLE_REQUEST.params.name).toBe('find-contacts');
  });

  it('pins the rendered sample JSON', () => {
    expect(AGENT_ACCESS_SAMPLE_REQUEST_JSON).toMatchInlineSnapshot(`
      "{
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
          "name": "find-contacts",
          "arguments": {
            "query": "Acme",
            "limit": 2
          }
        }
      }"
    `);
    expect(AGENT_ACCESS_SAMPLE_RESPONSE_JSON).toMatchInlineSnapshot(`
      "{
        "contacts": [
          {
            "id": "ent_sample_001",
            "first_name": "Alex",
            "last_name": "Rivera",
            "company": "Acme Corp",
            "job_title": "VP Engineering",
            "tags": [
              "partner"
            ]
          },
          {
            "id": "ent_sample_002",
            "first_name": "Sam",
            "last_name": "Okonkwo",
            "company": "Acme Corp",
            "job_title": "Product Lead",
            "tags": []
          }
        ],
        "total": 2,
        "via": "PersonalFLOW",
        "entity_refs": [
          {
            "id": "ent_sample_001",
            "type": "Contact"
          },
          {
            "id": "ent_sample_002",
            "type": "Contact"
          }
        ],
        "omitted_fields": [
          "email",
          "phone",
          "notes",
          "observations"
        ],
        "summaries_only": false
      }"
    `);
  });

  it('Story 92.7: approving a pending host in the matrix shows agent access on (no stale Off switch)', async () => {
    mockIpc({ enabled: false });
    const base = mockInvoke.getMockImplementation() as (
      channel: string,
      params?: unknown
    ) => Promise<unknown>;
    let approved = false;
    mockInvoke.mockImplementation(async (channel: string, params?: unknown) => {
      if (channel === 'kg:privacy:listAgentHostGrants') {
        return {
          success: true,
          data: [
            {
              host_id: 'other-assistant',
              state: approved ? 'enabled' : 'pending',
              display_name: null,
              tool_modes: [],
              merge_mode: 'off',
              redacted_fields: [],
              summaries_only: false,
            },
          ],
        };
      }
      if (channel === 'kg:settings:approveAssistant') {
        approved = true;
        return {
          success: true,
          data: {
            consent: { status: 'granted', outcome: 'created' },
            access: { status: 'turned_on' },
          },
        };
      }
      return base(channel, params);
    });
    await renderPanel();
    expect(screen.getByTestId('mcp-enabled-toggle')).toHaveAttribute(
      'aria-checked',
      'false'
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-host-enable-other-assistant'));
    });
    await screen.findByRole('alertdialog');
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', {
          name: en.onboarding.assistant.approve.confirm,
        })
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId('mcp-enabled-toggle')).toHaveAttribute(
        'aria-checked',
        'true'
      )
    );
    // Only the approval was written: no settings update from the renderer.
    expect(
      mockInvoke.mock.calls.filter(
        ([channel]) => channel === 'kg:settings:update'
      )
    ).toEqual([]);
  });
});
