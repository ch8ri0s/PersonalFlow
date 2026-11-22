// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Keychain store for the user-supplied Microsoft app registration.
 *
 * The Microsoft application (client) id is no longer fixed at build time: the
 * user enters it (with an optional tenant) when approving the Outlook sync,
 * and it is kept here. The build-time `MICROSOFT_CLIENT_ID` is only a
 * fallback for development (see `OutlookOAuthService.resolveClientId`).
 *
 * The store also owns which id and tenant are in use: the entered
 * registration wins, and its tenant travels with it (default when it has
 * none) — never the build-time tenant paired with a user-entered id.
 *
 * A public-client id is an identifier, not a secret; it lives in the keychain
 * because that is the storage the plugin already owns (`ctx.secureStorage`)
 * and it keeps the registration next to the grant it produced.
 */
import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { PluginContext } from '../../../core/types';
import {
  DEFAULT_OUTLOOK_TENANT,
  OUTLOOK_INVALID_CLIENT_ID_ERROR,
  OUTLOOK_INVALID_TENANT_ERROR,
  OUTLOOK_REGISTRATION_WHILE_CONNECTED_ERROR,
  isValidOutlookTenant,
  normalizeOutlookClientId,
  resolveOutlookTenant,
} from './outlookOAuthHelpers';

/** Keychain service + account holding the single app registration blob. */
export const OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE =
  'personalflow-outlook-app-registration';
const ACCOUNT = 'default';

/** Where a saved client id comes from: entered by the user, or the build. */
export type OutlookClientIdSource = 'user' | 'build';

/** What the user enters when approving the sync; validated by `save`. */
export interface OutlookAppRegistrationInput {
  client_id: string;
  tenant?: string;
}

export type OutlookAppRegistrationDeps = Pick<
  PluginContext,
  'secureStorage' | 'secureConfig'
>;

export interface OutlookAppRegistration {
  client_id: string;
  /** Identity-platform tenant segment; absent means the default tenant. */
  tenant?: string;
}

function parseRegistration(raw: string): OutlookAppRegistration | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { client_id, tenant } = parsed as Record<string, unknown>;
  if (typeof client_id !== 'string' || !client_id.trim()) return null;
  return typeof tenant === 'string' && tenant.trim()
    ? { client_id: client_id.trim(), tenant: tenant.trim() }
    : { client_id: client_id.trim() };
}

export class OutlookAppRegistrationStore {
  constructor(private readonly deps: OutlookAppRegistrationDeps) {}

  /** The stored registration, or null when none (or an unreadable blob). */
  async get(): Promise<OutlookAppRegistration | null> {
    const raw = await this.deps.secureStorage.getPassword(
      OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE,
      ACCOUNT
    );
    if (!raw) return null;
    const registration = parseRegistration(raw);
    if (!registration) {
      logger.warn('Outlook app registration in keychain is unreadable');
    }
    return registration;
  }

  async set(registration: OutlookAppRegistration): Promise<void> {
    await this.deps.secureStorage.setPassword(
      OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE,
      ACCOUNT,
      JSON.stringify(registration)
    );
  }

  /**
   * The client id in use: the one the user entered wins; the build-time
   * `MICROSOFT_CLIENT_ID` is only a development fallback.
   */
  async clientId(): Promise<string | undefined> {
    const stored = await this.get();
    if (stored) return stored.client_id;
    const clientId = await this.deps.secureConfig.getOAuthCredential(
      'microsoft',
      'client_id'
    );
    return clientId?.trim() || undefined;
  }

  /** The tenant paired with `clientId()`. */
  async tenant(): Promise<string> {
    const stored = await this.get();
    if (stored) return resolveOutlookTenant(stored.tenant);
    return resolveOutlookTenant(
      await this.deps.secureConfig.getOAuthCredential('microsoft', 'tenant')
    );
  }

  /**
   * Validate and keep what the user entered. Refused while `isConnected`:
   * the stored refresh token was issued to the previous client id.
   */
  async save(
    input: OutlookAppRegistrationInput,
    isConnected: () => Promise<boolean>
  ): Promise<ServiceResult<{ client_id_source: OutlookClientIdSource }>> {
    const clientId = normalizeOutlookClientId(input.client_id);
    if (!clientId) {
      return { success: false, error: OUTLOOK_INVALID_CLIENT_ID_ERROR };
    }
    const tenant = input.tenant?.trim() ?? '';
    if (tenant && !isValidOutlookTenant(tenant)) {
      return { success: false, error: OUTLOOK_INVALID_TENANT_ERROR };
    }
    try {
      if (await isConnected()) {
        return {
          success: false,
          error: OUTLOOK_REGISTRATION_WHILE_CONNECTED_ERROR,
        };
      }
      await this.set(
        tenant ? { client_id: clientId, tenant } : { client_id: clientId }
      );
      logger.info('Outlook app registration saved', {
        tenant: tenant || DEFAULT_OUTLOOK_TENANT,
      });
      return { success: true, data: { client_id_source: 'user' } };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('Outlook app registration save failed', { error: message });
      return {
        success: false,
        error: message || 'Failed to save the Microsoft application ID',
      };
    }
  }
}
