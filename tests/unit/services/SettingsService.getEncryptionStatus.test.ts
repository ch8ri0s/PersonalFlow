import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SettingsService } from '../../../src/services/kg/SettingsService';

// Mock DatabaseEncryptionService
vi.mock(
  '../../../src/services/database/security/DatabaseEncryptionService',
  () => {
    const mockInstance = {
      isDatabaseEncrypted: vi.fn(),
    };
    return {
      DatabaseEncryptionService: {
        isEncryptionEnabled: vi.fn(),
        getInstance: vi.fn(() => mockInstance),
        __mockInstance: mockInstance,
      },
    };
  }
);

// Mock application paths
vi.mock('../../../src/config/applicationPaths', () => ({
  paths: {
    dbPath: '/mock/path/database.db',
  },
}));

import { DatabaseEncryptionService } from '../../../src/services/database/security/DatabaseEncryptionService';

// Access mock instance for assertions
const mockEncryptionService = (DatabaseEncryptionService as any).__mockInstance;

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
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } }),
      createEntity: vi.fn(),
    };
    settingsService = new SettingsService(mockDb, mockEntityService);
  });

  it('should return encrypted status when database file is encrypted', async () => {
    vi.mocked(DatabaseEncryptionService.isEncryptionEnabled).mockReturnValue(
      true
    );
    mockEncryptionService.isDatabaseEncrypted.mockResolvedValue(true);

    // Mock getSetting to return an encryption enabled date
    vi.spyOn(settingsService, 'getSetting').mockResolvedValue({
      success: true,
      data: '2026-01-15T10:00:00.000Z',
    });

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      is_encrypted: true,
      encryption_method: 'AES-256-CBC (SQLite3MultipleCiphers)',
      cipher_version: null,
      enabled_date: '2026-01-15T10:00:00.000Z',
    });
  });

  it('should return not encrypted when encryption is disabled', async () => {
    vi.mocked(DatabaseEncryptionService.isEncryptionEnabled).mockReturnValue(
      false
    );

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      is_encrypted: false,
      encryption_method: null,
      cipher_version: null,
      enabled_date: null,
    });
    // Should not check the file header when encryption is disabled
    expect(mockEncryptionService.isDatabaseEncrypted).not.toHaveBeenCalled();
  });

  it('should return not encrypted when file header shows unencrypted', async () => {
    vi.mocked(DatabaseEncryptionService.isEncryptionEnabled).mockReturnValue(
      true
    );
    mockEncryptionService.isDatabaseEncrypted.mockResolvedValue(false);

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
    vi.mocked(DatabaseEncryptionService.isEncryptionEnabled).mockReturnValue(
      true
    );
    mockEncryptionService.isDatabaseEncrypted.mockResolvedValue(true);

    vi.spyOn(settingsService, 'getSetting').mockResolvedValue({
      success: true,
      data: null,
    });

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data?.is_encrypted).toBe(true);
    expect(result.data?.enabled_date).toBeNull();
  });

  it('should return not encrypted when header check throws an error', async () => {
    vi.mocked(DatabaseEncryptionService.isEncryptionEnabled).mockReturnValue(
      true
    );
    mockEncryptionService.isDatabaseEncrypted.mockRejectedValue(
      new Error('File not found')
    );

    const result = await settingsService.getEncryptionStatus();

    expect(result.success).toBe(true);
    expect(result.data?.is_encrypted).toBe(false);
  });
});
