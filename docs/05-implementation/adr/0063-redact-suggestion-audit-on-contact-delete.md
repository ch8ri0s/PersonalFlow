# ADR-0063: Redact suggestion audit copies when a Contact is deleted

**Status:** Accepted
**Date:** 2026-11-27
**PR:** #1119

## Context

`ai_suggestion_audit.before_json` and `original_payload`, and `ai_suggestions.payload`, keep full copies of contact data. Contact deletes are soft (`is_current = 0`), and audit rows only disappear with their suggestion (CASCADE). For a privacy-focused CRM, deleting a contact left its values behind in these copies (DW-335). A related gap let the duplicate scan store pairs naming contacts deleted mid-scan (DW-325).

## Decision

- Deleting a Contact redacts, in one transaction (`AISuggestionRepository.redactContact`): `before_json` and `original_payload` on its own audit rows; `original_payload` on every audit row of each suggestion linked to it (including the `approved` row); and the suggestion payload, replaced by `{"redacted":true}`. Trail columns (`action`, `user_id`, `entity_id`, `suggestion_id`, `created_at`) stay.
- Two best-effort triggers: a `'deleted'` subscriber on the entity facade, and an idempotent startup sweep over non-current Contacts with un-redacted rows (covers past deletes and failed redactions).
- `deleteEntity` accepts `{ cause: 'merge' }`; merge passes it so redaction skips merges.
- Migration adds an index on `ai_suggestion_audit(entity_id)`.
- Duplicate scan writes with `INSERT … SELECT … WHERE EXISTS(current)` on both contacts, and the listing hides pairs with a non-current contact.
- A restored contact does not get redacted data back (accepted trade-off).

## Consequences

- Erasure is best-effort, not a delete-time guarantee; the sweep makes it eventually consistent.
- Audit rows of the contact's relations, observations and owned Email/Phone entities are not yet redacted (DW-366).
- New repository and facade contract surface (`cause` option) that other delete paths must respect.

## Alternatives considered

- Purging audit rows entirely: rejected to keep the audit trail.
- Matching by `entity_id` only: rejected, it misses the `approved` row and suggestion payloads.
