// Mock for better-sqlite3 in tests
import { vi } from 'vitest';

const mockDatabase = {
  prepare: vi.fn(() => ({
    run: vi.fn(),
    get: vi.fn(),
    all: vi.fn(),
    finalize: vi.fn(),
  })),
  exec: vi.fn(),
  close: vi.fn(),
  backup: vi.fn(),
  serialize: vi.fn(),
  function: vi.fn(),
  aggregate: vi.fn(),
  pragma: vi.fn(),
  checkpoint: vi.fn(),
  defaultSafeIntegers: vi.fn(),
  unsafeMode: vi.fn(),
  readonly: false,
  name: ':memory:',
  open: true,
  inTransaction: false,
  memory: true,
};

const mockConstructor = vi.fn(() => mockDatabase);
mockConstructor.SqliteError = Error;

export default mockConstructor;
