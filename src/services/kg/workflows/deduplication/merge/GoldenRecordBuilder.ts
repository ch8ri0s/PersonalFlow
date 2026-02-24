// SPDX-License-Identifier: EUPL-1.2
/**
 * Golden Record Builder
 *
 * Creates merged "golden records" from duplicate clusters using
 * configurable precedence rules for field selection.
 *
 * @module deduplication/merge
 * @see FR-035: Golden record creation with configurable precedence rules
 */

import { v4 as uuidv4 } from 'uuid';
import { type MergeConfig, DEFAULT_DEDUP_CONFIG } from '../config';

/**
 * Source of a record (affects merge priority)
 */
export type RecordSource = 'manual' | 'import' | 'api' | 'sync';

/**
 * A candidate record for merging
 */
export interface MergeCandidate {
  /** Unique identifier of the record */
  id: string;

  /** Record properties to merge */
  properties: Record<string, unknown>;

  /** Source of the record (affects priority) */
  source: RecordSource;

  /** Last update timestamp */
  updatedAt: Date;
}

/**
 * The result of a golden record build operation
 */
export interface MergeResult {
  /** The merged golden record */
  goldenRecord: {
    id: string;
    properties: Record<string, unknown>;
  };

  /** IDs of all records that were merged */
  mergedIds: string[];

  /** Which source record each field came from */
  fieldSources: Record<string, string>;

  /** Confidence level for each field (1.0 = unanimous, <1.0 = conflict) */
  fieldConfidence: Record<string, number>;
}

/**
 * Configuration options for GoldenRecordBuilder
 */
export interface GoldenRecordBuilderOptions {
  /** Merge configuration */
  merge?: Partial<MergeConfig>;

  /** Maximum cluster size */
  maxClusterSize?: number;
}

/**
 * Builder for creating golden records from duplicate clusters
 *
 * Applies merge rules to select the best value for each field:
 * 1. Completeness: Non-null values preferred over null
 * 2. Recency: More recent values preferred
 * 3. Source priority: manual > import > api > sync
 *
 * @example
 * ```typescript
 * const builder = new GoldenRecordBuilder();
 * const result = builder.build([candidate1, candidate2]);
 * console.log(result.goldenRecord); // Merged record
 * ```
 */
export class GoldenRecordBuilder {
  private readonly config: MergeConfig;
  private readonly maxClusterSize: number;

  /**
   * Creates a new GoldenRecordBuilder
   *
   * @param options - Configuration options
   */
  constructor(options: GoldenRecordBuilderOptions = {}) {
    this.config = {
      ...DEFAULT_DEDUP_CONFIG.merge,
      ...options.merge,
    };
    this.maxClusterSize =
      options.maxClusterSize ?? DEFAULT_DEDUP_CONFIG.clustering.maxClusterSize;
  }

  /**
   * Builds a golden record from merge candidates
   *
   * @param candidates - Records to merge
   * @returns Merge result with golden record and metadata
   * @throws Error if candidates exceed max cluster size
   */
  build(candidates: MergeCandidate[]): MergeResult {
    // Handle edge cases
    if (candidates.length === 0) {
      return {
        goldenRecord: { id: uuidv4(), properties: {} },
        mergedIds: [],
        fieldSources: {},
        fieldConfidence: {},
      };
    }

    if (candidates.length === 1) {
      return {
        goldenRecord: {
          id: uuidv4(),
          properties: { ...candidates[0].properties },
        },
        mergedIds: [candidates[0].id],
        fieldSources: this.buildSingleFieldSources(candidates[0]),
        fieldConfidence: this.buildSingleFieldConfidence(candidates[0]),
      };
    }

    // Validate cluster size
    if (candidates.length > this.maxClusterSize) {
      throw new Error(
        `Cluster size ${candidates.length} exceeds maximum cluster size of ${this.maxClusterSize}`
      );
    }

    // Sort candidates by priority
    const sortedCandidates = this.sortByPriority(candidates);

    // Collect all unique field names
    const allFields = this.collectAllFields(candidates);

    // Build golden record by selecting best value for each field
    const properties: Record<string, unknown> = {};
    const fieldSources: Record<string, string> = {};
    const fieldConfidence: Record<string, number> = {};

    for (const field of allFields) {
      const { value, sourceId, confidence } = this.selectBestValue(
        field,
        sortedCandidates
      );
      properties[field] = value;
      fieldSources[field] = sourceId;
      fieldConfidence[field] = confidence;
    }

    return {
      goldenRecord: {
        id: uuidv4(),
        properties,
      },
      mergedIds: candidates.map((c) => c.id),
      fieldSources,
      fieldConfidence,
    };
  }

  /**
   * Sorts candidates by priority based on configuration
   */
  private sortByPriority(candidates: MergeCandidate[]): MergeCandidate[] {
    return [...candidates].sort((a, b) => {
      // If recency is preferred, sort by date first
      if (this.config.preferRecent) {
        const timeDiff = b.updatedAt.getTime() - a.updatedAt.getTime();
        if (timeDiff !== 0) return timeDiff;
      }

      // Then by source priority
      const aIndex = this.config.sourcePriority.indexOf(a.source);
      const bIndex = this.config.sourcePriority.indexOf(b.source);

      // Lower index = higher priority
      return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
    });
  }

  /**
   * Collects all unique field names from all candidates
   */
  private collectAllFields(candidates: MergeCandidate[]): string[] {
    const fields = new Set<string>();
    for (const candidate of candidates) {
      for (const key of Object.keys(candidate.properties)) {
        fields.add(key);
      }
    }
    return Array.from(fields);
  }

  /**
   * Selects the best value for a field from all candidates
   */
  private selectBestValue(
    field: string,
    sortedCandidates: MergeCandidate[]
  ): { value: unknown; sourceId: string; confidence: number } {
    // Get all values for this field
    const valuesWithSources: Array<{
      value: unknown;
      sourceId: string;
      candidate: MergeCandidate;
    }> = [];

    for (const candidate of sortedCandidates) {
      if (field in candidate.properties) {
        valuesWithSources.push({
          value: candidate.properties[field],
          sourceId: candidate.id,
          candidate,
        });
      }
    }

    if (valuesWithSources.length === 0) {
      return { value: undefined, sourceId: '', confidence: 0 };
    }

    // Check if all values are the same (high confidence)
    const confidence = this.calculateFieldConfidence(
      valuesWithSources.map((v) => v.value)
    );

    // Handle array fields specially
    if (this.isArrayField(valuesWithSources[0].value)) {
      return {
        value: this.mergeArrayField(field, valuesWithSources),
        sourceId: valuesWithSources[0].sourceId,
        confidence,
      };
    }

    // Handle nested object fields
    if (this.isNestedObject(valuesWithSources[0].value)) {
      return {
        value: this.mergeNestedObject(valuesWithSources),
        sourceId: valuesWithSources[0].sourceId,
        confidence,
      };
    }

    // For scalar values, apply preference rules
    let selectedIndex = 0;

    // If preferComplete, find first non-empty value
    if (this.config.preferComplete) {
      for (let i = 0; i < valuesWithSources.length; i++) {
        if (!this.isEmpty(valuesWithSources[i].value)) {
          selectedIndex = i;
          break;
        }
      }
    }

    // If we didn't find a non-empty value or preferComplete is false,
    // use the first value (already sorted by priority)
    const selected = valuesWithSources[selectedIndex];

    return {
      value: selected.value,
      sourceId: selected.sourceId,
      confidence,
    };
  }

  /**
   * Checks if a value is considered empty
   */
  private isEmpty(value: unknown): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value === 'string' && value.trim() === '') return true;
    if (Array.isArray(value) && value.length === 0) return true;
    return false;
  }

  /**
   * Checks if a value is an array
   */
  private isArrayField(value: unknown): boolean {
    return Array.isArray(value);
  }

  /**
   * Checks if a value is a nested object (not array, not null)
   */
  private isNestedObject(value: unknown): boolean {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * Merges properties from a new object into an existing object
   * Used to reduce nesting depth in mergeArrayField
   */
  private mergeObjectProperties(
    existing: Record<string, unknown>,
    newItem: Record<string, unknown>,
    hasPrimary: boolean
  ): { hasPrimary: boolean } {
    if (!this.config.preferRecent) {
      return { hasPrimary };
    }

    // Merge non-undefined properties from new item
    for (const [k, v] of Object.entries(newItem)) {
      if (v !== undefined && existing[k] === undefined) {
        existing[k] = v;
      } else if (k === 'isPrimary' && v === true && !hasPrimary) {
        existing[k] = true;
        hasPrimary = true;
      }
    }

    return { hasPrimary };
  }

  /**
   * Merges array fields from multiple candidates
   *
   * Note: Complex merge logic for handling arrays with objects, primitives and isPrimary
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity
  private mergeArrayField(
    field: string,
    valuesWithSources: Array<{
      value: unknown;
      sourceId: string;
      candidate: MergeCandidate;
    }>
  ): unknown[] {
    const merged: unknown[] = [];
    const seenPrimitives = new Set<string>();
    const seenObjects = new Map<string, unknown>();
    let hasPrimary = false;

    for (const { value } of valuesWithSources) {
      if (!Array.isArray(value)) continue;

      for (const item of value) {
        if (typeof item === 'object' && item !== null) {
          // Object item - dedupe by 'value' key if present
          const objItem = item as Record<string, unknown>;
          const key = String(objItem.value ?? JSON.stringify(item));

          if (seenObjects.has(key)) {
            // Merge properties from more recent using helper
            const existing = seenObjects.get(key) as Record<string, unknown>;
            const mergeResult = this.mergeObjectProperties(
              existing,
              objItem,
              hasPrimary
            );
            hasPrimary = mergeResult.hasPrimary;
          } else {
            // Handle isPrimary - only one should be primary
            const shouldBePrimary = objItem.isPrimary === true && !hasPrimary;
            if (objItem.isPrimary === true && hasPrimary) {
              objItem.isPrimary = false;
            }
            if (shouldBePrimary) {
              hasPrimary = true;
            }
            const copy = { ...objItem };
            seenObjects.set(key, copy);
            merged.push(copy);
          }
        } else {
          // Primitive item - dedupe by value
          const strValue = String(item);
          if (!seenPrimitives.has(strValue)) {
            seenPrimitives.add(strValue);
            merged.push(item);
          }
        }
      }
    }

    return merged;
  }

  /**
   * Merges nested object fields from multiple candidates
   *
   * Note: Complex recursive merge logic for nested objects
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity
  private mergeNestedObject(
    valuesWithSources: Array<{
      value: unknown;
      sourceId: string;
      candidate: MergeCandidate;
    }>
  ): Record<string, unknown> {
    const merged: Record<string, unknown> = {};

    // Collect all keys from all objects
    const allKeys = new Set<string>();
    for (const { value } of valuesWithSources) {
      if (typeof value === 'object' && value !== null) {
        for (const key of Object.keys(value as Record<string, unknown>)) {
          allKeys.add(key);
        }
      }
    }

    // For each key, select best value using same rules
    for (const key of allKeys) {
      const keyValues: Array<{
        value: unknown;
        sourceId: string;
        candidate: MergeCandidate;
      }> = [];

      for (const item of valuesWithSources) {
        const obj = item.value as Record<string, unknown>;
        if (key in obj) {
          keyValues.push({
            value: obj[key],
            sourceId: item.sourceId,
            candidate: item.candidate,
          });
        }
      }

      if (keyValues.length > 0) {
        // If preferComplete, find first non-empty
        let selectedIndex = 0;
        if (this.config.preferComplete) {
          for (let i = 0; i < keyValues.length; i++) {
            if (!this.isEmpty(keyValues[i].value)) {
              selectedIndex = i;
              break;
            }
          }
        }
        merged[key] = keyValues[selectedIndex].value;
      }
    }

    return merged;
  }

  /**
   * Calculates confidence score for a field based on value agreement
   */
  private calculateFieldConfidence(values: unknown[]): number {
    if (values.length === 0) return 0;
    if (values.length === 1) return 1.0;

    // Count how many values are the same as the first non-empty value
    let referenceValue: unknown = undefined;
    for (const v of values) {
      if (!this.isEmpty(v)) {
        referenceValue = v;
        break;
      }
    }

    if (referenceValue === undefined) {
      // All values are empty
      return 1.0;
    }

    let matchCount = 0;
    let totalNonEmpty = 0;

    for (const value of values) {
      if (!this.isEmpty(value)) {
        totalNonEmpty++;
        if (this.valuesEqual(value, referenceValue)) {
          matchCount++;
        }
      }
    }

    if (totalNonEmpty === 0) return 1.0;
    return matchCount / totalNonEmpty;
  }

  /**
   * Compares two values for equality (deep comparison for objects)
   */
  private valuesEqual(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;

    if (typeof a === 'object' && a !== null && b !== null) {
      return JSON.stringify(a) === JSON.stringify(b);
    }

    return false;
  }

  /**
   * Builds field sources for a single candidate
   */
  private buildSingleFieldSources(
    candidate: MergeCandidate
  ): Record<string, string> {
    const sources: Record<string, string> = {};
    for (const key of Object.keys(candidate.properties)) {
      sources[key] = candidate.id;
    }
    return sources;
  }

  /**
   * Builds field confidence for a single candidate (all 1.0)
   */
  private buildSingleFieldConfidence(
    candidate: MergeCandidate
  ): Record<string, number> {
    const confidence: Record<string, number> = {};
    for (const key of Object.keys(candidate.properties)) {
      confidence[key] = 1.0;
    }
    return confidence;
  }
}
