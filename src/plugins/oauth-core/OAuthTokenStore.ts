// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — generic keychain-bound OAuth token store.
 *
 * Serialize on write, parse on read, delete on disconnect — all against a
 * single keychain service name passed at construction. `GmailOAuthTokenStore`
 * is now a thin subclass binding the `personalflow-gmail-oauth` service name,
 * so the Gmail token blob and any provider that reuses that grant (Google
 * Calendar) share one implementation.
 *
 * Write generation is process-wide and keyed by (service, account), not by
 * store instance. Gmail disconnect and Calendar refresh construct two
 * `OAuthTokenStore` objects over the same keychain service; a late
 * `storeIfGeneration` from Calendar must still see Gmail's `delete`.
 */

import { logger } from '../../utils/logger';
import type { SecureStorage } from '../core/types';
import type { OAuthTokens } from './types';

const writeGenerations = new Map<string, number>();
const accountLocks = new Map<string, Promise<void>>();

function accountKey(serviceName: string, integrationId: string): string {
  return `${serviceName}::${integrationId}`;
}

function currentGeneration(key: string): number {
  return writeGenerations.get(key) ?? 0;
}

function bumpGeneration(key: string): void {
  writeGenerations.set(key, currentGeneration(key) + 1);
}

async function withAccountLock<T>(
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  const prior = accountLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  accountLocks.set(
    key,
    prior.then(() => next)
  );
  await prior;
  try {
    return await fn();
  } finally {
    release();
  }
}

export class OAuthTokenStore {
  constructor(
    private readonly secureStorage: SecureStorage,
    /** Keychain service name under which this provider's tokens are stored. */
    private readonly serviceName: string
  ) {}

  /** Monotonic write epoch for this (service, account). Shared across instances. */
  currentGeneration(integration_id: string): number {
    return currentGeneration(accountKey(this.serviceName, integration_id));
  }

  /**
   * Store tokens in the system keychain (macOS Keychain, Windows Credential
   * Vault, etc.) — more secure than SQLite as it uses OS-level encryption.
   */
  async store(integration_id: string, tokens: OAuthTokens): Promise<void> {
    const key = accountKey(this.serviceName, integration_id);
    await withAccountLock(key, async () => {
      await this.writeBlob(integration_id, tokens);
      bumpGeneration(key);
    });
  }

  /**
   * Persist only when no other writer (disconnect, reconnect, another
   * refresh) has bumped the epoch since `expectedGeneration` was captured.
   */
  async storeIfGeneration(
    integration_id: string,
    tokens: OAuthTokens,
    expectedGeneration: number
  ): Promise<boolean> {
    const key = accountKey(this.serviceName, integration_id);
    return withAccountLock(key, async () => {
      if (currentGeneration(key) !== expectedGeneration) {
        logger.warn(
          'Skipped OAuth token persist; keychain changed during refresh',
          {
            integration_id: integration_id.substring(0, 8) + '...',
            service: this.serviceName,
          }
        );
        return false;
      }
      await this.writeBlob(integration_id, tokens);
      bumpGeneration(key);
      return true;
    });
  }

  async get(integration_id: string): Promise<OAuthTokens | null> {
    const tokenData = await this.secureStorage.getPassword(
      this.serviceName,
      integration_id
    );
    if (!tokenData) {
      logger.warn('No tokens in keychain for integration', {
        integration_id: integration_id.substring(0, 8) + '...',
        service: this.serviceName,
      });
      return null;
    }

    try {
      return JSON.parse(tokenData) as OAuthTokens;
    } catch (error) {
      logger.error('Failed to parse tokens from keychain:', error as Error);
      return null;
    }
  }

  async delete(integration_id: string): Promise<void> {
    const key = accountKey(this.serviceName, integration_id);
    await withAccountLock(key, async () => {
      await this.secureStorage.deletePassword(this.serviceName, integration_id);
      bumpGeneration(key);
      logger.info('OAuth tokens deleted from keychain', {
        integration_id: integration_id.substring(0, 8) + '...',
        service: this.serviceName,
      });
    });
  }

  private async writeBlob(
    integration_id: string,
    tokens: OAuthTokens
  ): Promise<void> {
    const tokenData = JSON.stringify(tokens);
    await this.secureStorage.setPassword(
      this.serviceName,
      integration_id,
      tokenData
    );
    logger.info('OAuth tokens stored securely in system keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
      service: this.serviceName,
    });
  }
}
