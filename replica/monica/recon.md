# Recon map: Monica, personal relationship manager (v5 beta web app + v3 rewrite direction)

Scope: the whole product as it stands on `main` (v5 beta, "chandler"): vaults, contacts, the module-based contact sheet, relationships, important dates and reminders, activities (notes, calls, tasks, life events, mood), the journal, and **contact sync over CardDAV/CalDAV in both directions** (Monica as a server, and Monica subscribing to remote address books). A separate section covers the announced from-scratch **v3** (public repos `rachel` and `geller`).
For: PersonalFLOW gap analysis. Monica is the closest open-source product to PersonalFLOW's personal-CRM side. The goal is to borrow product shape and sync lessons, not to build a Monica clone. It is the sibling of `replica/attio/` and `replica/spark/`.
Date: 2026-10-19
Method: clean-room, built from three inputs:

1. **Public sources.** The docs site (19 pages), the marketing site, the v3 page and the blog. The blog was read from the public `monicahq/marketing` repo because the web blog index returns 404.
2. **The public AGPL source** of `monicahq/monica` (`main` @ `6e6ec217`, 2026-09-24; the stable 4.x branch was only glanced at), `monicahq/rachel` and `monicahq/geller`.
   - The source was read to understand mechanisms. **No code was copied.** Everything below is paraphrased, and only identifiers, table names and column names are quoted.
   - The repo is AGPL-3.0, so copying code into PersonalFLOW would carry AGPL obligations. Concepts and schemas-as-ideas are fine.
3. **No account session.** The user has no Monica account, and the hosted instance is being deleted at the end of 2026. Screens are inferred from the Vue page tree (`resources/js/Pages`, 112 pages) and the translation strings. `screens/` is empty on purpose.

`[?]` marks an inference. `[src]` marks a claim checked against source.

> **Terms check.** The licence is AGPL-3.0 (all three repos except `geller`, which has none declared). AGPL allows reading the source and building a competing product. The obligations only apply if Monica code is copied or linked in. The recon copies none. The hosted service's ToS was not needed, because no account was used.

## Sources

| #   | source                    | URL                                                                          | notes                                                                                                                                                         |
| --- | ------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | docs                      | https://docs.monicahq.com (index: /llms.txt)                                 | 19 pages: vaults, dashboard, journals, notification channels, templates, users, preferences, Docker, Telegram. Thin; nothing on DAV                           |
| 2   | source, current product   | https://github.com/monicahq/monica (`main` = v5 beta; `4.x` = stable)        | Laravel 12, Inertia + Vue 3, Tailwind 4, sabre/dav via `monicahq/laravel-sabre`, Sanctum, Socialite, Scout. 74 migrations, 68 models                          |
| 3   | README                    | same repo                                                                    | Feature list, "PRM" positioning. Says `main` is beta and points to `4.x` as stable                                                                            |
| 4   | v3 page                   | https://monicahq.com/en/v3/                                                  | Rewrite from scratch "before the end of 2026": custom structure, records beyond people, journal, community templates, API parity, phone-first, migration path |
| 5   | blog (via marketing repo) | https://github.com/monicahq/marketing/tree/main/source/_posts_en             | 2026-08-06 launch post; 2026-08-30 "We are rebuilding Monica"; 2026-08-31 laradb; **2026-09-02 "Modeling relationships"**                                     |
| 6   | v3 server prototype       | https://github.com/monicahq/rachel                                           | Laravel 13, API-first. `contacts` cut to id/vault/name/slug; new **`contact_parameters`** key/value table with a contact reference. Last push 2026-06-02      |
| 7   | v3 mobile prototype       | https://github.com/monicahq/geller                                           | NativePHP Mobile + Livewire/Flux client of an instance URL. `SyncContacts` is a pull-mirror. Last push 2025-12-02                                             |
| 8   | hosted-instance notice    | commit `6e6ec217` (#7978)                                                    | Login banner: the hosted instance and all its data will be deleted at the end of December 2026                                                                |
| 9   | third-party               | https://nametrace.app/en/vs/monica, https://getdex.com/blog/dex-vs-monica.md | Competitor framing: "most data entered by hand", sync "Partial (CardDAV)". Vendor-biased                                                                      |

## Core loop

You **document the people in your life by hand**: who they are, how they relate to each other and to you, and important dates (Monica reminds you of those). Every interaction (note, call, task, life event, mood) lands on a per-contact feed. A personal journal sits beside the contacts and can tag them. Everything lives in **vaults**, which you can share with family members at a set permission level. Phones and desktop address books see each vault as a CardDAV address book plus two CalDAV calendars.

The PersonalFLOW angle: Monica is **manual-first** and has no ingestion intelligence (no mail or calendar scanning, no dedup, no merge, no enrichment). PersonalFLOW is **ingestion-first**. What Monica offers PersonalFLOW is (a) a mature vocabulary for the human side of relationships (partial dates, asymmetric relationship labels, households, life events, "me" contact, favorites) and (b) a worked, partly flawed CardDAV two-way sync whose mistakes line up with PersonalFLOW's own ADRs.

## Screens

| ID  | screen                        | route / how to reach                                         | purpose                             | key components                                                                                                                                                                                                                                  | states seen                                                 |
| --- | ----------------------------- | ------------------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| S01 | Auth                          | `/login`, `/register`, 2FA, WebAuthn, external providers     | Sign in                             | email+password, passkey, Socialite buttons (Google, Microsoft, GitHub, Facebook, LinkedIn, Keycloak, Kanidm), invitation accept, beta notice, **instance-deletion banner** [src]                                                                | signup disabled; 2FA challenge; verify email                |
| S02 | Vault list                    | `/vaults` (home after login)                                 | Pick a vault                        | vault cards (name, description), "Create a vault"; empty-state copy "Thanks for giving Monica a try"                                                                                                                                            | empty (first run), filled                                   |
| S03 | Create / edit vault           | `/vaults/create`                                             | New vault                           | name, description, type (personal / family / community [src])                                                                                                                                                                                   | validation                                                  |
| S04 | Vault dashboard               | `/vaults/{v}`                                                | Home of a vault                     | favorites, last-updated contacts, upcoming reminders, due tasks, mood-tracking quick entry, life metrics, "Activity in this vault" feed                                                                                                         | empty per widget                                            |
| S05 | Contact list                  | `/vaults/{v}/contacts`                                       | Browse contacts                     | list with avatar, label filter sidebar, sort (asc / desc / last updated [src]), pagination, "Add a contact"                                                                                                                                     | empty, filled, archived hidden                              |
| S06 | Create contact                | `/vaults/{v}/contacts/create`                                | Add a person                        | first/last name plus progressive "+ middle name / + nickname / + maiden name / + prefix / + suffix / + gender / + pronoun" links; template picker                                                                                               | validation                                                  |
| S07 | Contact sheet                 | `/vaults/{v}/contacts/{c}`                                   | Everything about one person         | **left sidebar** = identity modules (name, avatar, gender/pronoun, important dates, labels, job, family summary, religion); **tabs** = template pages, each a stack of modules; actions: archive, delete, move, download vCard, change template | archived banner; per-module empty states ("No labels yet.") |
| S08 | Edit names                    | `/contacts/{c}/names/edit`                                   | Full name form                      | 7 name fields                                                                                                                                                                                                                                   |                                                             |
| S09 | Important dates               | `/contacts/{c}/dates`                                        | Manage dates                        | list; create/edit modal: type, label, **day / month / year each optional**, "add a reminder" toggle                                                                                                                                             | unknown year shows no age                                   |
| S10 | Notes page                    | `/contacts/{c}/notes`                                        | All notes, paginated                | note card: title, body, emotion, author                                                                                                                                                                                                         |                                                             |
| S11 | Photos                        | `/contacts/{c}/photos`, `/photos/{p}`                        | Gallery                             | upload (Uploadcare), grid, viewer                                                                                                                                                                                                               | storage limit                                               |
| S12 | Goal                          | `/contacts/{c}/goals/{g}`                                    | Streak tracking                     | calendar of streak days                                                                                                                                                                                                                         |                                                             |
| S13 | Add relationship              | `/contacts/{c}/relationships/create`                         | Link two people                     | relationship-type picker grouped by group type (family, love, work…); pick an existing contact **or create a new one inline**                                                                                                                   |                                                             |
| S14 | Move contact                  | `/contacts/{c}/move`                                         | Move or copy to another vault       | vault picker                                                                                                                                                                                                                                    |                                                             |
| S15 | Groups                        | `/vaults/{v}/groups`, `/groups/{g}`, edit                    | Households and teams                | group type plus per-member role (parent/child…)                                                                                                                                                                                                 | empty                                                       |
| S16 | Companies                     | `/vaults/{v}/companies`                                      | List employers                      | company → contacts                                                                                                                                                                                                                              |                                                             |
| S17 | Journal                       | `/vaults/{v}/journals` → journal → post (show/edit/template) | Diary                               | post editor built from **post templates** (ordered sections), tags, linked contacts, slice-of-life, journal metrics, photos                                                                                                                     | unpublished draft                                           |
| S18 | Slices of life                | `/journals/{j}/slices`                                       | Chapters of a journal               | cover image, description, posts                                                                                                                                                                                                                 |                                                             |
| S19 | Calendar                      | `/vaults/{v}/calendar`                                       | Month view of the vault             | important dates, life events, mood per day; "Click on a day to see the details"                                                                                                                                                                 | empty day                                                   |
| S20 | Reports                       | `/vaults/{v}/reports`                                        | Aggregates                          | addresses by country → city, important-date summary, mood events                                                                                                                                                                                |                                                             |
| S21 | Files                         | `/vaults/{v}/files`                                          | Vault documents, photos and avatars | filterable list                                                                                                                                                                                                                                 |                                                             |
| S22 | Search                        | `/vaults/{v}/search`                                         | Search the vault                    | results for contacts, groups and notes; needs at least 3 characters                                                                                                                                                                             | too short                                                   |
| S23 | Reminders / tasks lists       | `/vaults/{v}/dashboard/reminders`, `/tasks`                  | Full lists behind dashboard widgets | grouped by date                                                                                                                                                                                                                                 |                                                             |
| S24 | Vault settings                | `/vaults/{v}/settings`                                       | Configure one vault                 | users and permissions (manage / edit / view), labels, tags, important-date types, life-event categories and types, mood parameters, quick-fact headings, **tab visibility**, default template, delete                                           |                                                             |
| S25 | Account settings: personalize | `/settings/personalize/*`                                    | Account-wide vocabularies           | genders, pronouns, address types, contact-info types (with protocol), relationship types (forward/reverse names), group types and roles, call reasons, gift occasions/states, pet categories, religions, currencies, post templates             | system rows not deletable                                   |
| S26 | Template editor               | `/settings/personalize/templates/{t}`                        | Shape the contact sheet             | pages (tabs) list with order; modules per page with order                                                                                                                                                                                       |                                                             |
| S27 | Preferences                   | `/settings/preferences`                                      | Personal formats                    | name order pattern, date format, timezone, locale, map site, number format, distance unit, help toggle                                                                                                                                          |                                                             |
| S28 | Notification channels         | `/settings/notifications` (+ logs)                           | Reminder delivery                   | email addresses (each with label and daily time), Telegram, verify, test, enable/disable, send log                                                                                                                                              | unverified; deactivated after repeated failures             |
| S29 | Users                         | `/settings/users`                                            | Invite people into the account      | invite by email, administrator flag                                                                                                                                                                                                             |                                                             |
| S30 | Storage / cancel account      | `/settings/storage`, `/settings/cancel`                      | Quota and deletion                  | usage per type                                                                                                                                                                                                                                  |                                                             |
| S31 | Profile, API tokens, passkeys | `/user/profile`, `/user/api-tokens`, WebAuthn                | Security                            | password, 2FA, sessions, **API tokens (these are also the DAV passwords)**, linked providers                                                                                                                                                    |                                                             |
| —   | DAV (no UI)                   | `/dav`, `/.well-known/carddav`, `/.well-known/caldav`        | Phones and desktop clients sync     | one address book per vault; calendars `dates-{vault}` and `tasks-{vault}`                                                                                                                                                                       | invalid sync-token → client resyncs                         |
| —   | Subscription CLI (no UI)      | `php artisan monica:newaddressbooksubscription`              | Pull/push an external CardDAV book  | url, username, password, `--pushonly` / `--getonly`                                                                                                                                                                                             |                                                             |

**Contact-sheet modules** (`resources/js/Shared/Modules`, 26 components; module `type` values in `app/Models/Module.php` [src]): names, avatar, gender/pronoun, important dates, labels, job information, family summary, religion, contact information, addresses, relationships, groups, notes, **feed**, reminders, tasks, calls, loans, pets, goals, life events, documents, photos, posts (journal posts mentioning the contact), quick facts.

## Flows

```
F01 Add a contact
    S05 -> "Add a contact" -> S06 (first + last; optional "+ field" links) -> S07
    happy path clicks: 3 (+ typing)
    edge: same name already exists (no warning: there is no dedup), template choice
```

```
F02 Record a relationship
    S07 relationships module -> S13 pick type (grouped) -> pick an existing contact or create one inline -> S07
    happy path clicks: 4
    edge: the reverse label (child ↔ parent) is computed on read from one stored row; gender-specific words are not supported;
          no start/end dates, no history (the v3 post calls this out as a flaw)
```

```
F03 Birthday with yearly reminder
    S07 important dates -> S09 modal: type "Birthdate", day + month, year optional -> toggle "add a reminder" -> save
    later: a scheduler runs every minute and sends via each verified channel at that channel's preferred local time
    happy path clicks: 4
    edge: unknown year (a placeholder year is used and no age is shown); channel unverified -> nothing sent;
          10 failures -> channel deactivated and its reminders deleted [src]
```

```
F04 Log an interaction
    S07 tab -> notes / calls / tasks / life events module -> inline form -> saved; most writes also add a feed item
    happy path clicks: 2-3
    edge: calls, tasks, reminders and life events do NOT write feed items [src] -> the feed is incomplete
```

```
F05 Life event spanning several people
    S07 life events -> "create life event" -> pick or start a timeline event -> type (category → type), date, emotion,
    optional cost / payer / distance / places, participants -> save
    happy path clicks: 5+
```

```
F06 Journal post about people
    S17 journal -> new post (from a post template = ordered sections) -> write -> add contacts, tags, slice of life, metrics -> publish
    happy path clicks: 5
```

```
F07 Customise the contact sheet
    S25 -> S26 template -> add page (tab) -> add/reorder modules -> S07 "Change template" for one contact, or S24 to set the vault default
    happy path clicks: 6+
```

```
F08 Share a vault with family
    S29 invite user (same account) -> S24 add the user to the vault with manage / edit / view
    the user gets their own "me" contact in that vault [src]
```

```
F09 Sync Monica to a phone (Monica as CardDAV/CalDAV server)
    S31 create API token (read + write) -> on the phone add a CardDAV account: server = instance (/.well-known/carddav), user = email, password = token
    -> one address book per vault + calendars "dates" and "tasks" appear
    edge: renaming a vault renames the collection URI (fragile); PUT is processed asynchronously and returns no ETag
```

```
F10 Subscribe a vault to an external CardDAV address book (iCloud / Google / Nextcloud)
    CLI only: monica:newaddressbooksubscription --url --login --password [--pushonly|--getonly]
    -> hourly scheduler, per-subscription frequency (default 180 min) -> two-way sync
    edge: Google/iCloud need app passwords (no OAuth); a second subscription on the same vault overwrites the first one's remote ids
```

```
F11 Export one contact
    S07 -> "Download as vCard" -> .vcf (built from the stored raw vCard plus owned properties)
```

```
F12 Archive or move a contact
    S07 -> Archive (listed=false; hidden from list, still in search?) | Move -> S14 -> other vault (move or copy)
```

## Components

| component                | variants                               | states                  | used on                   |
| ------------------------ | -------------------------------------- | ----------------------- | ------------------------- |
| Vault card               | —                                      | —                       | S02                       |
| Contact card / avatar    | photo, generated SVG ("MultiAvatar")   | favorite star           | S04, S05, S13, S15, S22   |
| Progressive field links  | "+ middle name", "+ pronoun"…          | revealed / hidden       | S06, S08                  |
| Module block             | 26 types, each with an inline add form | empty, list, paginated  | S07                       |
| Tab bar (template pages) | user-defined                           | hidden per vault (S24)  | S07                       |
| Partial-date picker      | day / month / year each optional       | year unknown            | S09, S17                  |
| Relationship-type picker | grouped by group type                  | —                       | S13, S25                  |
| Emotion picker           | positive / neutral / negative          | —                       | notes, calls, life events |
| Label chip               | bg/text colour per label               | —                       | S05, S07, S24             |
| Feed item                | per action (≈30 actions)               | —                       | S04, S07                  |
| Month calendar           | —                                      | day selected, empty day | S19                       |
| Settings list editor     | add / rename / reorder / delete        | system row locked       | S24, S25                  |
| Hover menu / dropdown    | —                                      | —                       | all                       |
| Toaster                  | success / error                        | —                       | all                       |
| Breadcrumb               | "You are here:"                        | —                       | most                      |
| Uploader (Uploadcare)    | avatar, photo, document                | quota exceeded          | S07, S11, S21             |

## Inferred data model

Verified in `database/migrations/` and `app/Models/` [src]. This section summarises; it is not a schema.

```
Account     uuid; owns users, vaults and every account-wide vocabulary (genders, pronouns, address/contact-info types,
            relationship group types + types, group types + roles, call reasons, gift occasions/states, pet categories,
            religions, emotions, templates, modules, post templates). Lookup rows store name + name_translation_key.
User        uuid; account_id, is_account_administrator, name_order, date_format, timezone, locale, number/distance format,
            default_map_site, contact_sort_order
Vault       uuid; account_id, type (personal|family|community), name, description, default_template_id,
            default_activity_tab, show_*_tab ×7
user_vault  user_id, vault_id, permission (100 manage | 200 edit | 300 view), contact_id  ← the user's "me" contact in that vault
contact_vault_user   per user × contact: number_of_views, is_favorite   ← "most consulted" and favorites, separate from the shared record
```

```
Contact     uuid, soft-delete; vault_id, gender_id, pronoun_id, template_id, company_id, religion_id, file_id (avatar)
            first/middle/last/nickname/maiden/prefix/suffix, job_position, listed (false = archived), can_be_deleted,
            show_quick_facts, last_updated_at (bumped by services)
            DAV: vcard (raw card for round-trip), distant_uuid, distant_etag, distant_uri   ← one remote identity per contact
ContactInformation   contact_id, type_id, data, kind, pref   (types carry a URI protocol, e.g. mailto:)
Address     vault-scoped and reusable; lines, city, province, postal_code, country, lat/lng
contact_address      contact_id, address_id, is_past_address   ← households share one address; address history
Company     vault-scoped; contact has ≤1 company + job_position string
Label       vault-scoped, colours; contact_label pivot
```

```
RelationshipGroupType → RelationshipType (name, name_reverse_relationship, type, can_be_deleted)
relationships         relationship_type_id, contact_id, related_contact_id  — ONE row; the reverse label is resolved on read
Group (soft-delete, DAV fields) → contact_group (group_type_role_id)   GroupType → GroupTypeRole
```

```
ContactImportantDateType   vault-scoped; Birthdate and Deceased seeded and locked
ContactImportantDate       contact_id, type_id, label, day?, month?, year?  (+ soft-delete, vcalendar, distant_* since 2025)
ContactReminder            contact_id, label, day?/month?/year?, type (one_time|recurring_day|recurring_month|recurring_year),
                           frequency_number (ignored by the rescheduler [src]), last_triggered_at, number_times_triggered
UserNotificationChannel    user_id, type (email|telegram), content, preferred_time, active, verified_at, fails
contact_reminder_scheduled reminder × channel → scheduled_at (UTC), triggered_at      ← materialised next occurrence
UserNotificationSent       channel, sent_at, subject_line, payload, error
```

```
Note (title, body, emotion, author) · Call (called_at, duration, audio|video, answered, who_initiated, reason, emotion)
ContactTask (label, description, due_at, completed_at; vcalendar since 2025) · Loan (loan|debt, amount, currency, settled; contact_loan loaner/loanee)
Gift (unfinished: the occasion/state lookups are not linked) · Goal → Streak · Pet → PetCategory · QuickFact (heading template × contact)
TimelineEvent (vault, started_at, label; participants) → LifeEvent (type, emotion, happened_at, summary, costs, paid_by, duration,
   distance, from/to/place; participants)        ← one "trip" groups several legs and spans several contacts
MoodTrackingParameter (5 seeded levels) → MoodTrackingEvent (rated_at, note, hours slept)
Journal → Post (template sections, tags, contacts, slice of life, metrics) · LifeMetric (vault; contact_life_metric)
File (vault; polymorphic owner; document|avatar|photo) · ContactFeedItem (author, contact, action, description, polymorphic feedable)
Template → TemplatePage (position, type) ↔ Module (type) via module_template_page (position)
ModuleRow / ModuleRowField   ← custom modules: tables exist, no code uses them (abandoned)
SyncToken (account, user, name "contacts-|dates-|tasks-{vault}", timestamp)  ← a timestamp snapshot, not a change log
AddressBookSubscription (user, vault, uri, username, password [reversibly encrypted], capabilities json, sync_way bitmask,
   distant_sync_token, sync_token_id → local SyncToken, frequency, last_synchronized_at, active)
```

There is no merge, no duplicate detection and no similarity matching anywhere [src].

## Contact sync deep dive (the part that matters for PersonalFLOW)

### Monica as a server (`app/Domains/Contact/Dav`, sabre/dav)

- **Collections.** Each principal (user) sees one address book per vault it can view. Writing needs edit permission. Contacts and groups (`KIND:group`) share the book. Since Aug 2025 there are also two calendars per vault: `dates` (a VEVENT for every important date, marked transparent) and `tasks` (VTODO).
- **Auth.** A Sanctum API token used as a Bearer token or as the Basic-auth password. There are no app-specific passwords and no per-device scopes beyond read/write.
- **Change tracking.**
  - The sync token is a timestamp snapshot per collection, created lazily.
  - "Changes since token T" is computed by comparing every row's created/updated/deleted timestamps with T. Deletes are soft-delete tombstones.
  - Tokens older than 30 days are pruned daily, after which clients must fully resync.
  - Every request loads the whole vault: O(n).
- **ETag** is the remote ETag when one is known, otherwise a hash of the stored raw card.
- **Writes are asynchronous.** A PUT enqueues a job and returns no ETag, so a client that reads straight back can see stale data.

### Monica as a client (`app/Domains/Contact/DavClient`)

1. **Setup** is CLI-only. Discovery walks the URL, then the principal and the address-book home, then RFC 6764 (`.well-known`, then DNS SRV). Capabilities (multiget, query, sync-collection, vCard version) are probed **once** and cached. Google is special-cased with hard-coded capabilities.
2. **Pull.**
   - If the remote sync-token is unchanged, nothing happens. Otherwise Monica sends a sync-collection REPORT, falling back to PROPFIND + ETag comparison.
   - Changed cards are fetched with multiget, or one GET each.
   - Remote 404s become local soft-deletes. On a REPORT error, Monica clears the stored token and treats the run as "no changes"; the next run is a full sync.
3. **Push.**
   - Monica reuses **its own server-side change feed** since the subscription's local token: adds become PUTs, edits become `If-Match` PUTs, deletes become DELETEs.
   - The local token advances only after the whole job batch completes.
4. **Conflict: local wins.** On 412 the push retries **without** `If-Match` and overwrites the remote card. There is no merge and no prompt.
5. **Mapping** remote card → local contact: filename vs `distant_uuid` / local id, then `distant_uri`, then UID-as-local-uuid. The remote identity lives **on the contact row**, so two subscriptions on one vault overwrite each other: **multi-account is effectively unsupported**.
6. **vCard mapping.**
   - The raw card is stored and re-emitted, and each exporter rewrites only the properties it owns, so unknown properties (PHOTO, X-*) round-trip.
   - Multi-valued fields (EMAIL, TEL, ADR) are matched **by position**.
   - ORG/TITLE are export-only, so a push can wipe the remote job. Prefix and suffix are dropped. Only BDAY goes into vCard; other dates go to CalDAV.
7. **Operations.**
   - An hourly scheduler runs each subscription by its frequency.
   - One try, no lock, no back-off, no auto-disable. 4xx errors are logged and swallowed.
   - Full request and response bodies, **including personal data**, are logged at debug level.
8. **Providers.** OAuth (Socialite) is login-only. There is **no Google People API, no Microsoft Graph and no Apple Contacts.framework**: everything goes through CardDAV.

### Fix history (shallow clone, 2025 only)

Sync-token primary-key and FK fixes landed twice in one day (#7756, #7757). Collections were renamed to the vault name (#7761). The ContactInformation importer was rewritten (#7770, #7777, #7778). Important-date import and CalDAV were added (#7791, #7801, #7802). The pattern: identity and FK plumbing kept breaking while the diff algorithm stayed put.

### Monica's sync choices against PersonalFLOW's ADRs

| PersonalFLOW decision                                                                      | Monica                                                                                                                                                                                                          | take-away                                                                                                                           |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| ADR-0045 empty full resync is held unless the connector confirms it's empty                | Deletes come only from explicit 404s, and force sync never deletes. But a REPORT error silently becomes "no changes" + token reset. **v3's `geller` deletes every local contact missing from the remote list.** | Monica v5 is safe by accident; v3's prototype has exactly the bug ADR-0045 prevents. Keep the guard and the tests                   |
| ADR-0043 per-write capability seam; `canWriteRemote` defers rather than fails              | Capabilities probed once, cached forever; a missing `addressbook-query` turns force sync into a silent no-op                                                                                                    | Re-probe on error; gate each write on the live response                                                                             |
| Sync-connector durable identity / rekey (memory: sync-connector-needs-durable-ident-rekey) | Remote ids on the contact row; filename → URI → UID fallback; `distant_uuid` written only once                                                                                                                  | Link table keyed by (account, remote id), holding UID + href + ETag, upserted atomically. This is what makes multi-account possible |
| Conflict policy                                                                            | Local wins, silently (412 → retry without If-Match)                                                                                                                                                             | Never clobber silently: field-level merge or a conflict queue (sync-engine-must-reconsult-open-conflicts)                           |
| Echo suppression                                                                           | Pulled writes bump `updated_at`, so the next run probably pushes them back (benign but churny)                                                                                                                  | Tag writes by origin, or advance the local cursor past applied pulls                                                                |
| Change cursor                                                                              | Timestamp snapshots (clock skew and same-second writes can be missed)                                                                                                                                           | Use a monotonic sequence / change-history token (Apple already gives one)                                                           |
| Multi-valued field identity                                                                | Matched by position                                                                                                                                                                                             | Match by normalised value (email lower-case, E.164 phone), keep the type/pref                                                       |
| Round-trip fidelity                                                                        | Raw vCard stored; exporters own a property set                                                                                                                                                                  | **Borrow**: keep the provider's raw payload per link row, rewrite only owned fields                                                 |
| PII in logs                                                                                | Full bodies logged at debug                                                                                                                                                                                     | Matches the existing pii-log memory: never log payloads                                                                             |

## v3 direction (announced rewrite)

- **Positions (blog, 2026-08/09):**
  - Relationships become their own domain.
  - Users define their own sections and fields.
  - Records go beyond people (pets, companies, homes, vehicles, projects).
  - Reminders are rethought.
  - API parity with the UI; phone-first, then native apps.
  - Migration path from current accounts; no AI training on contacts; still AGPL and self-hostable.
- **"Modeling relationships" (2026-09-02)** is a requirements list for a relationship model:
  - asymmetric and gender-dependent labels;
  - several relationships between the same two people at once;
  - history (ex-spouse) with **unknown start/end dates**;
  - the data is _your_ view, and the other person may disagree;
  - context ("school", "team") as a reason someone is in your life;
  - non-English kinship terms (Swedish _mormor_, Korean _hyeong/oppa_), so English can't be the canonical list;
  - inference (brother + his son ⇒ aunt) is possible but risky, so keep it apart from stated facts.
- **`rachel` (server prototype).**
  - `contacts` is reduced to id, vault, name and slug. A **`contact_parameters`** table holds `key`, `label`, `type`, `data`, and an optional **`contact_ref_id`**: an entity-attribute-value design where a value can be a link to another contact.
  - That design is close to PersonalFLOW's entities / observations / relations, **minus temporality** (no valid_from / is_current), which the relationships post says it needs.
- **`geller` (NativePHP mobile client).** Pulls contacts per vault from an instance URL with a token. Refetches details older than 5 minutes. Deletes local rows that are missing remotely.
- **Status.** Neither repo has moved since mid-2026 while the blog is active, so the real v3 work is probably private [?]. The hosted v5 instance is deleted at the end of December 2026.

## PersonalFLOW mapping (what to borrow)

1. **Partial dates as a first-class value.** Day, month and year each optional; age only when the year is known; reminders on month+day. PersonalFLOW pads partial dates for validation (memory: partial-date-boundary-pad), so check that the UI never shows the pad as a real date.
2. **"Me" contact plus per-user state** (favorite, view count → "most consulted") kept off the shared record. This fits the single-user design (ADR-0046) as plain per-entity UI state.
3. **Relationship types with forward and reverse labels** in one stored edge, resolved by viewing side. Then go further than Monica, using its own v3 critique: temporal validity, several concurrent types, provenance (stated vs inferred), locale-specific labels.
4. **Households.** Shared address + `is_past_address`, and groups with roles (parent/child). This maps onto relations to an Address or Household entity.
5. **Life events as multi-participant event nodes** (trip, move, wedding) with optional cost, payer and places. A natural new kind in the knowledge graph next to meetings.
6. **Contact sheet as data** (template → tabs → modules, per-vault tab visibility). Relevant to the typed-records architecture in `replica/attio`.
7. **Reminder delivery model.** A materialised next-occurrence row per channel plus a send log; a channel auto-disables after N failures. Compare with ADR-0058's single-timer scheduler and its watermark.
8. **CardDAV server for PersonalFLOW?** Out of scope for a desktop app, but a **read-only local CardDAV export** of a filtered set would let iOS/macOS see PersonalFLOW contacts. Low priority; noted.
9. **Do not borrow:** local-wins conflict handling, remote ids on the entity row, position-matched multi-value fields, capabilities cached forever, payload logging, CLI-only account setup.

## Feature matrix

See `features.csv`. Must: 9, should: 16, could: 15, skip: 7. The `clone` column is **PersonalFLOW's current state**, from a quick grep of `src/` on 2026-10-19: yes / partial / no. Rows marked "unverified" need a closer look.

## Out of scope (cannot or should not be cloned)

- **The hosted service and its users.** Being shut down anyway.
- **Monica's code.** AGPL. Concepts only.
- **The CardDAV/CalDAV server as a product surface.** PersonalFLOW is a desktop app with no server. At most a local, read-only export.
- **Multi-user vaults and account administration** (invites, permissions, per-user notification channels). PersonalFLOW is single-user by construction (ADR-0046).
- **Telegram / email reminder delivery.** PersonalFLOW uses OS notifications.
- **Translated seed vocabularies for 27 languages.** PersonalFLOW has its own i18n; borrow the "seed row = translation key until edited" idea only.
- **Gifts and custom module rows.** Unfinished in Monica itself.

## Size

Screens 31 (+2 headless surfaces), flows 12, entities about 55 tables (25 that matter). Hard parts:

1. Two-way CardDAV sync with correct identity, conflict and delete semantics: Monica's weakest area.
2. Configurable contact-sheet layout (templates/modules).
3. Recurring reminders across timezones and channels.
4. The relationship model the v3 post describes: history, multiplicity, locale-specific labels, inference vs fact.

For PersonalFLOW these are **borrow-the-idea items**, not a build. As a gap-closing slice (partial dates + reminders on month/day, relationship reverse labels + history, life-event nodes, households, favorites/most-consulted) the size is **M**. A full Monica-parity clone would be **L**.
