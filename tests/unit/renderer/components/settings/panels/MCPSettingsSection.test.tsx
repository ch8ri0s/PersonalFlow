// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Agent Access panel (Story 69.9).
 *
 * Copy assertions read the SHIPPED locale files and the demystifier sample is
 * checked against the real `mapEntityToContact`, so these tests fail when the
 * product drifts — not when a copy of itself does.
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
import { mapEntityToContact } from '../../../../../../src/mcp/utils';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../../src/renderer/src/i18n/locales/fr.json';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const enMcp = en.settings.integrations.mcp;

type UpdateResponse = unknown | (() => Promise<unknown>);

function mockIpc(options: {
  enabled?: boolean;
  update?: UpdateResponse;
  allow?: Record<string, unknown>;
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
        return {
          success: true,
          data: {
            database_path: '/Users/test/.personalflow/data/personalflow.db',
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

  it('hosts agent-host and agent-activity slots', async () => {
    await renderPanel();
    expect(screen.getByTestId('agent-host-settings-slot')).toBeInTheDocument();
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

    it('lists what assistants actually receive and can change today', async () => {
      await renderPanel();
      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
      });
      const dialog = await screen.findByTestId('agent-access-consent-dialog');

      const receives = within(dialog).getByTestId(
        'agent-access-consent-receives'
      );
      expect(receives).toHaveTextContent(enMcp.consent.receivesEmail);
      expect(receives).toHaveTextContent(enMcp.consent.receivesDetails);
      expect(receives).toHaveTextContent(enMcp.consent.receivesRelationships);
      expect(receives).toHaveTextContent(enMcp.consent.receivesNoteTitles);
      expect(
        within(dialog).getByTestId('agent-access-consent-changes')
      ).toHaveTextContent(enMcp.consent.changesWrite);
      // The false "never receives email/phone/notes" promise is gone (72.4).
      expect(
        within(dialog).queryByTestId('agent-access-consent-never')
      ).not.toBeInTheDocument();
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

  it('asks the page to open Privacy → Audit Log on the recorded entry', async () => {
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
        { tab: 'privacy', section: 'audit' },
      ]);
    } finally {
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
    }
  });

  describe('What assistants may do (interim toggles, D3)', () => {
    it('shows the stored mcp_allow_* state', async () => {
      mockIpc({ allow: { mcp_allow_delete: true, mcp_allow_write: false } });
      await renderPanel();

      await waitFor(() =>
        expect(screen.getByTestId('mcp-allow-delete-toggle')).toHaveAttribute(
          'aria-checked',
          'true'
        )
      );
      expect(screen.getByTestId('mcp-allow-write-toggle')).toHaveAttribute(
        'aria-checked',
        'false'
      );
      expect(screen.getByTestId('mcp-allow-read-toggle')).toHaveAttribute(
        'aria-checked',
        'true'
      );
    });

    it('writes the key and explains when it takes effect', async () => {
      mockIpc({ update: { success: true, data: {} } });
      await renderPanel();

      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-allow-write-toggle'));
      });
      expect(mockInvoke).toHaveBeenCalledWith('kg:settings:update', {
        key: 'mcp_allow_write',
        value: false,
      });
      expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
        enMcp.permissions.disabledNote
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-allow-read-toggle'));
      });
      expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
        enMcp.permissions.readDisabledNote
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-allow-delete-toggle'));
      });
      expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
        enMcp.permissions.enabledNote
      );
    });

    it('leaves the switch unchanged and says so when the write fails', async () => {
      mockIpc({ update: { success: false, error: 'nope' } });
      await renderPanel();

      await act(async () => {
        fireEvent.click(screen.getByTestId('mcp-allow-delete-toggle'));
      });
      expect(screen.getByTestId('mcp-allow-delete-toggle')).toHaveAttribute(
        'aria-checked',
        'false'
      );
      expect(screen.getByTestId('mcp-permission-note')).toHaveTextContent(
        enMcp.permissions.updateFailed
      );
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
  it('response contacts equal the real mapEntityToContact output (CA-8 drift gate)', () => {
    const real = AGENT_ACCESS_SAMPLE_ENTITIES.map((entity) =>
      mapEntityToContact(entity)
    );
    expect(AGENT_ACCESS_SAMPLE_RESPONSE.contacts).toEqual(real);
    for (const [
      index,
      contact,
    ] of AGENT_ACCESS_SAMPLE_RESPONSE.contacts.entries()) {
      // eslint-disable-next-line security/detect-object-injection -- index from entries()
      expect(Object.keys(contact).sort()).toEqual(
        Object.keys(real[index]).sort()
      );
    }
    expect(AGENT_ACCESS_SAMPLE_RESPONSE.total).toBe(real.length);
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
            ],
            "emails": [
              "alex.rivera@acme.example"
            ]
          },
          {
            "id": "ent_sample_002",
            "first_name": "Sam",
            "last_name": "Okonkwo",
            "company": "Acme Corp",
            "job_title": "Product Lead",
            "tags": [],
            "emails": [
              "sam@acme.example"
            ]
          }
        ],
        "total": 2
      }"
    `);
  });
});
