import { vi } from 'vitest';

/**
 * Setup fs module mocks for file system operations.
 */
export function setupFSMocks() {
  vi.mock('fs', async (importOriginal) => {
    const actual = await importOriginal();
    return {
      ...actual,
      mkdtempSync: vi.fn(() => '/tmp/test-dir'),
      existsSync: vi.fn(() => false),
      unlinkSync: vi.fn(),
      rmdirSync: vi.fn(),
      rmSync: vi.fn(),
      readFileSync: vi.fn(() => 'mock-file-content'),
      writeFileSync: vi.fn(),
      mkdirSync: vi.fn(),
      readdirSync: vi.fn(() => []),
      statSync: vi.fn(() => ({ isDirectory: () => false, isFile: () => true })),
      appendFile: vi.fn((path, data, callback) => callback?.(null)),
      appendFileSync: vi.fn(),
      createWriteStream: vi.fn(() => ({
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
      })),
      promises: {
        readFile: vi.fn().mockResolvedValue('mock-file-content'),
        writeFile: vi.fn().mockResolvedValue(undefined),
        unlink: vi.fn().mockResolvedValue(undefined),
        mkdir: vi.fn().mockResolvedValue(undefined),
        appendFile: vi.fn().mockResolvedValue(undefined),
        stat: vi
          .fn()
          .mockResolvedValue({ isDirectory: () => false, isFile: () => true }),
        readdir: vi.fn().mockResolvedValue([]),
      },
    };
  });
}
