// SPDX-License-Identifier: EUPL-1.2
/**
 * Gmail Data Transfer Objects and Transformers
 *
 * Centralizes the transformation between backend service models
 * and frontend presentation models, following the DTO pattern.
 */

/**
 * Backend service model - what the Gmail service returns
 */
export interface GmailServiceStatus {
  isConnected: boolean;
  userEmail?: string;
  lastConnected?: Date;
  tokenExpiry?: Date;
}

/**
 * Frontend presentation model - what the UI expects
 */
export interface GmailStatusDTO {
  connected: boolean;
  email?: string;
  lastSync?: Date;
}

/**
 * Transform service status to frontend DTO
 * Single responsibility: field mapping and data transformation
 */
export class GmailStatusTransformer {
  static toDTO(serviceStatus: GmailServiceStatus): GmailStatusDTO {
    return {
      connected: serviceStatus.isConnected,
      email: serviceStatus.userEmail,
      lastSync: serviceStatus.lastConnected,
    };
  }

  static fromDTO(dto: GmailStatusDTO): GmailServiceStatus {
    return {
      isConnected: dto.connected,
      userEmail: dto.email,
      lastConnected: dto.lastSync,
    };
  }
}

/**
 * Type guard for runtime validation
 */
export function isGmailServiceStatus(obj: any): obj is GmailServiceStatus {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'isConnected' in obj &&
    typeof obj.isConnected === 'boolean'
  );
}

export function isGmailStatusDTO(obj: any): obj is GmailStatusDTO {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'connected' in obj &&
    typeof obj.connected === 'boolean'
  );
}
