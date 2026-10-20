# Contract sketch — Story 11-3: per-record interaction timeline

## 1. Boundary

The boundary sits between `RecordTimelineService`, backed by `RecordTimelineRepository`, in the Ledger Process and the contact page's Activity tab in the renderer. The two talk over the IPC channel `kg:timeline:get`.

## 2. Direction

The renderer calls the main process with a synchronous `invoke`, which returns a `ServiceResult`. The renderer client converts keys between camelCase and snake_case (AD-5).

## 3. The shape

### Request (main-process, snake_case)

```ts
type TimelineKind = 'interaction' | 'meeting' | 'note' | 'field_update' | 'merge';

type GetTimelineInput = {
  entity_id: string; // non-empty
  kinds?: TimelineKind[]; // omitted or empty means all kinds
  before_cursor?: string; // opaque; next_cursor from a previous page
  limit?: number; // integer 1..100, default 25
};
```

### Response, success

```ts
type TimelineEvent = {
  id: string; // source row id, unique within its kind
  kind: TimelineKind;
  occurred_at: string; // ISO 8601 UTC
  data: InteractionData | MeetingData | NoteData | FieldUpdateData | MergeData;
};
type InteractionData = { interaction_type: string; source: string };
type MeetingData = { meeting_id: string; title: string | null; is_cancelled: boolean };
type NoteData = { note_id: string; title: string | null };
type FieldUpdateData = {
  field: string | null; old_value: unknown; new_value: unknown;
  source: string | null; list_id: string | null;
}; // ADR-0048 shape, read defensively
type MergeData = {
  merge_id: string; merged_count: number; source_entity_names: string[];
  merged_by: string; strategy: string | null; is_undone: boolean;
};

type GetTimelineResult = { events: TimelineEvent[]; next_cursor: string | null };
```

### Response, error

- A Zod failure returns `{ success: false, error }` through the factory's validation path.
- When the service is not wired, the result is `{ success: false, code: 'SERVICE_UNAVAILABLE' }`.
- A cursor that does not decode returns `{ success: false, code: 'INVALID_CURSOR' }`.

## 4. Ordering and pagination

- **Sort key.** Events sort by `(occurred_ms DESC, kind ASC, id ASC)`.
- **Cursor.** The cursor is the base64url of JSON `{t: occurred_ms, k: kind, i: id}` for the last event returned. The next page holds events strictly after that key.
- **Per-source queries.** Each source query filters on the entity's indexed column and orders by its own key. It applies the keyset predicate for its constant kind and stops at `limit + 1` rows. The results are merged in memory and the first `limit` are kept. `next_cursor` is set only when more than `limit` events exist.
- **Timestamp normalisation.** `occurred_ms = CAST(ROUND((julianday(ts) - 2440587.5) * 86400000) AS INTEGER)`. Rows whose timestamp is null or unparseable are skipped.

## 5. Sources

| kind           | table / join                                                                                                                                                            | timestamp                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `interaction`  | `contact_interactions WHERE contact_id = ?`, minus `source='calendar'` rows whose `source_ref` equals the `externalId` of a current Meeting this contact `participated_in` | `occurred_at`                                        |
| `meeting`      | `relations participated_in` (Contact → Meeting, current, not deleted) joined to a current `Meeting` entity                                                              | `properties.startAt`, falling back to `created_at`   |
| `note`         | `relations has_note` (record → Note, current, not deleted) joined to a current `Note` entity                                                                            | Note `created_at`                                    |
| `field_update` | `observations WHERE entity_id = ? AND observation_type = 'field_update'`                                                                                                | `observed_at`                                        |
| `merge`        | `merge_history WHERE target_entity_id = ?` (undone merges included and flagged)                                                                                         | `merged_at`                                          |

Every `json_extract` is guarded by `json_valid`, so malformed JSON degrades to null and never raises.

## 6. Renderer

The Activity tab sits in `ContactDetailTabs` and shows:

- one toggle button per kind (`aria-pressed`);
- a newest-first list with month and year markers;
- a "Load more" button that is shown while `nextCursor` is set;
- notes that expand to their full text, taken from the already-loaded `notes` prop.

All strings go through i18n keys (`contacts.activity.*`).
