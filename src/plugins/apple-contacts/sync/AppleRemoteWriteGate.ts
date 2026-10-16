// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-160 -- the upload-side write gate for the Apple engine pass (FR32/FR33).
 *
 * The engine pass is bidirectional and runs on `mac_contacts` READ consent
 * (`../index.ts#runEngineOnce`). Without this gate its upload half reached the
 * user's real Apple Contacts through `AppleSyncConnector.upload`/`deleteRemote`
 * whether or not the user had turned write-back on (FR32). Gating the whole
 * pass on `macContacts.writeBackEnabled` would also stop reads (FR33), so the
 * gate sits on the WRITE PORT instead:
 *
 * - {@link isAppleRemoteWriteAllowed} re-reads `macContacts.writeBackEnabled`
 *   and then the `mac_contacts` consent gate on EVERY call -- nothing is
 *   cached, so a toggle or a revocation lands on the very next write.
 * - {@link gateAppleWritePort} wraps the raw port. The engine asks it first via
 *   `isWriteAllowed()` (surfaced as `AppleSyncConnector.canWriteRemote()`), so a
 *   refusal DEFERS the write and the row stays local and un-synced. The wrapped
 *   `create`/`update`/`delete` also refuse on their own -- defence in depth for
 *   direct `connector.upload()` callers such as the write-back queue.
 *
 * @module plugins/apple-contacts/sync/AppleRemoteWriteGate
 */

import { logger } from '../../../utils/logger';
import type { ConsentDecision } from '../services/appleConsentGate';
import type { AppleContactWritePort } from './AppleSyncConnector';
import type { AppleSyncTokenSettingsPort } from './AppleSyncTokenStore';
import { RemoteWriteRefusedError } from '../../../services/kg/sync/remoteWriteRefused';

/** The user's write-back toggle -- the same key the write-back queue, the
 * KG-edit tap, the auto-sync drain and the `macContacts:*` handlers read. */
export const APPLE_WRITE_BACK_ENABLED_SETTING_KEY =
  'macContacts.writeBackEnabled';

/** The two live inputs the gate re-reads per call. Either may be missing at
 * runtime (a wiring bug); the gate then refuses rather than allowing. */
export interface AppleRemoteWriteGateDeps {
  settings: Pick<AppleSyncTokenSettingsPort, 'getSetting'> | null | undefined;
  checkMacContactsConsent: (() => Promise<ConsentDecision>) | null | undefined;
}

/**
 * Decide whether PersonalFLOW may write to Apple Contacts right now.
 *
 * Order matters: `macContacts.writeBackEnabled` is read first and must be
 * strictly `true` (a `'true'` string or `1` refuses); only then is the
 * `mac_contacts` consent gate consulted, which must answer exactly `'allow'`.
 * Fails CLOSED -- an unwired port, a `{ success: false }` read, a throw from
 * either read, or any non-`allow` decision all resolve `false`. Never throws.
 */
export async function isAppleRemoteWriteAllowed(
  deps: AppleRemoteWriteGateDeps
): Promise<boolean> {
  const { settings, checkMacContactsConsent } = deps;
  if (!settings || !checkMacContactsConsent) {
    logger.warn('Apple remote write refused: write gate port not wired', {
      has_settings: Boolean(settings),
      has_consent_check: Boolean(checkMacContactsConsent),
    });
    return false;
  }
  try {
    const enabled = await settings.getSetting(
      APPLE_WRITE_BACK_ENABLED_SETTING_KEY
    );
    if (enabled?.success !== true) {
      logger.warn('Apple remote write refused: write-back setting unreadable');
      return false;
    }
    if (enabled.data !== true) return false;
    const decision = await checkMacContactsConsent();
    if (decision !== 'allow') {
      logger.debug('Apple remote write refused: mac_contacts consent', {
        code: decision,
      });
      return false;
    }
    return true;
  } catch (error) {
    logger.warn('Apple remote write refused: write gate read failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** Thrown by a gated port's `create`/`update`/`delete` when the gate refuses.
 * The engine usually defers first (`canWriteRemote()`); when the gate flips
 * between that check and the write, the engine still counts this as a
 * deferral (it is a {@link RemoteWriteRefusedError}), never a failure. The
 * write-back queue requeues the entry instead of failing it. */
export class AppleRemoteWriteRefusedError extends RemoteWriteRefusedError {
  constructor(readonly operation: 'create' | 'update' | 'delete') {
    super(
      `Apple remote ${operation} refused: write-back is disabled or mac_contacts consent is not granted`
    );
    this.name = 'AppleRemoteWriteRefusedError';
  }
}

/** A write port that also answers the engine's per-write capability check. */
export type GatedAppleContactWritePort = AppleContactWritePort & {
  isWriteAllowed(): Promise<boolean>;
};

/**
 * Wrap `port` so every write re-consults `isAllowed` first. A refusal throws
 * {@link AppleRemoteWriteRefusedError} WITHOUT touching `port`; an allowed
 * call delegates its arguments and result unchanged. `isWriteAllowed()` is the
 * same live check, exposed for `AppleSyncConnector.canWriteRemote()`.
 */
export function gateAppleWritePort(
  port: AppleContactWritePort,
  isAllowed: () => Promise<boolean>
): GatedAppleContactWritePort {
  const assertAllowed = async (
    operation: AppleRemoteWriteRefusedError['operation']
  ): Promise<void> => {
    if (!(await isAllowed())) throw new AppleRemoteWriteRefusedError(operation);
  };
  return {
    isWriteAllowed: () => isAllowed(),
    async create(contact, options) {
      await assertAllowed('create');
      return port.create(contact, options);
    },
    async update(id, fields, options) {
      await assertAllowed('update');
      return port.update(id, fields, options);
    },
    async delete(id, options) {
      await assertAllowed('delete');
      return port.delete(id, options);
    },
  };
}
