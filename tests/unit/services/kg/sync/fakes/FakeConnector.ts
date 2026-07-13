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

  readonly uploads: Array<{ ident: string; payload: RawRecord }> = [];
  readonly deletes: string[] = [];

  constructor(source: string, options: FakeConnectorOptions = {}) {
    this.source = source;
    this.events = options.events ?? [];
    this.newToken = options.newToken;
    this.capabilities = options.capabilities;
    this.uploadResult = options.uploadResult;
  }

  /** Replace the scripted change stream (e.g. between runs). */
  setEvents(events: ConnectorEvent[]): void {
    this.events = events;
  }

  setNewToken(token: string | undefined): void {
    this.newToken = token;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async *listChanges(): AsyncIterable<ConnectorEvent> {
    for (const event of this.events) {
      yield event;
    }
    // Multi-page delta (@odata.nextLink), @removed tombstones, 410 Gone /
    // expired-token resync, Apple DropEverything and coalesced batches are
    // modeled by Story 53.3's dedicated fixtures in
    // tests/unit/services/kg/sync/fixtures/, keeping this driver minimal.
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
