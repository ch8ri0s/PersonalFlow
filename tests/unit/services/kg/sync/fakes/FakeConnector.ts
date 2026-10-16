// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory SyncConnector for driving the SyncEngine in unit tests (Story
 * 53.1, AC11). Scriptable change stream, upload/delete capture, token control.
 *
 * Story 53.3 built the full provider-contract fixtures (Graph-delta /
 * Apple-change-history vocabularies) as dedicated connectors alongside this
 * one — see tests/unit/services/kg/sync/fixtures/ — without reshaping the
 * engine. This stays the minimal generic driver.
 */

import type {
  ConnectorCapabilities,
  ConnectorEvent,
  RawRecord,
  SyncConnector,
} from '../../../../../../src/services/kg/sync/SyncConnector.types';

export interface FakeConnectorOptions {
  events?: ConnectorEvent[];
  newToken?: string;
  capabilities?: ConnectorCapabilities;
  /** Compute the remote stamps returned by upload (default deterministic). */
  uploadResult?: (
    ident: string,
    payload: RawRecord
  ) => { remoteRef: string; remoteVersion: string };
  /**
   * Scripts `isFullResync()` (Story 53.3 AC4/AC5 seam). Defaults to `false`
   * so existing 53.1/53.2 tests are unaffected -- this generic fake stays a
   * plain incremental-delta connector; the Graph/Apple specializations in
   * `tests/unit/services/kg/sync/fixtures/` script it faithfully.
   */
  isFullResync?: boolean;
  /**
   * Implements `confirmsGenuineEmpty()` (DW-46 opt-in) when given. Omitted by
   * default so this fake models a connector that does NOT implement it --
   * the fail-safe path every real connector takes today.
   */
  confirmsGenuineEmpty?: () => boolean | Promise<boolean>;
}

export class FakeConnector implements SyncConnector {
  readonly source: string;
  readonly capabilities?: ConnectorCapabilities;

  /**
   * The change stream the next run will drain. Persisted across runs so a
   * replay test can call run twice with the same feed (AC10).
   */
  events: ConnectorEvent[];

  private newToken: string | undefined;
  private uploadCounter = 0;
  private readonly uploadResult: FakeConnectorOptions['uploadResult'];
  private fullResync: boolean;

  /** Present only when scripted via the options (see `FakeConnectorOptions`). */
  readonly confirmsGenuineEmpty?: () => boolean | Promise<boolean>;

  readonly uploads: Array<{ ident: string; payload: RawRecord }> = [];
  readonly deletes: string[] = [];

  constructor(source: string, options: FakeConnectorOptions = {}) {
    this.source = source;
    this.events = options.events ?? [];
    this.newToken = options.newToken;
    this.capabilities = options.capabilities;
    this.uploadResult = options.uploadResult;
    this.fullResync = options.isFullResync ?? false;
    if (options.confirmsGenuineEmpty) {
      this.confirmsGenuineEmpty = options.confirmsGenuineEmpty;
    }
  }

  /** Replace the scripted change stream (e.g. between runs). */
  setEvents(events: ConnectorEvent[]): void {
    this.events = events;
  }

  setNewToken(token: string | undefined): void {
    this.newToken = token;
  }

  /** Script the value `isFullResync()` returns on the next drain. */
  setFullResync(value: boolean): void {
    this.fullResync = value;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async *listChanges(): AsyncIterable<ConnectorEvent> {
    for (const event of this.events) {
      yield event;
    }
    // Provider-shape scenarios (multi-page delta, @removed, 410/DropEverything,
    // coalesced add/update/delete) live in the specialized fixtures:
    // tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts and
    // FakeAppleChangeHistoryConnector.ts (Story 53.3).
  }

  isFullResync(): boolean {
    return this.fullResync;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async upload(
    ident: string,
    payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }> {
    this.uploads.push({ ident, payload });
    if (this.uploadResult) return this.uploadResult(ident, payload);
    this.uploadCounter += 1;
    return {
      remoteRef: `rref-${ident}`,
      remoteVersion: `rv-up-${this.uploadCounter}`,
    };
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async deleteRemote(ident: string): Promise<void> {
    this.deletes.push(ident);
  }

  getNewToken(): string | undefined {
    return this.newToken;
  }
}
