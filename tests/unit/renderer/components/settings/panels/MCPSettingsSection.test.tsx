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
  AGENT_ACCESS_SAMPLE_REQUEST_JSON,
  AGENT_ACCESS_SAMPLE_RESPONSE,
  AGENT_ACCESS_SAMPLE_RESPONSE_JSON,
} from '../../../../../../src/renderer/src/components/settings/panels/agentAccessDemystifierFixture';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

describe('MCPSettingsSection (Story 69.9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:get') {
        return { success: true, data: true };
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
                  env: {
                    PERSONALFLOW_DB_PATH:
                      '/Users/test/.personalflow/data/personalflow.db',
                  },
                },
              },
            }),
          },
        };
      }
      if (channel === 'kg:settings:update') {
        return {
          success: true,
          data: { setting: {}, audit_entry_id: 'audit-123' },
        };
      }
      return { success: true, data: null };
    });
  });

  it('renders AI Agent Access panel without MCP in the title', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const section = screen.getByTestId('mcp-settings-section');
    expect(section).toHaveTextContent('AI Agent Access');
    expect(section).not.toHaveTextContent('AI Agent Access (MCP)');
    expect(
      screen.queryByTestId('mcp-permission-toggles')
    ).not.toBeInTheDocument();
  });

  it('pins the data-flow sentence (en)', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    expect(screen.getByTestId('mcp-data-flow-sentence')).toHaveTextContent(
      "PersonalFLOW sends nothing itself. Whatever an assistant reads is sent to that assistant's AI provider."
    );
  });

  it('hosts agent-host and agent-activity slots', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    expect(screen.getByTestId('agent-host-settings-slot')).toBeInTheDocument();
    expect(screen.getByTestId('agent-activity-entry')).toBeInTheDocument();
  });

  it('opens consent dialog when enabling from off', async () => {
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:get') {
        return { success: true, data: false };
      }
      if (channel === 'kg:settings:getDatabaseInfo') {
        return { success: true, data: { database_path: '/test/path.db' } };
      }
      if (channel === 'kg:settings:update') {
        return {
          success: true,
          data: { setting: {}, audit_entry_id: 'audit-456' },
        };
      }
      return { success: true, data: null };
    });

    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
    });

    const dialog = await screen.findByTestId('agent-access-consent-dialog');
    expect(dialog).toBeInTheDocument();
    expect(
      within(dialog).getByTestId('agent-access-consent-you-can')
    ).toBeInTheDocument();

    // Confirm enable
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-access-confirm-enable'));
    });

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('kg:settings:update', {
        key: 'mcp_enabled',
        value: true,
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
        'audit-456'
      );
    });
    expect(screen.getByTestId('mcp-audit-entry-link')).toBeInTheDocument();
  });

  it('shows audit-failed copy when audit_entry_id is null', async () => {
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:get') {
        return { success: true, data: false };
      }
      if (channel === 'kg:settings:getDatabaseInfo') {
        return { success: true, data: {} };
      }
      if (channel === 'kg:settings:update') {
        return {
          success: true,
          data: { setting: {}, audit_entry_id: null },
        };
      }
      return { success: true, data: null };
    });

    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId('agent-access-confirm-enable'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
        'audit entry could not be recorded'
      );
    });
  });

  it('disables without consent dialog and shows MCP_DISABLED note', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-enabled-toggle'));
    });

    expect(
      screen.queryByTestId('agent-access-consent-dialog')
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('mcp-status-message')).toHaveTextContent(
        'MCP_DISABLED'
      );
    });
  });

  it('opens demystifier with pinned fixture sample', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-access-demystifier-open'));
    });

    const dialog = await screen.findByTestId('agent-access-demystifier-dialog');
    expect(
      within(dialog).getByTestId('agent-access-sample-request')
    ).toHaveTextContent('find-contacts');
    const responseText = within(dialog).getByTestId(
      'agent-access-sample-response'
    ).textContent;
    expect(responseText).toContain('Alex Rivera');
    expect(responseText).toContain('redacted_fields');
    expect(responseText).not.toContain('"email":');
    expect(responseText).not.toContain('"phone":');
    expect(responseText).not.toContain('"notes":');
  });

  it('expands and copies config snippet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });

    expect(screen.getByTestId('mcp-json-snippet')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-copy-button'));
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('personalflow');
  });

  it('toggle has an accessible aria-label', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    expect(screen.getByTestId('mcp-enabled-toggle')).toHaveAttribute(
      'aria-label',
      'Enable agent access'
    );
  });
});

describe('agentAccessDemystifierFixture', () => {
  it('matches the pinned request/response snapshots', () => {
    expect(AGENT_ACCESS_SAMPLE_REQUEST_JSON).toMatchSnapshot();
    expect(AGENT_ACCESS_SAMPLE_RESPONSE_JSON).toMatchSnapshot();
  });

  it('omits email, phone, and notes from sample contacts', () => {
    for (const contact of AGENT_ACCESS_SAMPLE_RESPONSE.contacts) {
      expect(contact).toHaveProperty('name');
      expect(contact).toHaveProperty('company');
      expect(contact).toHaveProperty('role');
      expect(contact).toHaveProperty('summary');
      expect(contact).not.toHaveProperty('email');
      expect(contact).not.toHaveProperty('phone');
      expect(contact).not.toHaveProperty('notes');
    }
    expect(AGENT_ACCESS_SAMPLE_RESPONSE._meta.redacted_fields).toEqual([
      'email',
      'phone',
      'notes',
    ]);
  });
});
