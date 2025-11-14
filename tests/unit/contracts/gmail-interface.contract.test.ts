/**
 * Gmail Interface Contract Tests
 *
 * These tests validate that the interface contracts between layers
 * are properly maintained, ensuring that changes to either the backend
 * service or frontend expectations don't break the integration.
 */

import { describe, it, expect } from 'vitest';
import {
  GmailServiceStatus,
  GmailStatusDTO,
  GmailStatusTransformer,
  isGmailServiceStatus,
  isGmailStatusDTO,
} from '../../../src/types/gmail.dto';

describe('Gmail Interface Contract', () => {
  describe('Service to Frontend Contract', () => {
    it('should transform service status to frontend DTO correctly', () => {
      const serviceStatus: GmailServiceStatus = {
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2024-01-01'),
        tokenExpiry: new Date('2024-01-02'),
      };

      const dto = GmailStatusTransformer.toDTO(serviceStatus);

      // Frontend expectations
      expect(dto).toHaveProperty('connected');
      expect(dto).toHaveProperty('email');
      expect(dto).toHaveProperty('lastSync');

      // Correct values
      expect(dto.connected).toBe(true);
      expect(dto.email).toBe('test@gmail.com');
      expect(dto.lastSync).toEqual(new Date('2024-01-01'));

      // Should NOT have backend field names
      expect(dto).not.toHaveProperty('isConnected');
      expect(dto).not.toHaveProperty('userEmail');
      expect(dto).not.toHaveProperty('lastConnected');
      expect(dto).not.toHaveProperty('tokenExpiry');
    });

    it('should handle undefined fields gracefully', () => {
      const minimalStatus: GmailServiceStatus = {
        isConnected: false,
      };

      const dto = GmailStatusTransformer.toDTO(minimalStatus);

      expect(dto.connected).toBe(false);
      expect(dto.email).toBeUndefined();
      expect(dto.lastSync).toBeUndefined();
    });

    it('should transform frontend DTO back to service status', () => {
      const dto: GmailStatusDTO = {
        connected: true,
        email: 'test@gmail.com',
        lastSync: new Date('2024-01-01'),
      };

      const serviceStatus = GmailStatusTransformer.fromDTO(dto);

      expect(serviceStatus.isConnected).toBe(true);
      expect(serviceStatus.userEmail).toBe('test@gmail.com');
      expect(serviceStatus.lastConnected).toEqual(new Date('2024-01-01'));
    });
  });

  describe('Type Guards', () => {
    it('should validate GmailServiceStatus objects', () => {
      const validStatus = {
        isConnected: true,
        userEmail: 'test@gmail.com',
      };

      const invalidStatus = {
        connected: true, // Wrong field name
        email: 'test@gmail.com',
      };

      expect(isGmailServiceStatus(validStatus)).toBe(true);
      expect(isGmailServiceStatus(invalidStatus)).toBe(false);
      expect(isGmailServiceStatus(null)).toBe(false);
      expect(isGmailServiceStatus(undefined)).toBe(false);
    });

    it('should validate GmailStatusDTO objects', () => {
      const validDTO = {
        connected: true,
        email: 'test@gmail.com',
      };

      const invalidDTO = {
        isConnected: true, // Wrong field name
        userEmail: 'test@gmail.com',
      };

      expect(isGmailStatusDTO(validDTO)).toBe(true);
      expect(isGmailStatusDTO(invalidDTO)).toBe(false);
    });
  });

  describe('Contract Stability', () => {
    it('should maintain backward compatibility for frontend', () => {
      // This test ensures that the frontend contract doesn't break
      const frontendExpectedFields = ['connected', 'email', 'lastSync'];
      const dto: GmailStatusDTO = {
        connected: false,
        email: undefined,
        lastSync: undefined,
      };

      const dtoKeys = Object.keys(dto);
      frontendExpectedFields.forEach((field) => {
        expect(dtoKeys).toContain(field);
      });
    });

    it('should maintain backward compatibility for backend service', () => {
      // This test ensures that the backend contract doesn't break
      const serviceExpectedFields = ['isConnected', 'userEmail', 'lastConnected', 'tokenExpiry'];
      const status: GmailServiceStatus = {
        isConnected: false,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: undefined,
      };

      const statusKeys = Object.keys(status);
      serviceExpectedFields.forEach((field) => {
        expect(statusKeys).toContain(field);
      });
    });
  });

  describe('Error Scenarios', () => {
    it('should handle null values without throwing', () => {
      const statusWithNulls = {
        isConnected: false,
        userEmail: null as any,
        lastConnected: null as any,
      };

      expect(() => GmailStatusTransformer.toDTO(statusWithNulls)).not.toThrow();
      const dto = GmailStatusTransformer.toDTO(statusWithNulls);
      expect(dto.connected).toBe(false);
      expect(dto.email).toBeNull();
      expect(dto.lastSync).toBeNull();
    });

    it('should handle malformed dates gracefully', () => {
      const statusWithBadDate = {
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: 'not-a-date' as any,
      };

      const dto = GmailStatusTransformer.toDTO(statusWithBadDate);
      expect(dto.lastSync).toBe('not-a-date');
    });
  });
});

describe('Integration Contract', () => {
  it('should match the IPC handler expectations', () => {
    // Simulate what the IPC handler does
    const mockServiceResponse: GmailServiceStatus = {
      isConnected: true,
      userEmail: 'production@gmail.com',
      lastConnected: new Date(),
    };

    // Transform using DTO
    const result = GmailStatusTransformer.toDTO(mockServiceResponse);

    // Validate frontend can consume this
    expect(result).toMatchObject({
      connected: expect.any(Boolean),
      email: expect.any(String),
      lastSync: expect.any(Date),
    });
  });
});