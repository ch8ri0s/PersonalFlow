// SPDX-License-Identifier: EUPL-1.2
/**
 * Golden-record builder: merges a cluster of duplicate records into one
 * canonical record, tracking per-field provenance and confidence.
 */
import {
  DEFAULT_MERGE_CONFIG,
  type MergeCandidate,
  type MergeConfig,
  type MergeResult,
} from './mergeTypes';

export class GoldenRecordBuilder {
  private readonly config: MergeConfig;

  constructor(config: MergeConfig = DEFAULT_MERGE_CONFIG) {
    this.config = config;
  }

  build(candidates: MergeCandidate[]): MergeResult {
    if (!candidates || candidates.length === 0) {
      throw new Error(
        'GoldenRecordBuilder.build requires at least one candidate'
      );
    }

    const sorted = this.sortByPriority(candidates);
    const fields = this.collectFields(candidates);

    const properties: Record<string, unknown> = {};
    const fieldSources: Record<string, string> = {};
    const fieldConfidence: Record<string, number> = {};

    for (const field of fields) {
      const valuesWithSources = sorted.map((c) => ({
        value: c.properties[field],
        sourceId: c.id,
      }));
      const best = this.selectBestValue(valuesWithSources);
      properties[field] = best.value;
      fieldSources[field] = best.sourceId;
      fieldConfidence[field] = this.calculateFieldConfidence(
        valuesWithSources.map((v) => v.value)
      );
    }

    return {
      goldenRecord: { id: sorted[0].id, properties },
      mergedIds: candidates.map((c) => c.id),
      fieldSources,
      fieldConfidence,
    };
  }

  private sortByPriority(candidates: MergeCandidate[]): MergeCandidate[] {
    return [...candidates].sort((a, b) => {
      if (this.config.preferRecent) {
        const timeDiff = b.updatedAt.getTime() - a.updatedAt.getTime();
        if (timeDiff !== 0) return timeDiff;
      }
      const ai = this.config.sourcePriority.indexOf(a.source);
      const bi = this.config.sourcePriority.indexOf(b.source);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  }

  private collectFields(candidates: MergeCandidate[]): string[] {
    const set = new Set<string>();
    for (const c of candidates) {
      for (const k of Object.keys(c.properties)) set.add(k);
    }
    return Array.from(set);
  }

  private selectBestValue(
    valuesWithSources: Array<{ value: unknown; sourceId: string }>
  ): { value: unknown; sourceId: string } {
    let selectedIndex = 0;
    if (this.config.preferComplete) {
      for (let i = 0; i < valuesWithSources.length; i++) {
        if (!this.isEmpty(valuesWithSources[i].value)) {
          selectedIndex = i;
          break;
        }
      }
    }
    return valuesWithSources[selectedIndex];
  }

  private calculateFieldConfidence(values: unknown[]): number {
    const nonEmpty = values.filter((v) => !this.isEmpty(v));
    if (nonEmpty.length === 0) return 1;
    const reference = nonEmpty[0];
    const matches = nonEmpty.filter((v) =>
      this.valuesEqual(v, reference)
    ).length;
    return matches / nonEmpty.length;
  }

  private isEmpty(value: unknown): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value === 'string') return value.trim().length === 0;
    if (Array.isArray(value)) return value.length === 0;
    return false;
  }

  private valuesEqual(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
  }
}
