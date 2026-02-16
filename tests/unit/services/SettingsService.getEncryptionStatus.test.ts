import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SettingsService } from '../../../src/services/kg/SettingsService';

describe('SettingsService.getEncryptionStatus', () => {
  let settingsService: SettingsService;
  let mockDb: any;
  let mockEntityService: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = {
      db: {
        prepare: vi.fn(),
      },
    };
    mockEntityService = {
      queryEntities: vi.fn().mockResolvedValue({ success: true, data: { entities: [] } }),
      createEntity: vi.fn(),
    };
    settingsService = new SettingsService(mockDb, mockEntityService);
  });

  it('should return encrypted status when cipher_version PRAGMA returns result', async () => {
    const mockPrepare = vi.fn().mockReturnValue({
      get: vi.fn().mockReturnValue({ cipher_version: '4.5.6' }),
    });
    mockDb.db.prepare = mockPrepare;

    // Mock getSetting to return an encryption enabled date
    vi.spyOn(settingsService, 'getSetting').mockResolvedValue({
      success: true,
      data: '2026-01-15T10:00:00.000Z',
    });

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      is_encrypted: true,
      encryption_method: 'AES-256 (SQLCipher)',
      cipher_version: '4.5.6',
      enabled_date: '2026-01-15T10:00:00.000Z',
    });
  });

  it('should return not encrypted when cipher_version PRAGMA returns null', async () => {
    const mockPrepare = vi.fn().mockReturnValue({
      get: vi.fn().mockReturnValue(null),
    });
    mockDb.db.prepare = mockPrepare;

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      is_encrypted: false,
      encryption_method: null,
      cipher_version: null,
      enabled_date: null,
    });
  });

  it('should return not encrypted when PRAGMA throws an error', async () => {
    const mockPrepare = vi.fn().mockReturnValue({
      get: vi.fn().mockImplementation(() => {
        throw new Error('PRAGMA cipher_version failed');
      }),
    });
    mockDb.db.prepare = mockPrepare;

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      is_encrypted: false,
      encryption_method: null,
      cipher_version: null,
      enabled_date: null,
    });
  });

  it('should return encrypted status with null enabled_date when no date setting exists', async () => {
    const mockPrepare = vi.fn().mockReturnValue({
      get: vi.fn().mockReturnValue({ cipher_version: '4.5.6' }),
    });
    mockDb.db.prepare = mockPrepare;

    vi.spyOn(settingsService, 'getSetting').mockResolvedValue({
      success: true,
      data: null,
    });

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data?.is_encrypted).toBe(true);
    expect(result.data?.enabled_date).toBeNull();
  });

  it('should return not encrypted when db is not available', async () => {
    const serviceWithoutDb = new SettingsService(
      {} as any,
      mockEntityService
    );

    const result = await serviceWithoutDb.getEncryptionStatus();

    // When db.db is not available, should handle gracefully
    expect(result.success).toBe(true);
    expect(result.data?.is_encrypted).toBe(false);
  });
});
