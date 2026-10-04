// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Field Selection Service
 *
 * Handles field de-duplication, option generation, selection validation,
 * and preview building for N-way contact merge operations.
 */

import type { Entity } from '../../EntityService.types';
import type {
  FieldOption,
  RelationOption,
  MergeFieldSelections,
  MergePreview,
  MergeValidationResult,
  MergeValidationError,
  FieldSelectionOptions,
} from '../../../../types/merge';

/**
 * Relation data structure from relationship queries
 */
interface RelationData {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: {
    value?: string;
    type?: string;
    is_primary?: boolean;
  };
  is_current: boolean;
}

export class MergeFieldSelectionService {
  /**
   * Generate de-duplicated field options from candidates for a single-value field.
   * Tracks which candidates have each unique value.
   *
   * @param candidates Array of contact entities
   * @param fieldName Property name to extract (first_name, last_name, etc.)
   * @returns Array of de-duplicated field options
   */
  generateFieldOptions(candidates: Entity[], fieldName: string): FieldOption[] {
    const valueMap = new Map<string, string[]>();

    // Collect values from all candidates
    for (const candidate of candidates) {
      const rawValue = candidate.properties?.[fieldName];
      const value = typeof rawValue === 'string' ? rawValue.trim() : '';

      // Skip empty/null values
      if (!value) continue;

      const existing = valueMap.get(value) || [];
      existing.push(candidate.id);
      valueMap.set(value, existing);
    }

    // Determine if all candidates have the same value (auto-select)
    const uniqueValueCount = valueMap.size;
    const totalCandidates = candidates.length;
    const allSameValue =
      uniqueValueCount === 1 &&
      Array.from(valueMap.values())[0]?.length === totalCandidates;

    // Convert to FieldOption array
    return Array.from(valueMap.entries()).map(([value, sourceIds]) => ({
      value,
      source_entity_ids: sourceIds,
      display_label:
        sourceIds.length > 1
          ? `${value} (${sourceIds.length} contacts)`
          : value,
      is_auto_selected: allSameValue,
    }));
  }

  /**
   * Generate de-duplicated relation options for emails, phones, or meeting IDs.
   * Emails are de-duplicated case-insensitively, phones and meeting IDs by exact match.
   *
   * @param candidates Array of contact entities
   * @param relations Array of relations (has_email, has_phone, or has_meeting_id)
   * @param type 'email', 'phone', or 'meeting'
   * @returns Array of de-duplicated relation options
   */
  generateRelationOptions(
    candidates: Entity[],
    relations: RelationData[],
    type: 'email' | 'phone' | 'meeting'
  ): RelationOption[] {
    // Get candidate IDs for filtering
    const candidateIds = new Set(candidates.map((c) => c.id));

    // Map type to relation_type
    const relationTypeMap: Record<string, string> = {
      email: 'has_email',
      phone: 'has_phone',
      meeting: 'has_meeting_id',
    };
    const targetRelationType = relationTypeMap[type];

    // Filter relations to only those from our candidates
    const relevantRelations = relations.filter(
      (r) =>
        candidateIds.has(r.from_entity_id) &&
        r.relation_type === targetRelationType &&
        r.is_current !== false
    );

    // De-duplicate by value. Production has_email edges do not store the
    // address on relation.properties.value (it lives on the Email entity).
    // Still offer those edges — keyed by to_entity_id — so auto-select
    // cannot be empty and mergeRelationsSelectively will not delete them.
    const seenValues = new Map<string, RelationOption>();

    for (const relation of relevantRelations) {
      const rawValue = (relation.properties?.value || '').trim();

      // Normalize for de-duplication: emails case-insensitive, phones and meetings exact
      let normalizedKey = `__entity:${relation.to_entity_id}`;
      if (rawValue) {
        normalizedKey = type === 'email' ? rawValue.toLowerCase() : rawValue;
      }

      // Keep first occurrence (could be enhanced to prefer primary)
      if (!seenValues.has(normalizedKey)) {
        seenValues.set(normalizedKey, {
          entity_id: relation.to_entity_id,
          value: rawValue,
          type: relation.properties?.type,
          source_contact_id: relation.from_entity_id,
          is_primary: relation.properties?.is_primary ?? false,
        });
      }
    }

    return Array.from(seenValues.values());
  }

  /**
   * Validate user's field selections.
   * Required: first_name, last_name
   * Optional: company_id, emails, phones
   *
   * @param selections User's merge field selections
   * @returns Validation result with errors if invalid
   */
  validateSelections(selections: MergeFieldSelections): MergeValidationResult {
    const errors: MergeValidationError[] = [];

    // First name is required
    if (!selections.first_name || selections.first_name.trim() === '') {
      errors.push({
        field: 'first_name',
        message: 'First name is required',
      });
    }

    // Last name is required
    if (!selections.last_name || selections.last_name.trim() === '') {
      errors.push({
        field: 'last_name',
        message: 'Last name is required',
      });
    }

    // company_id is optional (null is valid)
    // selected_email_ids is optional (empty array is valid)
    // selected_phone_ids is optional (empty array is valid)

    return {
      is_valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Build a preview of the merged contact from selections.
   *
   * @param selections User's merge field selections
   * @param options Available field and relation options
   * @returns Preview of the merged contact
   */
  buildPreview(
    selections: MergeFieldSelections,
    options: FieldSelectionOptions
  ): MergePreview {
    // Get company name from options if company_id is selected
    let companyName: string | null = null;
    if (selections.company_id) {
      const companyOption = options.company_options.find(
        (o) => o.value === selections.company_id
      );
      // Use display_label as company name (it contains the actual name)
      companyName = companyOption?.display_label ?? null;
    }

    // Filter selected emails from options
    const selectedEmails = options.email_options
      .filter((e) => selections.selected_email_ids.includes(e.entity_id))
      .map((e) => ({
        address: e.value,
        type: e.type,
        is_primary: e.is_primary,
      }));

    // Filter selected phones from options
    const selectedPhones = options.phone_options
      .filter((p) => selections.selected_phone_ids.includes(p.entity_id))
      .map((p) => ({
        number: p.value,
        type: p.type,
        is_primary: p.is_primary,
      }));

    // Filter selected meeting IDs from options
    const selectedMeetings = (options.meeting_options || [])
      .filter((m) => selections.selected_meeting_ids.includes(m.entity_id))
      .map((m) => ({
        meeting_id: m.value,
        platform: m.type || 'other',
        is_primary: m.is_primary,
      }));

    const firstName = selections.first_name || '';
    const lastName = selections.last_name || '';

    return {
      first_name: firstName,
      last_name: lastName,
      full_name: `${firstName} ${lastName}`.trim(),
      company_name: companyName,
      emails: selectedEmails,
      phones: selectedPhones,
      meeting_ids: selectedMeetings,
    };
  }

  /**
   * Generate auto-selections for fields with identical values across all candidates.
   *
   * @param options Field selection options
   * @returns Partial selections with auto-selected values
   */
  generateAutoSelections(
    options: FieldSelectionOptions
  ): Partial<MergeFieldSelections> {
    const autoSelections: Partial<MergeFieldSelections> = {};

    // Auto-select first_name if all candidates have same value
    const autoFirstName = options.first_name_options.find(
      (o) => o.is_auto_selected
    );
    if (autoFirstName) {
      autoSelections.first_name = autoFirstName.value;
    }

    // Auto-select last_name if all candidates have same value
    const autoLastName = options.last_name_options.find(
      (o) => o.is_auto_selected
    );
    if (autoLastName) {
      autoSelections.last_name = autoLastName.value;
    }

    // Auto-select company if all candidates have same value
    const autoCompany = options.company_options.find((o) => o.is_auto_selected);
    if (autoCompany) {
      autoSelections.company_id = autoCompany.value;
    }

    // Auto-select all emails, phones, and meeting IDs by default
    autoSelections.selected_email_ids = options.email_options.map(
      (e) => e.entity_id
    );
    autoSelections.selected_phone_ids = options.phone_options.map(
      (p) => p.entity_id
    );
    autoSelections.selected_meeting_ids = (options.meeting_options || []).map(
      (m) => m.entity_id
    );

    return autoSelections;
  }

  /**
   * Generate all field selection options for a merge operation.
   *
   * @param candidates Array of contact entities
   * @param relations Array of all relations for the candidates
   * @returns Complete field selection options
   */
  generateAllOptions(
    candidates: Entity[],
    relations: RelationData[]
  ): FieldSelectionOptions {
    return {
      first_name_options: this.generateFieldOptions(candidates, 'first_name'),
      last_name_options: this.generateFieldOptions(candidates, 'last_name'),
      company_options: this.generateFieldOptions(candidates, 'company_id'),
      email_options: this.generateRelationOptions(
        candidates,
        relations,
        'email'
      ),
      phone_options: this.generateRelationOptions(
        candidates,
        relations,
        'phone'
      ),
      meeting_options: this.generateRelationOptions(
        candidates,
        relations,
        'meeting'
      ),
    };
  }
}
