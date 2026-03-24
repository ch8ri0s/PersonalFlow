import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MCPSettingsSection from '../../../../../../src/renderer/src/components/settings/panels/MCPSettingsSection';

// Build a typed reference to the mocked invoke
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

describe('MCPSettingsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default mock: mcp_enabled = true, db path available
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:get') {
        return { success: true, data: true };
      }
      if (channel === 'kg:settings:get-database-info') {
        return {
          success: true,
          data: {
            database_path: '/Users/test/.personalflow/data/personalflow.db',
          },
        };
      }
      if (channel === 'kg:settings:update') {
        return { success: true, data: {} };
      }
      return { success: true, data: null };
    });
  });

  // ─── Rendering ───────────────────────────────────────────

  it('renders the MCP settings section with toggle and description', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    expect(screen.getByTestId('mcp-settings-section')).toBeInTheDocument();
    expect(screen.getByTestId('mcp-enabled-toggle')).toBeInTheDocument();
    expect(
      screen.getByTestId('mcp-data-access-description')
    ).toBeInTheDocument();
  });

  it('renders the config section collapsed by default', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    expect(screen.getByTestId('mcp-config-section')).toBeInTheDocument();
    expect(screen.queryByTestId('mcp-json-snippet')).not.toBeInTheDocument();
  });

  it('expands config snippet section when toggle clicked', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const configToggle = screen.getByTestId('mcp-config-toggle');
    await act(async () => {
      fireEvent.click(configToggle);
    });

    expect(screen.getByTestId('mcp-json-snippet')).toBeInTheDocument();
  });

  it('renders status badge as Enabled when mcp_enabled is true', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const badge = screen.getByTestId('mcp-status-badge');
    expect(badge).toHaveTextContent('Enabled');
  });

  it('renders status badge as Disabled when mcp_enabled is false', async () => {
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:get') {
        return { success: true, data: false };
      }
      if (channel === 'kg:settings:get-database-info') {
        return { success: true, data: { database_path: '/test/path.db' } };
      }
      return { success: true, data: null };
    });

    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const badge = screen.getByTestId('mcp-status-badge');
    expect(badge).toHaveTextContent('Disabled');
  });

  // ─── Toggle Behavior ────────────────────────────────────

  it('calls kg:settings:update when toggle is clicked', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const toggle = screen.getByTestId('mcp-enabled-toggle');
    await act(async () => {
      fireEvent.click(toggle);
    });

    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:update', {
      key: 'mcp_enabled',
      value: false,
    });
  });

  it('shows enable confirmation message after toggling on', async () => {
    // Start disabled
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:get') {
        return { success: true, data: false };
      }
      if (channel === 'kg:settings:get-database-info') {
        return { success: true, data: { database_path: '/test/path.db' } };
      }
      if (channel === 'kg:settings:update') {
        return { success: true, data: {} };
      }
      return { success: true, data: null };
    });

    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const toggle = screen.getByTestId('mcp-enabled-toggle');
    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(screen.getByTestId('mcp-status-message')).toBeInTheDocument();
    });
  });

  it('shows disable note after toggling off', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const toggle = screen.getByTestId('mcp-enabled-toggle');
    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(screen.getByTestId('mcp-status-message')).toBeInTheDocument();
    });
  });

  // ─── Copy to Clipboard ──────────────────────────────────

  it('renders copy button for mcp.json snippet when expanded', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });

    expect(screen.getByTestId('mcp-copy-button')).toBeInTheDocument();
  });

  it('copies mcp.json snippet to clipboard on click', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText },
    });

    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });

    const copyButton = screen.getByTestId('mcp-copy-button');
    await act(async () => {
      fireEvent.click(copyButton);
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    const calledWith = writeText.mock.calls[0][0];
    expect(calledWith).toContain('personalflow');
    expect(calledWith).toContain('PERSONALFLOW_DB_PATH');
  });

  // ─── i18n ───────────────────────────────────────────────

  it('uses i18n keys for all user-facing text (translated values present)', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    // Keys resolve to actual translated values from i18n-setup.ts
    const section = screen.getByTestId('mcp-settings-section');
    expect(section).toHaveTextContent('AI Agent Access (MCP)');
    expect(section).toHaveTextContent(
      'Allow AI agents to read and write your contact data'
    );
    expect(section).toHaveTextContent(
      'AI agents can create, read, update, and search'
    );
  });

  // ─── Accessibility ──────────────────────────────────────

  it('toggle has an accessible aria-label', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const toggle = screen.getByTestId('mcp-enabled-toggle');
    expect(toggle).toHaveAttribute('aria-label');
  });

  it('section is keyboard navigable (toggle has id for label association)', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    const toggle = screen.getByTestId('mcp-enabled-toggle');
    expect(toggle).toHaveAttribute('id', 'mcp-enabled-toggle');
  });

  // ─── Database path in snippet ───────────────────────────

  it('includes actual database path in mcp.json snippet', async () => {
    await act(async () => {
      render(<MCPSettingsSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-config-toggle'));
    });

    const snippet = screen.getByTestId('mcp-json-snippet');
    expect(snippet).toHaveTextContent(
      '/Users/test/.personalflow/data/personalflow.db'
    );
  });
});
