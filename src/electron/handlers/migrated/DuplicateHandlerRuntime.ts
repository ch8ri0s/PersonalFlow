// SPDX-License-Identifier: EUPL-1.2
/**
 * Lazy construction + facade guards for duplicate IPC handlers.
 * Registration stays parse → delegate → wrap.
 */
import { logger } from '../../../utils/logger';
import { FieldPinRepository } from '../../../repositories/FieldPinRepository';
import type { DuplicateReviewService } from '../../../services/kg/workflows/DuplicateReviewService';
import type { DuplicateDetectionService } from '../../../services/kg/workflows/DuplicateDetectionService';
import type { DuplicateHandlerServices } from './duplicate-services.types';
import type {
  PinFieldRequest,
  UnpinFieldRequest,
} from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';

type ReviewOk = { ok: true; review: DuplicateReviewService };
type DetectOk = { ok: true; detect: DuplicateDetectionService };
type FacadeErr = {
  ok: false;
  response: { success: false; error: string; code?: string };
};

export class DuplicateHandlerRuntime {
  constructor(private readonly services: DuplicateHandlerServices) {}

  get entityService(): DuplicateHandlerServices['kgEntityService'] {
    return this.services.kgEntityService;
  }

  pinRepo(): FieldPinRepository | null {
    return (
      this.services.fieldPinRepository ??
      (this.services.db ? new FieldPinRepository(this.services.db) : null)
    );
  }

  requireReview(): ReviewOk | FacadeErr {
    const facade = this.services.duplicatesFacade;
    if (!facade) {
      logger.error(
        'DuplicatesFacade not initialized (review namespace required)'
      );
      return {
        ok: false,
        response: {
          success: false,
          error: 'Duplicate review service not available',
        },
      };
    }
    return { ok: true, review: facade.review };
  }

  requireDetect(): DetectOk | FacadeErr {
    const facade = this.services.duplicatesFacade;
    if (!facade) {
      logger.error('DuplicatesFacade not initialized (detect namespace)');
      return {
        ok: false,
        response: {
          success: false,
          error: 'Duplicate detection service not available',
          code: 'SERVICE_UNAVAILABLE',
        },
      };
    }
    return { ok: true, detect: facade.detect };
  }

  async pinField(params: PinFieldRequest) {
    const repo = this.pinRepo();
    if (!repo) {
      logger.error('Database not available for duplicate:pin-field');
      return {
        success: false,
        error: 'Database not available',
        code: 'SERVICE_UNAVAILABLE',
      };
    }

    try {
      repo.pin(params.entity_id, params.field, params.value);
      logger.debug('Pinned field', {
        entity_id: params.entity_id,
        field: params.field,
      });
      return { success: true };
    } catch (error) {
      logger.error('Error pinning field:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to pin field',
      };
    }
  }

  async unpinField(params: UnpinFieldRequest) {
    const repo = this.pinRepo();
    if (!repo) {
      logger.error('Database not available for duplicate:unpin-field');
      return {
        success: false,
        error: 'Database not available',
        code: 'SERVICE_UNAVAILABLE',
      };
    }

    try {
      repo.unpin(params.entity_id, params.field);
      logger.debug('Unpinned field', {
        entity_id: params.entity_id,
        field: params.field,
      });
      return { success: true };
    } catch (error) {
      logger.error('Error unpinning field:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to unpin field',
      };
    }
  }
}

export function handlerFailure(
  error: unknown,
  fallback: string,
  logMessage: string = fallback
) {
  logger.error(logMessage, error as Error);
  return {
    success: false as const,
    error: error instanceof Error ? error.message : fallback,
  };
}
