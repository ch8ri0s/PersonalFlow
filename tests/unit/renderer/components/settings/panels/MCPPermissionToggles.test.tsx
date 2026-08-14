import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MCPPermissionToggles from '../../../../../../src/renderer/src/components/settings/panels/MCPPermissionToggles';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

describe('MCPPermissionToggles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockImplementation(
      async (channel: string, payload?: { key?: string }) => {
        if (channel === 'kg:settings:get') {
          // read/write on, delete off — mirrors production defaults
          return {
            success: true,
            data: payload?.key !== 'mcp_allow_delete',
          };
        }
        if (channel === 'kg:settings:update') {
          return { success: true, data: {} };
        }
        return { success: true, data: null };
      }
    );
  });

  it('renders the three permission toggles', async () => {
    await act(async () => {
      render(<MCPPermissionToggles mcpEnabled={true} />);
    });

    expect(screen.getByTestId('mcp-allow-read-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('mcp-allow-write-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('mcp-allow-delete-toggle')).toBeInTheDocument();
  });

  it('loads stored values (delete off by default)', async () => {
    await act(async () => {
      render(<MCPPermissionToggles mcpEnabled={true} />);
    });

    expect(screen.getByTestId('mcp-allow-read-toggle')).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByTestId('mcp-allow-delete-toggle')).toHaveAttribute(
      'aria-checked',
      'false'
    );
  });

  it('disables all toggles when MCP is disabled', async () => {
    await act(async () => {
      render(<MCPPermissionToggles mcpEnabled={false} />);
    });

    expect(screen.getByTestId('mcp-allow-read-toggle')).toBeDisabled();
    expect(screen.getByTestId('mcp-allow-write-toggle')).toBeDisabled();
    expect(screen.getByTestId('mcp-allow-delete-toggle')).toBeDisabled();
  });

  it('updates the matching setting when a toggle is clicked', async () => {
    await act(async () => {
      render(<MCPPermissionToggles mcpEnabled={true} />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-allow-delete-toggle'));
    });

    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:update', {
      key: 'mcp_allow_delete',
      value: true,
    });
  });

  it('shows a note after toggling a permission', async () => {
    await act(async () => {
      render(<MCPPermissionToggles mcpEnabled={true} />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('mcp-allow-write-toggle'));
    });

    expect(screen.getByTestId('mcp-permission-note')).toBeInTheDocument();
  });

  it('every toggle has an accessible label', async () => {
    await act(async () => {
      render(<MCPPermissionToggles mcpEnabled={true} />);
    });

    for (const id of [
      'mcp-allow-read-toggle',
      'mcp-allow-write-toggle',
      'mcp-allow-delete-toggle',
    ]) {
      expect(screen.getByTestId(id)).toHaveAttribute('aria-label');
    }
  });
});
