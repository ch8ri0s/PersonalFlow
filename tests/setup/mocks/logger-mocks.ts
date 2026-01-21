import { vi } from 'vitest';

/**
 * Factory function to create consistent logger mocks.
 * Eliminates 6+ duplicate logger mock definitions.
 */
export function createLoggerMock() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    trace: vi.fn(),
    setOptions: vi.fn(),
    getOptions: vi.fn().mockReturnValue({
      level: 'debug',
      timestamp: true,
      console: true,
      sendToMain: false,
      file: { enabled: true, rotationInterval: 'daily', maxSize: 10 },
    }),
    formatLogMessage: vi.fn((level: string, message: string, data: any = {}) => {
      const timestamp = `[${new Date().toISOString()}]`;
      const dataStr =
        data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
      return `${timestamp} ${level.toUpperCase()}: ${message}${dataStr ? ' ' + dataStr : ''}`;
    }),
    infoAsync: vi.fn().mockResolvedValue(undefined),
    errorAsync: vi.fn().mockResolvedValue(undefined),
    warnAsync: vi.fn().mockResolvedValue(undefined),
    debugAsync: vi.fn().mockResolvedValue(undefined),
    getLogDirectory: vi.fn().mockReturnValue('/tmp/logs'),
    getCurrentLogFile: vi.fn().mockReturnValue('/tmp/logs/main.log'),
  };
}

/**
 * Factory function to create frontend logger mocks.
 */
export function createFrontendLoggerMock() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    setOptions: vi.fn(),
    getOptions: vi.fn().mockReturnValue({
      level: 'debug',
      timestamp: true,
      console: true,
      sendToMain: false,
    }),
    formatLogMessage: vi.fn((level: string, message: string, data: any = {}) => {
      const timestamp = `[${new Date().toISOString()}]`;
      const dataStr =
        data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
      return `${timestamp} ${level.toUpperCase()}: ${message}${dataStr ? ' ' + dataStr : ''}`;
    }),
  };
}

/**
 * Factory function to create backend logger mocks with electron-log support.
 */
export function createBackendLoggerMock() {
  return {
    ...createLoggerMock(),
    electronLog: {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    },
  };
}

/**
 * Register all logger module mocks.
 */
export function setupLoggerMocks() {
  // Frontend logger paths (renderer process)
  vi.mock('../../src/renderer/src/utils/logger', () => {
    const mockLogger = createFrontendLoggerMock();
    return {
      logger: mockLogger,
      default: mockLogger,
    };
  });

  vi.mock('@renderer/utils/logger', () => {
    const mockLogger = createFrontendLoggerMock();
    return {
      logger: mockLogger,
      default: mockLogger,
    };
  });

  vi.mock('@/renderer/src/utils/logger', () => {
    const mockLogger = createFrontendLoggerMock();
    return {
      logger: mockLogger,
      default: mockLogger,
    };
  });

  // Backend logger paths (main process)
  vi.mock('@/utils/logger', () => ({
    logger: createLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
  }));

  vi.mock('../../src/utils/logger', () => ({
    logger: createLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
  }));

  vi.mock('../../../utils/logger', () => ({
    logger: createLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
  }));

  vi.mock('../../../../utils/logger', () => ({
    logger: createLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
  }));

  vi.mock('../utils/logger', () => ({
    logger: createLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
  }));

  // Frontend logger service
  vi.mock('../../../../src/renderer/services/FrontendLogger', () => ({
    frontendLogger: createLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
  }));

  // Electron logger (backend implementation)
  vi.mock('../../src/utils/electronLogger', () => ({
    logger: createBackendLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
    electronLog: {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    },
  }));

  vi.mock('@/utils/electronLogger', () => ({
    logger: createBackendLoggerMock(),
    logError: vi.fn(),
    logWarning: vi.fn(),
    logDebug: vi.fn(),
    electronLog: {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    },
  }));

  // Mock electron-log (required by backend logger)
  vi.mock('electron-log', () => {
    const mockLog = {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
      verbose: vi.fn(),
      silly: vi.fn(),
      transports: {
        file: {
          level: 'debug',
          resolvePathFn: vi.fn(() => '/tmp/test.log'),
          maxSize: 10 * 1024 * 1024,
          format: '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}',
        },
        console: {
          level: 'debug',
          format: '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}',
        },
      },
      errorHandler: {
        startCatching: vi.fn(),
      },
    };
    return {
      default: mockLog,
      ...mockLog,
    };
  });
}
