// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Public data shapes of the MacContacts Swift-helper bridge, extracted from
 * `MacContactsBridge.ts` (max-lines gate). Wire-protocol (Rpc*) types stay
 * with the transport in the bridge module.
 */

export interface MacContactsStatus {
  platform: NodeJS.Platform;
  supported: boolean;
  authorized: boolean;
  connected: boolean;
  permission?: 'authorized' | 'denied' | 'restricted' | 'notDetermined';
  error?: string;
}

export interface MacContactRecord {
  id: string;
  first_name?: string;
  last_name?: string;
  organization?: string;
  job_title?: string;
  methods?: Array<{
    method_type: 'email' | 'phone' | 'address' | 'social' | 'meeting';
    subtype?: string | null;
    value: string;
    is_primary?: boolean;
  }>;
  // Story 53.7 AC2: WRITE-ONLY field-map payload for `update()`/`create()`,
  // matching what the Swift helper's `applyFields()` reads under
  // `fields.emails`/`fields.phones` (main.swift) -- `{label, value}[]`. NOT
  // the shape these appear in on read (that's `methods` above); the wire
  // protocol is asymmetric between read and write for this family. Postal
  // addresses are write-capable too (`applyFields`'s `fields.addresses`,
  // mirroring the Swift `AddressEntry` struct) but have no TS type here yet
  // -- nothing in this codebase computes a desired-addresses diff today (see
  // `AppleContactsWriteBack.ts` `computeContactMethodsDiff` doc comment).
  emails?: Array<{ label: string; value: string }>;
  phones?: Array<{ label: string; value: string }>;
}
