// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts — Format Conversion (pure transforms)
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Converts between MacContactRecord ↔ AppleContact ↔ Entity formats.
 */

import type { Entity } from '../../../services/kg/EntityService.types';
import type { MacContactRecord } from '../native/MacContactsBridge';
import type { AppleContact } from '../types/AppleContactsSyncService.types';

/** Convert MacContactRecord (snake_case from Swift bridge) to AppleContact (camelCase internal) */
export function macRecordToAppleContact(
  record: MacContactRecord
): AppleContact {
  const emailAddresses: AppleContact['emailAddresses'] = [];
  const phoneNumbers: AppleContact['phoneNumbers'] = [];

  if (record.methods) {
    for (const m of record.methods) {
      if (m.method_type === 'email') {
        emailAddresses.push({ label: m.subtype || 'other', value: m.value });
      } else if (m.method_type === 'phone') {
        phoneNumbers.push({ label: m.subtype || 'other', value: m.value });
      }
    }
  }

  return {
    identifier: record.id,
    givenName: record.first_name || undefined,
    familyName: record.last_name || undefined,
    organizationName: record.organization || undefined,
    jobTitle: record.job_title || undefined,
    emailAddresses: emailAddresses.length > 0 ? emailAddresses : undefined,
    phoneNumbers: phoneNumbers.length > 0 ? phoneNumbers : undefined,
  };
}

/** Convert PersonalFLOW contact Entity to Apple Contact format */
export function convertToAppleContact(
  contact: Entity,
  methods: { emails: Entity[]; phones: Entity[] },
  generateId: () => string
): AppleContact {
  const props = contact.properties || {};
  return {
    identifier: props.apple_identifier || generateId(),
    givenName: props.first_name,
    familyName: props.last_name,
    middleName: props.middle_name,
    organizationName: props.company,
    jobTitle: props.title,
    departmentName: props.department,
    emailAddresses: methods.emails.map((email) => ({
      label: (email.properties || {}).type || 'work',
      value: (email.properties || {}).address,
    })),
    phoneNumbers: methods.phones.map((phone) => ({
      label: (phone.properties || {}).type || 'work',
      value: (phone.properties || {}).number,
    })),
    note: props.notes,
    birthday: props.birthday,
    modificationDate: new Date(),
  };
}
