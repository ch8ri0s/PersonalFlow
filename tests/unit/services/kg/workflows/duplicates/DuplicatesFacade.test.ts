// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for DuplicatesFacade composition.
 *
 * The facade is pure composition: each namespace property MUST be the
 * underlying service reference passed in via constructor or factory.
 * That contract is what consumers (handlers, MCP, workflows) rely on
 * when they migrate from `services.kgDuplicateReviewService.X` to
 * `services.duplicatesFacade.review.X`.
 */

import { describe, it, expect } from 'vitest';
import {
  DuplicatesFacade,
  createDuplicatesFacade,
} from '../../../../../../src/services/kg/workflows/duplicates';
import type { DuplicateDetectionService } from '../../../../../../src/services/kg/workflows/DuplicateDetectionService';
import type { DuplicateReviewService } from '../../../../../../src/services/kg/workflows/DuplicateReviewService';
import type { EntityMergeService } from '../../../../../../src/services/kg/workflows/EntityMergeService';

describe('DuplicatesFacade', () => {
  // Sentinel objects used as service stand-ins — the facade is pure
  // composition, so it doesn't need real service behavior to verify wiring.
  const detect = {
    __tag: 'detect-stub',
  } as unknown as DuplicateDetectionService;
  const review = { __tag: 'review-stub' } as unknown as DuplicateReviewService;
  const merge = { __tag: 'merge-stub' } as unknown as EntityMergeService;

  describe('constructor', () => {
    it('exposes detect/review/merge namespaces holding the supplied service references', () => {
      const facade = new DuplicatesFacade(detect, review, merge);

      expect(facade.detect).toBe(detect);
      expect(facade.review).toBe(review);
      expect(facade.merge).toBe(merge);
    });

    it('marks namespace properties as readonly at the type level', () => {
      const facade = new DuplicatesFacade(detect, review, merge);

      // The TypeScript compiler enforces readonly; this expect is just a
      // smoke check that the field is accessible and stable.
      const detectRef = facade.detect;
      expect(detectRef).toBe(detect);
    });
  });

  describe('createDuplicatesFacade factory', () => {
    it('produces a DuplicatesFacade with matching namespace bindings', () => {
      const facade = createDuplicatesFacade({ detect, review, merge });

      expect(facade).toBeInstanceOf(DuplicatesFacade);
      expect(facade.detect).toBe(detect);
      expect(facade.review).toBe(review);
      expect(facade.merge).toBe(merge);
    });

    it('produces a DuplicatesFacade regardless of named-arg order in the call site', () => {
      const facade = createDuplicatesFacade({
        merge,
        review,
        detect,
      });

      expect(facade.detect).toBe(detect);
      expect(facade.review).toBe(review);
      expect(facade.merge).toBe(merge);
    });
  });
});
