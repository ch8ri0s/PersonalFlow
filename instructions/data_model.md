# PersonalFlow Data Model

Below is a proposed relational data model for PersonalFlow. All timestamps are stored in UTC. Sensitive fields (passwords, API keys, IMAP credentials, encryption metadata) are always stored encrypted.

---

## 1. Users & Settings

### `users`
| Column               | Type        | Constraints              | Description                           |
|----------------------|-------------|--------------------------|---------------------------------------|
| `id`                 | UUID        | PK                       | Always a single row for local‑only    |
| `master_password_salt` | BLOB       | NOT NULL                 | Salt for deriving encryption key      |
| `language`           | VARCHAR(8)  | NOT NULL, DEFAULT 'en'   | e.g. `en`, `fr`                       |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()   | User first-run timestamp              |
| `updated_at`         | TIMESTAMP   | NOT NULL DEFAULT now()   | Last settings change                  |

### `user_integrations`
| Column               | Type        | Constraints               | Description                          |
|----------------------|-------------|---------------------------|--------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `user_id`            | UUID        | FK → `users(id)`          |                                      |
| `type`               | TEXT        | NOT NULL                  | `'openai'`, `'claude'`, `'kaspr'`, etc. |
| `encrypted_config`   | BLOB        | NOT NULL                  | JSON blob with encrypted API key/credentials |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |
| `updated_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

---

## 2. Contacts & Organization

### `contacts`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `first_name`         | TEXT        | NOT NULL                  |                                      |
| `last_name`          | TEXT        | NOT NULL                  |                                      |
| `email`              | TEXT        | UNIQUE, NOT NULL          | Primary email                        |
| `phone`              | TEXT        |                           | Optional                             |
| `organization`       | TEXT        |                           | Auto‑populated from email domain     |
| `title`              | TEXT        |                           | From enrichment                      |
| `linkedin_url`       | TEXT        |                           | From user input or enrichment        |
| `avatar_url`         | TEXT        |                           | Optional photo link                  |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |
| `updated_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

### `contact_tags`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `contact_id`         | UUID        | FK → `contacts(id)` PK    |                                      |
| `tag_id`             | UUID        | FK → `tags(id)` PK        |                                      |

### `tags`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `name`               | TEXT        | UNIQUE, NOT NULL          | e.g. `Client`, `Friend`, `Finance`   |

---

## 3. Notes & Interactions

### `notes`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `contact_id`         | UUID        | FK → `contacts(id)`       |                                      |
| `content_markdown`   | TEXT        | NOT NULL                  | Raw markdown                         |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |
| `updated_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

### `interactions`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `contact_id`         | UUID        | FK → `contacts(id)`       |                                      |
| `type`               | TEXT        | NOT NULL                  | `'email'`, `'call'`, `'meeting'`, `'manual'` |
| `direction`          | TEXT        |                           | `'inbound'` or `'outbound'` (for emails) |
| `subject_or_title`   | TEXT        |                           | Email subject or meeting title       |
| `metadata`           | JSONB       |                           | e.g. `{ "folder": "INBOX" }`         |
| `occurred_at`        | TIMESTAMP   | NOT NULL                  | When interaction happened            |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

---

## 4. Reminders

### `reminders`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `contact_id`         | UUID        | FK → `contacts(id)`       |                                      |
| `due_at`             | DATE        | NOT NULL                  | Reminder date                        |
| `note`               | TEXT        |                           | Context for follow-up                |
| `status`             | TEXT        | NOT NULL, DEFAULT 'open'  | `'open'`, `'completed'`, `'snoozed'` |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |
| `updated_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

---

## 5. Import/Export & Sync

### `imports`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `user_id`            | UUID        | FK → `users(id)`          |                                      |
| `source`             | TEXT        | NOT NULL                  | `'csv'`, `'vcard'`, `'json'`         |
| `status`             | TEXT        |                           | `'pending'`, `'completed'`, `'failed'` |
| `summary`            | JSONB       |                           | `{ added: X, updated: Y, skipped: Z }` |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

### `email_accounts`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `user_id`            | UUID        | FK → `users(id)`          |                                      |
| `imap_server`        | TEXT        | NOT NULL                  | e.g. `imap.gmail.com`                |
| `encrypted_credentials` | BLOB     | NOT NULL                  | Encrypted username/password or token |
| `last_synced_at`     | TIMESTAMP   |                           | Last IMAP sync timestamp             |
| `created_at`         | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

### `sync_changes` *(future)*
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `entity`             | TEXT        | NOT NULL                  | e.g. `contact`, `note`, etc.         |
| `entity_id`          | UUID        | NOT NULL                  | ID of the changed record             |
| `change_blob`        | JSONB       | NOT NULL                  | Encrypted diff or full record        |
| `synced_at`          | TIMESTAMP   |                           | When this change was synced          |

---

## 6. Enrichment Records

### `enrichments`
| Column               | Type        | Constraints               | Description                           |
|----------------------|-------------|---------------------------|---------------------------------------|
| `id`                 | UUID        | PK                        |                                      |
| `contact_id`         | UUID        | FK → `contacts(id)`       |                                      |
| `source`             | TEXT        | NOT NULL                  | `'kaspr'`, `'brightdata'`            |
| `data`               | JSONB       | NOT NULL                  | Returned enrichment fields           |
| `enriched_at`        | TIMESTAMP   | NOT NULL DEFAULT now()    |                                      |

---

### Relationships

- **One** `users` → **Many** `user_integrations`, `imports`, `email_accounts`
- **One** `contacts` → **Many** `notes`, `interactions`, `reminders`, `contact_tags`, `enrichments`
- **Many** `contacts` ↔ **Many** `tags` via `contact_tags`
- **One** `users` _(single)_; sync and multi‑device features build on `sync_changes`

---

> **Notes:**  
> - All date/time columns use UTC.  
> - UUIDs ensure global uniqueness for future sync across devices.  
> - JSONB columns allow flexibility for evolving metadata (e.g. new enrichment fields, IMAP metadata).  
> - Encrypted BLOB fields store sensitive credentials and keys.  
> - Future vector‑index tables (for AI search) can reference `contacts(id)` or `notes(id)`.