import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import { SettingsService } from '../../../src/services/kg/SettingsService';

vi.mock('fs', () => ({
  default: {
    promises: {
      stat: vi.fn(),
    },
  },
  promises: {
    stat: vi.fn(),
  },
}));

describe('SettingsService.getDatabaseInfo', () => {
  let settingsService: SettingsService;

  beforeEach(() => {
    vi.clearAllMocks();
    const mockEntityService = {
      queryEntities: vi.fn().mockResolvedValue({ success: true, data: { entities: [] } }),
      createEntity: vi.fn(),
    };
    settingsService = new SettingsService(
      {} as any,
      mockEntityService
    );
  });

  it('should return database path, file size, and last modified', async () => {
    const mockDate = new Date('2026-02-15T10:00:00.000Z');
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      size: 52428800, // 50 MB
      mtime: mockDate,
    });

    const result = await settingsService.getDatabaseInfo('/path/to/database.db');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      database_path: '/path/to/database.db',
      file_size_bytes: 52428800,
      last_modified: '2026-02-15T10:00:00.000Z',
    });
  });

  it('should return error when file does not exist', async () => {
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('ENOENT: no such file or directory')
    );

    const result = await settingsService.getDatabaseInfo('/nonexistent/path.db');

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('should handle zero-byte database', async () => {
    const mockDate = new Date('2026-01-01T00:00:00.000Z');
    (fs.promises.stat as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      size: 0,
      mtime: mockDate,
    });

    const result = await settingsService.getDatabaseInfo('/path/to/empty.db');

    expect(result.success).toBe(true);
    expect(result.data?.file_size_bytes).toBe(0);
  });
});
