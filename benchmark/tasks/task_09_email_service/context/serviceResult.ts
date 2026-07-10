// SPDX-License-Identifier: EUPL-1.2
/**
 * ServiceResult envelope (extracted from src/utils/ServiceResultBuilder.ts).
 * READ-ONLY context — do not edit.
 */
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export class ServiceResultBuilder {
  static success<T>(data: T): ServiceResult<T> {
    return { success: true, data };
  }
  static error<T>(error: string): ServiceResult<T> {
    return { success: false, error };
  }
}
