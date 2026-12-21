/**
 * IntegrationManifest Unit Tests
 * Story 6-5: View Integration Data Access Descriptions
 *
 * Verifies all manifests have required fields, correct content,
 * and that specific AC requirements are met.
 */
import { describe, it, expect } from 'vitest';
import {
  INTEGRATION_MANIFESTS,
  getIntegrationManifest,
  type IntegrationManifestEntry,
} from '../../../../src/services/kg/privacy/IntegrationManifest';

describe('IntegrationManifest', () => {
  describe('Registry completeness', () => {
    it('should have manifests for all 6 integration types', () => {
      expect(Object.keys(INTEGRATION_MANIFESTS)).toHaveLength(6);
      // Story 71.3: an Assistant Host reuses the mcp disclosure keys.
      expect(INTEGRATION_MANIFESTS.agent_host).toEqual({
        ...INTEGRATION_MANIFESTS.mcp,
        integration_type: 'agent_host',
      });
      expect(INTEGRATION_MANIFESTS).toHaveProperty('gmail');
      expect(INTEGRATION_MANIFESTS).toHaveProperty('mac_contacts');
      expect(INTEGRATION_MANIFESTS).toHaveProperty('linkedin');
      expect(INTEGRATION_MANIFESTS).toHaveProperty('outlook');
      expect(INTEGRATION_MANIFESTS).toHaveProperty('mcp');
    });
  });

  describe('Required fields present on all manifests', () => {
    const requiredFields: (keyof IntegrationManifestEntry)[] = [
      'integration_type',
      'display_name_key',
      'summary_key',
      'sync_direction',
      'sync_direction_key',
      'accessed_data',
      'not_accessed_data',
      'data_flow_description_key',
      'learn_more_content_key',
    ];

    for (const [type, manifest] of Object.entries(INTEGRATION_MANIFESTS)) {
      for (const field of requiredFields) {
        it(`${type} manifest should have ${field}`, () => {
          expect(manifest[field]).toBeDefined();
        });
      }

      it(`${type} manifest should have at least one accessed_data field`, () => {
        expect(manifest.accessed_data.length).toBeGreaterThan(0);
      });

      it(`${type} manifest should have at least one not_accessed_data field`, () => {
        expect(manifest.not_accessed_data.length).toBeGreaterThan(0);
      });

      it(`${type} manifest accessed_data fields should have label_key and description_key`, () => {
        for (const field of manifest.accessed_data) {
          expect(field.label_key).toBeTruthy();
          expect(field.description_key).toBeTruthy();
        }
      });

      it(`${type} manifest not_accessed_data fields should have label_key and description_key`, () => {
        for (const field of manifest.not_accessed_data) {
          expect(field.label_key).toBeTruthy();
          expect(field.description_key).toBeTruthy();
        }
      });
    }
  });

  describe('Gmail manifest (AC #2)', () => {
    const gmail = INTEGRATION_MANIFESTS.gmail;

    it('should have read_only sync direction', () => {
      expect(gmail.sync_direction).toBe('read_only');
    });

    it('should include email headers in accessed data', () => {
      const headerField = gmail.accessed_data.find((f) =>
        f.label_key.includes('emailHeaders')
      );
      expect(headerField).toBeDefined();
      expect(headerField!.label_key).toContain('emailHeaders');
    });

    it('should include email body in NOT accessed data', () => {
      const bodyField = gmail.not_accessed_data.find((f) =>
        f.label_key.includes('emailBody')
      );
      expect(bodyField).toBeDefined();
      expect(bodyField!.label_key).toContain('emailBody');
    });

    it('should include attachments in NOT accessed data', () => {
      const attachField = gmail.not_accessed_data.find((f) =>
        f.label_key.includes('attachments')
      );
      expect(attachField).toBeDefined();
    });

    it('should have learn_more_content_key defined', () => {
      expect(gmail.learn_more_content_key).toBeTruthy();
    });
  });

  describe('Mac Contacts manifest (AC #3)', () => {
    const macContacts = INTEGRATION_MANIFESTS.mac_contacts;

    it('should have read_write sync direction for two-way sync', () => {
      expect(macContacts.sync_direction).toBe('read_write');
    });

    it('should include contact names in accessed data', () => {
      const nameField = macContacts.accessed_data.find((f) =>
        f.label_key.includes('contactNames')
      );
      expect(nameField).toBeDefined();
    });

    it('should include email addresses in accessed data', () => {
      const emailField = macContacts.accessed_data.find((f) =>
        f.label_key.includes('emailAddresses')
      );
      expect(emailField).toBeDefined();
    });

    it('should include phone numbers in accessed data', () => {
      const phoneField = macContacts.accessed_data.find((f) =>
        f.label_key.includes('phoneNumbers')
      );
      expect(phoneField).toBeDefined();
    });

    it('should have sync direction key indicating read-write', () => {
      expect(macContacts.sync_direction_key).toContain('readWrite');
    });
  });

  describe('LinkedIn manifest (placeholder)', () => {
    const linkedin = INTEGRATION_MANIFESTS.linkedin;

    it('should have read_only sync direction', () => {
      expect(linkedin.sync_direction).toBe('read_only');
    });

    it('should include public profile in accessed data', () => {
      const profileField = linkedin.accessed_data.find((f) =>
        f.label_key.includes('publicProfile')
      );
      expect(profileField).toBeDefined();
    });

    it('should include messages in NOT accessed data', () => {
      const messagesField = linkedin.not_accessed_data.find((f) =>
        f.label_key.includes('messages')
      );
      expect(messagesField).toBeDefined();
    });
  });

  describe('getIntegrationManifest()', () => {
    it('should return manifest for known type', () => {
      const result = getIntegrationManifest('gmail');
      expect(result).not.toBeNull();
      expect(result!.integration_type).toBe('gmail');
    });

    it('should return null for unknown type', () => {
      const result = getIntegrationManifest('unknown_integration');
      expect(result).toBeNull();
    });
  });

  describe('INTEGRATION_MANIFESTS registry', () => {
    it('holds exactly the six integration types', () => {
      expect(Object.keys(INTEGRATION_MANIFESTS).sort()).toEqual(
        [
          'agent_host',
          'gmail',
          'linkedin',
          'mac_contacts',
          'mcp',
          'outlook',
        ].sort()
      );
    });

    it('keys every entry by its own integration_type (getIntegrationManifest relies on it)', () => {
      for (const [key, manifest] of Object.entries(INTEGRATION_MANIFESTS)) {
        expect(manifest.integration_type).toBe(key);
      }
    });
  });

  describe('Outlook manifest (Story 54.1)', () => {
    const outlook = INTEGRATION_MANIFESTS.outlook;

    it('is read-only', () => {
      expect(outlook.integration_type).toBe('outlook');
      expect(outlook.sync_direction).toBe('read_only');
      expect(outlook.sync_direction_key).toBe(
        'manifest.syncDirection.readOnly'
      );
    });

    it('lists contact fields, contact photos (Story 54.3) and the account email as accessed', () => {
      expect(outlook.accessed_data.map((f) => f.label_key)).toEqual([
        'manifest.outlook.accessed.contactNames',
        'manifest.outlook.accessed.emailAddresses',
        'manifest.outlook.accessed.phoneNumbers',
        'manifest.outlook.accessed.companyInfo',
        'manifest.outlook.accessed.contactPhotos',
        'manifest.outlook.accessed.accountEmail',
      ]);
    });

    it('lists mail, calendar, files and contact writes as NOT accessed', () => {
      expect(outlook.not_accessed_data.map((f) => f.label_key)).toEqual([
        'manifest.outlook.notAccessed.emailMessages',
        'manifest.outlook.notAccessed.calendar',
        'manifest.outlook.notAccessed.files',
        'manifest.outlook.notAccessed.contactWrites',
      ]);
    });
  });
});
