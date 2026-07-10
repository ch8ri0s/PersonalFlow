// SPDX-License-Identifier: EUPL-1.2
/**
 * Weighted contact-pair similarity scoring (probabilistic matcher).
 *
 * Names use a fuzzy/phonetic/token blend; email and phone are exact after
 * normalization; the overall score is a weighted average over the fields that
 * are present in BOTH contacts, plus corroboration floors.
 */
import { fuzzyRatio, phoneticSimilarity } from './helpers';

export interface NormalizedContact {
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  company: string;
}

export interface SimilarityResult {
  overall: number;
  fieldScores: Record<string, number>;
}

const FIELD_WEIGHTS: Record<string, number> = {
  email: 0.35,
  phone: 0.15,
  firstName: 0.2,
  lastName: 0.2,
  company: 0.1,
};

/**
 * Name similarity blend: max(fuzzy, phonetic)*0.7 + fuzzy*0.1 + token*0.2.
 */
export function calculateNameSimilarity(name1: string, name2: string): number {
  const a = (name1 ?? '').trim();
  const b = (name2 ?? '').trim();
  if (!a && !b) return 1;
  if (!a || !b) return 0;

  const fuzzy = fuzzyRatio(a, b);
  const phon = phoneticSimilarity(a, b);

  const t1 = a.toLowerCase().split(/\s+/).filter(Boolean);
  const t2 = b.toLowerCase().split(/\s+/).filter(Boolean);
  const common = t1.filter((t) => t2.includes(t)).length;
  const maxTokens = Math.max(t1.length, t2.length);
  const token = maxTokens > 0 ? common / maxTokens : 0;

  const combined = Math.max(fuzzy, phon) * 0.7 + fuzzy * 0.1 + token * 0.2;
  return Math.min(1, combined);
}

function isPresent(a: string, b: string): boolean {
  return Boolean((a ?? '').trim()) && Boolean((b ?? '').trim());
}

function exactScore(a: string, b: string): number {
  return (a ?? '').trim() === (b ?? '').trim() ? 1 : 0;
}

/**
 * Composite similarity between two normalized contacts.
 */
export function calculateContactSimilarity(
  c1: NormalizedContact,
  c2: NormalizedContact
): SimilarityResult {
  const fieldScores: Record<string, number> = {};
  let weightedSum = 0;
  let totalWeight = 0;

  const addField = (field: string, present: boolean, score: number) => {
    fieldScores[field] = score;
    if (present) {
      weightedSum += score * FIELD_WEIGHTS[field];
      totalWeight += FIELD_WEIGHTS[field];
    }
  };

  addField(
    'email',
    isPresent(c1.email, c2.email),
    exactScore(c1.email, c2.email)
  );
  addField(
    'phone',
    isPresent(c1.phone, c2.phone),
    exactScore(c1.phone, c2.phone)
  );
  addField(
    'firstName',
    isPresent(c1.firstName, c2.firstName),
    calculateNameSimilarity(c1.firstName, c2.firstName)
  );
  addField(
    'lastName',
    isPresent(c1.lastName, c2.lastName),
    calculateNameSimilarity(c1.lastName, c2.lastName)
  );
  addField(
    'company',
    isPresent(c1.company, c2.company),
    fuzzyRatio(c1.company, c2.company)
  );

  let overall = totalWeight > 0 ? weightedSum / totalWeight : 0;

  const fullName = calculateNameSimilarity(
    `${c1.firstName} ${c1.lastName}`.trim(),
    `${c2.firstName} ${c2.lastName}`.trim()
  );
  fieldScores.fullName = fullName;

  // Full-name agreement boost (up to +15%).
  if (fullName > 0.85) {
    overall = Math.min(1, overall + (fullName - 0.85));
  }
  // Exact email + corroborating name signal → high-confidence floor.
  if (
    fieldScores.email === 1 &&
    (fieldScores.lastName >= 0.6 || fullName >= 0.5)
  ) {
    overall = Math.max(overall, 0.95);
  }
  // Same full name but contradicting emails → moderate floor.
  if (fullName === 1 && fieldScores.email === 0) {
    overall = Math.max(overall, 0.87);
  }

  return { overall, fieldScores };
}
