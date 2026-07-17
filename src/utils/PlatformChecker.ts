// SPDX-License-Identifier: EUPL-1.2
/**
 * Platform detection interface for dependency injection and testing
 * Provides secure platform checking without process.platform mutation
 * Follows OWASP secure coding guidelines for environment checks
 */

/**
 * Platform detection interface for dependency injection and testing
 */
export interface IPlatformChecker {
  /**
   * Check if running on macOS/Darwin
   */
  isDarwin(): boolean;

  /**
   * Get the current platform
   */
  getPlatform(): NodeJS.Platform;

  /**
   * Check if running on Windows
   */
  isWindows(): boolean;

  /**
   * Check if running on Linux
   */
  isLinux(): boolean;
}

/**
 * Real platform checker for production use
 * Uses process.platform directly for actual platform detection
 */
export class PlatformChecker implements IPlatformChecker {
  private readonly platform: NodeJS.Platform;

  constructor() {
    // Cache the platform value to prevent runtime mutations
    this.platform = process.platform;
  }

  /**
   * Check if running on macOS/Darwin
   */
  isDarwin(): boolean {
    return this.platform === 'darwin';
  }

  /**
   * Get the current platform
   */
  getPlatform(): NodeJS.Platform {
    return this.platform;
  }

  /**
   * Check if running on Windows
   */
  isWindows(): boolean {
    return this.platform === 'win32';
  }

  /**
   * Check if running on Linux
   */
  isLinux(): boolean {
    return this.platform === 'linux';
  }
}

/**
 * Mock platform checker for testing
 * Allows safe testing of platform-specific code without mutating process.platform
 */
export class MockPlatformChecker implements IPlatformChecker {
  private platform: NodeJS.Platform;

  constructor(platform: NodeJS.Platform = 'darwin') {
    this.platform = platform;
  }

  /**
   * Check if running on macOS/Darwin
   */
  isDarwin(): boolean {
    return this.platform === 'darwin';
  }

  /**
   * Get the current platform
   */
  getPlatform(): NodeJS.Platform {
    return this.platform;
  }

  /**
   * Check if running on Windows
   */
  isWindows(): boolean {
    return this.platform === 'win32';
  }

  /**
   * Check if running on Linux
   */
  isLinux(): boolean {
    return this.platform === 'linux';
  }

  /**
   * Set the mocked platform for testing
   * @param platform The platform to mock
   */
  setPlatform(platform: NodeJS.Platform): void {
    this.platform = platform;
  }
}

/**
 * Create a platform checker instance
 * @param mock Optional mock platform for testing
 * @returns Platform checker instance
 */
export function createPlatformChecker(
  mock?: NodeJS.Platform
): IPlatformChecker {
  if (mock !== undefined) {
    return new MockPlatformChecker(mock);
  }
  return new PlatformChecker();
}

// CI pipeline exercise marker — temporary, reverted before merge.
