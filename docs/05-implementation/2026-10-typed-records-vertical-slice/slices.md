# Slices — typed records vertical slice

Input: `contract.md` (locked by `contract-check-report.md`). Method: SPIDR + 5-point test.

| #   | slice outcome                                                                                                                                                                                           | SPIDR                     | owned facts                       | depends on | appetite |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | --------------------------------- | ---------- | -------- |
| 1a  | Through IPC, a PersonalFLOW user's renderer creates a Contact select field, sets it on a contact, reads its history, queries contacts filtered on it and saves/reloads a named view (contract-defining) | Interface (IPC first), Data (4 types) | AC-001..AC-060 (all)              | —          | 2 days   |
| 1b  | A PersonalFLOW user does the same in the contacts screen: create-attribute modal, a column, a minimal filter builder and a save-view bar                                                                 | Interface (UI entry)      | UI scenarios (a11y no-go, Tier = A flow) | 1a (stacked) | 1 day    |

Splits made:

- The item as one PR failed test 5 (fits the appetite / reviewable fast) → split by interface: IPC contract first (1a), UI second (1b).
- A "migrations only" candidate was rejected as horizontal; schema stays inside 1a with the code that reads it.
- Performance (p95 budget) deferred out of both slices ("make it work" → "make it fast").

1b is stacked on 1a: it consumes 1a's typed IPC clients. Its PR targets `dev` and says it contains 1a's commits until 1a merges.

Run `/softcom-ship 1a` to ship the first one.
