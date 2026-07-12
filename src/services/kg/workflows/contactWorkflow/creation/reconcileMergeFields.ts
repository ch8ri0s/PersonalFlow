// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-field reconcile for the auto-merge path (Story 50.6, FR-AR8 / UU-3).
 *
 * Replaces the stale-wins spread `{ ...incoming, ...stored }` in
 * `ContactCreationWorkflow.applyAutoMerge`, where the STORED (older) value
 * won every populated field and the fresh capture value was silently
 * dropped. This pure classifier splits the incoming fields into:
 *
 * - **fills**  — the stored field is empty/absent, so the incoming value is
 *   applied (empty → populated is a fill, never a conflict).
 * - **conflicts** — both sides are populated and differ (case-insensitive,
 *   trimmed). The incoming value is NOT applied and NOT dropped silently — it
 *   is surfaced (the caller pushes a warning + keeps the matched pair in
 *   `duplicates_found` for review).
 *
 * Never-delete: an empty incoming value is never a change (it can't blank a
 * stored value). Only scalar fields are classified — arrays/objects (emails,
 * phones, tags, …) keep their existing additive/merge semantics untouched.
 */

/** A field the stored side already has, that the fresh capture disagrees with. */
export interface MergeFieldConflict {
  field: string;
  /** Stored value (kept). */
  prior: unknown;
  /** Incoming value (surfaced for review, NOT applied). */
  next: unknown;
}

export interface MergeReconcileResult {
  /** Fields safe to apply (stored empty → take incoming). */
  fills: Record<string, unknown>;
  /** Populated-vs-populated disagreements to surface, never auto-apply. */
  conflicts: MergeFieldConflict[];
}

/**
 * Metadata / volatile scalars: fill when the stored side is empty, otherwise
 * keep the stored value silently — never treat a difference as a review-worthy
 * conflict (a changed photo-CDN URL or provenance tag would otherwise demote
 * nearly every legitimate merge).
 */
const FILL_ONLY_KEYS = new Set<string>([
  'source',
  'company_id',
  'profile_photo_url',
  'company_logo_url',
]);

function isScalar(value: unknown): value is string | number | boolean {
  const t = typeof value;
  return t === 'string' || t === 'number' || t === 'boolean';
}

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  );
}

/**
 * Equal after trim + case-fold — mirrors `equalsCI` in
 * `src/electron/services/linkedinTabDiff.ts` (a deliberate copy: this workflow
 * lives in `src/services` and must not import from `src/electron`). Cross-type
 * values are coerced via `String()`, so `1` and `'1'` compare equal — chosen to
 * avoid false conflicts on numeric-ish fields.
 */
function sameValue(a: unknown, b: unknown): boolean {
  return (
    String(a).trim().toLocaleLowerCase() ===
    String(b).trim().toLocaleLowerCase()
  );
}

type FieldVerdict =
  | { kind: 'skip' }
  | { kind: 'fill'; value: unknown }
  | { kind: 'conflict'; prior: unknown; next: unknown };

/**
 * Verdict for one incoming field vs. its stored counterpart. Skip covers:
 * non-scalar incoming (arrays/objects keep their own semantics), empty
 * incoming (never-delete), non-scalar stored shape, equal-after-normalize, and
 * FILL_ONLY metadata differences.
 */
function classifyField(
  key: string,
  value: unknown,
  storedValue: unknown
): FieldVerdict {
  if (!isScalar(value) || isEmpty(value)) return { kind: 'skip' };
  if (storedValue != null && !isScalar(storedValue)) return { kind: 'skip' };
  if (isEmpty(storedValue)) {
    return {
      kind: 'fill',
      value: typeof value === 'string' ? value.trim() : value,
    };
  }
  if (sameValue(storedValue, value)) return { kind: 'skip' };
  if (FILL_ONLY_KEYS.has(key)) return { kind: 'skip' };
  return { kind: 'conflict', prior: storedValue, next: value };
}

/**
 * Classify each incoming scalar field against the stored contact's properties.
 * @param stored the matched contact's current `properties`
 * @param incoming the fresh capture's flattened scalar fields
 */
export function reconcileMergeFields(
  stored: Record<string, unknown>,
  incoming: Record<string, unknown>
): MergeReconcileResult {
  const fills: Record<string, unknown> = {};
  const conflicts: MergeFieldConflict[] = [];

  for (const [key, value] of Object.entries(incoming)) {
    const verdict = classifyField(key, value, stored[key]);
    if (verdict.kind === 'fill') {
      fills[key] = verdict.value;
    } else if (verdict.kind === 'conflict') {
      conflicts.push({ field: key, prior: verdict.prior, next: verdict.next });
    }
  }

  return { fills, conflicts };
}

/**
 * Story 50.6 — the scalar profile fields the auto-merge reconciler is allowed
 * to fill. Control-plane / relationship / array fields (`email(s)`,
 * `phone(s)`, `notes`, `tags`, `title`, `company_id`, `video_accounts`, and
 * any custom keys) are deliberately EXCLUDED so a stale-wins fix can never
 * write an unintended fill for a field it was never meant to touch.
 */
const RECONCILE_SCALAR_FIELDS = [
  'first_name',
  'last_name',
  'job_title',
  'company',
  'headline',
  'location',
  'linkedin_url',
] as const;

/**
 * Flatten a contact_data payload (nested `properties` hoisted to top level,
 * like `createContactEntity`) and restrict it to the scalar allowlist above —
 * the exact `incoming` shape `reconcileMergeFields` expects. Extracted from
 * `ContactCreationWorkflow.applyAutoMerge` to keep that file within max-lines.
 */
export function buildReconcileIncoming(
  contactData: { properties?: unknown } & Record<string, unknown>
): Record<string, unknown> {
  const nestedProps =
    contactData.properties && typeof contactData.properties === 'object'
      ? (contactData.properties as Record<string, unknown>)
      : {};
  const flattened: Record<string, unknown> = { ...nestedProps, ...contactData };
  delete flattened.properties;

  const incoming: Record<string, unknown> = {};
  for (const key of RECONCILE_SCALAR_FIELDS) {
    if (key in flattened) incoming[key] = flattened[key];
  }
  return incoming;
}
