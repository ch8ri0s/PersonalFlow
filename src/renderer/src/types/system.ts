// SPDX-License-Identifier: EUPL-1.2
/**
 * System response types for IPC communication
 */
export interface SystemResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
}

export interface DatabaseResetOptions {
  backup?: boolean;
  confirmationCode: string;
}

export interface LogOptions {
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  data?: Record<string, any>;
}
