import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import { SettingsService } from '../../../src/services/kg/SettingsService';

// The facade imports 'node:fs'. One shared `stat` mock behind both the
// default and the named export: with two separate fns the test configured
// one while the facade, depending on interop, could read the other.
const mockStat = vi.hoisted(() => vi.fn());
vi.mock('node:fs', () => ({
  default: { promises: { stat: mockStat } },
  promises: { stat: mockStat },
}));

describe('SettingsService.getDatabaseInfo', () => {
  let settingsService: SettingsService;

  beforeEach(() => {
    vi.clearAllMocks();
    const mockEntityService = {
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } }),
      createEntity: vi.fn(),
    };
    settingsService = new SettingsService({} as any, mockEntityService);
  });

  it('should return database path, file size, and last modified', async () => {
    const mockDate = new Date('2026-02-15T10:00:00.000Z');
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      {
        size: 52428800, // 50 MB
        mtime: mockDate,
      }
    );

    const result = await settingsService.getDatabaseInfo(
      '/path/to/database.db'
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      database_path: '/path/to/database.db',
      file_size_bytes: 52428800,
      last_modified: '2026-02-15T10:00:00.000Z',
    });
  });

  it('echoes the main-process MCP launch details as flat fields (Story 70.5)', async () => {
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      {
        size: 1,
        mtime: new Date('2026-02-15T10:00:00.000Z'),
      }
    );

    const result = await settingsService.getDatabaseInfo(
      '/path/to/database.db',
      {
        server_path: '/app/dist-mcp/mcp/server.js',
        config_json: '{"mcpServers":{}}',
        claude_code_snippet:
          'claude mcp add personalflow -- node x --host claude-code',
        codex_snippet: '[mcp_servers.personalflow]',
        claude_desktop_snippet: '{"mcpServers":{"personalflow":{}}}',
        other_snippet: '{"mcpServers":{"personalflow":{"other":1}}}',
        skill_install_command: 'node x --install-skill /home/.agents/skills',
      }
    );

    expect(result.data).toMatchObject({
      mcp_server_path: '/app/dist-mcp/mcp/server.js',
      mcp_config_json: '{"mcpServers":{}}',
      mcp_claude_code_snippet:
        'claude mcp add personalflow -- node x --host claude-code',
      mcp_codex_snippet: '[mcp_servers.personalflow]',
      mcp_claude_desktop_snippet: '{"mcpServers":{"personalflow":{}}}',
      mcp_other_snippet: '{"mcpServers":{"personalflow":{"other":1}}}',
      mcp_skill_install_command: 'node x --install-skill /home/.agents/skills',
    });
  });

  it('still succeeds with no snippets and the refusal reason (Story 92.1)', async () => {
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      {
        size: 1,
        mtime: new Date('2026-02-15T10:00:00.000Z'),
      }
    );

    const result = await settingsService.getDatabaseInfo(
      '/path/to/database.db',
      { server_path: '/app/server.js', snippets_refused: 'translocated' }
    );

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      mcp_server_path: '/app/server.js',
      mcp_snippets_refused: 'translocated',
    });
    expect(result.data).not.toHaveProperty('mcp_config_json');
    expect(result.data).not.toHaveProperty('mcp_codex_snippet');
    expect(result.data).not.toHaveProperty('mcp_claude_desktop_snippet');
    expect(result.data).not.toHaveProperty('mcp_other_snippet');
    expect(result.data).not.toHaveProperty('mcp_skill_install_command');
  });

  it('should return error when file does not exist', async () => {
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('ENOENT: no such file or directory')
    );

    const result = await settingsService.getDatabaseInfo(
      '/nonexistent/path.db'
    );

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('should handle zero-byte database', async () => {
    const mockDate = new Date('2026-01-01T00:00:00.000Z');
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      {
        size: 0,
        mtime: mockDate,
      }
    );

    const result = await settingsService.getDatabaseInfo('/path/to/empty.db');

    expect(result.success).toBe(true);
    expect(result.data?.file_size_bytes).toBe(0);
  });
});
