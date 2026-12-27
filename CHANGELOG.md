# Changelog

All notable changes to PersonalFLOW are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.1.1] - 2026-12-21

Security hotfix.

### 🔒 Security

- **A plaintext copy of the database stayed on disk after encryption.** When an
  existing unencrypted database is encrypted at startup, a full plaintext copy
  is taken first so a failed encryption can be rolled back. That copy,
  `<database>.unencrypted.backup` in the app data folder, was never deleted:
  the startup cleanup only removes `<database>.backup-<timestamp>` files. Every
  install that was migrated from an unencrypted database therefore kept all its
  contacts readable without the key. The copy is now deleted as soon as
  encryption succeeds, and after a successful rollback. It is kept only if the
  rollback itself fails, because then it is the only intact copy. A startup
  sweep also removes a copy left by an earlier build, once the live database
  is confirmed encrypted. Copies already captured by Time Machine or APFS
  snapshots are outside the app's reach.

## [2.1.0] - 2026-12-15

Minor release: 144 features, 306 fixes, 11 performance changes since 2.0.4. No breaking changes.

### ✨ Features

- merge two selected contacts + client/preload seam test (#1246)
- open PersonalFLOW at login, in the background (#1245)
- keep the assistant's skill current after an update (#1240)
- preview CSV rows against existing contacts, cancel and stop (DW-1132) (#1239)
- restore the encrypted database export (Story 6-3 AC4) (#1236)
- served prompts and tools, gap_type filter, contact fields, higher read ceilings (#1234)
- step 3 setup complete (93.9) (#1209)
- create a contact in step 1 (93.6) (#1213)
- assistant and Ollama nodes in the graph pane (93.8) (#1208)
- assistants find the same contacts as search (Story 90.6) (#1196)
- import a file from step 1 (Story 93.5) (#1203)
- step 2, ask your contacts (Story 93.7) (#1205)
- the assistant can tell me why it cannot reach PersonalFLOW (Story 92.10) (#1199)
- sync Apple Contacts from step 1 (Story 93.4) (#1198)
- Windows export steps on the import page (Story 90.2) (#1195)
- the graph and contacts list with nothing set up (Story 90.8) (#1193)
- local AI in Settings (Story 91.10) (#1192)
- assistants are never pointed to a hidden source (Story 89.4) (#1190)
- stale entries are repaired at launch (Story 92.9) (#1191)
- a guided local AI setup (Story 91.9) (#1186)
- revoking one assistant removes its entry (Story 92.8) (#1187)
- last contacted counts only recorded interactions (Story 89.5) (#1184)
- the duplicate check never auto-merges without AI (Story 91.8) (#1185)
- approve an assistant at its first connection (Story 92.7) (#1183)
- extraction never loses what I typed (Story 91.7) (#1181)
- search results first, AI beside them (Story 90.5) (#1182)
- find a contact by name or email with no model (Story 90.3) (#1179)
- the Suggestions view no longer scans a mailbox (Story 89.3) (#1178)
- ask about my contacts in plain language (Story 91.5) (#1177)
- no screen offers a hidden source (Story 89.2) (#1175)
- a copyable setup for any other assistant (Story 92.6) (#1174)
- in-app chat runs on local AI (Story 91.4) (#1173)
- connect a named assistant in one confirmation (Story 92.5) (#1167)
- one writer places PersonalFLOW in an assistant's config (Story 92.3) (#1166)
- Skill Pack ZIP and read-only skill view from the catalog (Story 92.2) (#1158)
- live graph pane beside the steps (Story 93.2) (#1164)
- no bundled model and no cloud AI (91.3) (#1159)
- pick an assistant in Settings (Story 92.4) (#1163)
- step 1 offers only the supported ways in (Story 93.3) (#1165)
- find a contact by phone, whatever the formatting (story 90.4) (#1152)
- the onboarding frame and a single status reader (Story 93.1) (#1160)
- one local AI status read with eight states (91.2) (#1156)
- one host table with a launch path that survives updates (Story 92.1) (#1155)
- one generation port with a pinned Ollama model (91.1) (#1148)
- row and bulk delete in the companies table with impact confirmation (#1149)
- shared setup building blocks (Story 90.7) (#1153)
- import vCard files from the contacts page (story 90.1) (#1146)
- hidden sources never start (Story 89.1, AD-31) (#1144)
- automatic sync triggers — interval, app focus, auto-sync toggle (Story 54.5) (#1125)
- an assistant adding a contact waits for my approval (#1120)
- a host's first call raises a native notice (#1111)
- propose up to 500 people in one call (#1118)
- runaway agents are stopped (per-host rate limits and ceilings) (#1107)
- review agent activity in plain language (Agent Activity panel) (#1106)
- a proposed person who may already be a contact is flagged, not duplicated (#1116)
- every agent proposal says which agent sent it; asking first is the default (#1114)
- revoke a single agent without breaking the others (per-host matrix) (#1103)
- one applier per suggestion kind, before-values in the audit
- clean access-off drain, synchronous quit shutdown, close-to-tray, background start and single-instance handover
- agent call queue with a 32-call bound, per-session lanes and heavy-tool yields
- stdio proxy lets MCP agents use the running app
- per-host response filter with redaction and Summaries Only (72.4)
- enter the Microsoft application ID when approving the sync
- sensitive and system entities are invisible to agents (72.5)
- approve each assistant host separately (71.3)
- record every agent call with who, what and the outcome (Story 71.2)
- agent commands run on the app's own services
- mark a contact or company as private from AI assistants
- update the Suggestions Inbox live from kg:change
- workflow and integration writes announce themselves (Story 80.3)
- entity and relationship writes announce themselves (Story 80.2)
- log entity write latency against the NFR1 budget (40.3)
- continuous evals for the coding agent's configuration
- delivery control bands — detection and tier 1 (log)
- resync-first hardening, nested folders, contact photos and sync health (54.3)
- private local listener for agent proxies (Story 70.1, macOS/Linux)
- keyboard into and out of the LinkedIn profile view (87.12)
- the Expand sidebar on hover setting and the first-run hint (87.11)
- the same rail in Graph mode (87.10)
- the command pill and an ordered top bar (87.9)
- pin the sidebar with the pin, the Menu button or Cmd+B (87.8)
- wide windows open pinned, smaller ones on the rail (87.7)
- hover and keyboard expand the rail by pushing content (87.6)
- LinkedIn enrichment opens beside the contact (87.5)
- badge names and keyboard navigation in the rail (87.4)
- the new rail and its groups (87.3)
- define every agent tool once, in a catalog (Story 69.3)
- the sidebar follows my palette and dark mode (87.1)
- Tasks page, t quick-create, record Tasks tab and Dashboard due card (M9 slice 4)
- TaskReminderScheduler with notification, Activity Center item and boot collapse (M9 slice 3)
- Task entity, task_for relation, kg:task CRUD and graph exclusions (M9 slice 2)
- pure due-date parser and kg:task:parseDue (M9 slice 1)
- per-record activity timeline (Story 11-3)
- explainable relationship strength score (Story 11.2)
- graph-change port with after-commit delivery (Story 80.1)
- create-field modal, custom-field column, filter builder and save-view bar on Contacts (slice 1b)
- emit field_update observations on entity property writes (Story 40.2)
- typed custom fields, fail-closed filters and saved views on Contacts (slice 1a)
- Reconnect tab consuming relationship:getEngagementSuggestions (1-reconnect-ui)
- gap-analysis tool on the Epic 49 gap engine (32.8)
- "What to Fix" review surface (49-5)
- dismiss and snooze gaps (49-4)
- ship Story 69.9 AI Agent Access panel shell
- Profile Gaps panel in the contact profile (49-3)
- graph-wide gap rollup and crm-summary fix (49-2)
- sync Outlook contacts into the shared engine (Story 54.2)
- connect a Microsoft 365 account (Story 54.1)
- agent-mediated email triage — record-interaction, propose-contact, triage-inbox
- run the Apple composition on SyncCursorStore
- assert local store and connector agree on source
- bind LocalStore to exactly one source
- source-scope ContactSourceRecordRepository
- add SyncCursorStore for per-source cursors
- add sync_cursors and carry the Apple cursor over
- key contact_source_records on (source, remote_id)
- surface consent state across the Gmail integration
- surface consent-blocked state and preserve CONSENT codes (62.6)
- withdraw Gmail/Mac Contacts consent without disconnect (62.5)
- invert Apple Contacts gate onto shared interlock (62.4)
- gate Gmail token and startOAuth on consent interlock (62.3)
- disclosure dialog before Gmail/Mac Contacts connect (62.2)
- add cancel and live progress to the company duplicate scan (PERF-02)
- make the historical sweep cancellable (PERF-02)
- add cancel and live progress to the Duplicates page (PERF-02)
- show determinate progress for duplicate scans
- report determinate scan progress from the pipeline
- add cancel-scan IPC and Contact Intelligence cancel UX
- forward AbortSignal through find-all detection path
- honour AbortSignal on DuplicateScanService.runFullScan
- support AbortSignal cancellation between pipeline stages
- scaffold PersonalFlowIntents helper app target
- flip Electron fuses in production packs
- run Transformers.js inference in an Electron utilityProcess
- add agent skill installer to the MCP server (#840)
- App Intents Phase 1 complete (#825)
- WCAG 2.1 AA accessibility audit framework (Tasks #9–16) (#823)
- Epic 64 personalFlowBroker Foundation (#814)
- implement afterSign hook for robust Electron framework handling
- publish the artifacts release as a draft, promote only when complete
- Story 62.1 — grandfather existing integrations, and make Consent lookups discriminate (#807)
- package platform builds on demand, without publishing
- complete Phase 1 token consolidation and WCAG audit (#771)
- Add Phase 1 epics and stories for native integrations
- deterministic per-contact gap analysis (Story 49.1)

### 🐛 Bug Fixes

- repair entity tags stored as JSON strings on SQLite 3.54 (#1241)
- Escape and Reset clear the inferred-edges overlay (DW-155) (#1227)
- run the dev proxy on the dev Electron and build it in predev (#1230)
- resolve the current user without the dropped username filter (#1228)
- keep focus on the approval failure line after a fast failure (#1202)
- hidden-source inventory follows 93.6's removal of ManualOnboarding (#1221)
- allow www.personalflow.ai links; delete 17 undecided IPC channels (#1214)
- fix the five product bugs the contract sweep pinned (#1188)
- post-merge review fixes for vCard import (story 90.1) (#1168)
- random tmpdir fallback directory name (70.1) (#1143)
- drop tar ^8 override so node-gyp native rebuild works again (#1147)
- estimateRowCount no longer returns 0 for small files (#1130)
- create-contact proposes since 77.4; a possible duplicate is not an error (#1132)
- register the **E2E** flag on the main window too (#1127)
- Lot AA — entity events after commit; redaction reaches relations/observations/owned emails; provenance replaced on recompute (DW-363, DW-365, DW-366) (#1124)
- gate pflow as an agent host through the agent catalog (#1123)
- warn once per rate-limit window and drop trailing undefined arg (#1122)
- override cross-spawn to ^7.0.7 (GHSA-ghv9-86vm-4v8m) (#1126)
- Lot M — honest export/delete paths in the revoke clauses (#1094)
- Lot Z — same-source from live records only; role mailboxes are not email evidence (DW-359, DW-361) (#1121)
- Lot Y — no suggestions for deleted contacts; deleted contacts' suggestion copies redacted; approval link steps all-or-nothing (DW-325, 335, 336) (#1119)
- Lot W — source records feed company/LinkedIn keys; sweep scores the shared address; same-source ignores tombstones (DW-346, 347, 348) (#1113)
- Lot X — one pair builder and live-record same-source on every dedup path; golden view ignores tombstones; re-key v2 (DW-356, 357, 358) (#1117)
- Lot U — badge refreshes after page and batch resolutions; startup backfills pinned (#1109)
- Lot R — badge and queue refetch when a review group is queued (#1102)
- Lot P — entity wins the key, every email/phone keyed, one-time re-key, full sweep on stored state (#1105)
- Lot O — blocking keys stay fresh on every write path (#1100)
- dismissing a suggestion blocklists the email on the live schema (DW-334)
- correct two stale hashes in files-manifest
- make files-manifest hashes match the files on disk
- Lot L — menu keyboard model, focus restore, Escape in text fields (#1092)
- agent sources use an exhaustive kind allowlist; spec in review, DW-332..336
- review pass 1 — watermark-based created rows, deleted action, strict kinds
- actionable consent-stopped activity cards, consent-aware connectors, focused-graph load error (DW-320, DW-321, DW-322)
- recover from a failed load, reframe on reset, open the right contact (DW-79, DW-115, DW-116, DW-126, DW-156, DW-244)
- settings messages and shell crashes reach the user, translated and contained (DW-221, DW-233, DW-234, DW-236)
- drop the unused CLI entry of the proxy bundle check
- move the merge-history colon into the translation
- keep consent refusal codes and translated copy end to end (DW-312, DW-280, DW-253, DW-227, DW-228)
- strip default-ignorables and marks, bound ISO times (72.4 D8)
- phone and email detectors fail closed on long runs and Unicode forms (72.4 D8)
- drop free text carrying a redacted email or phone (72.4 D8)
- review pass 1 fixes for the 72.4 response filter
- consent and sign-in failures are shown, announced and worded correctly (DW-279/281/308/310/311)
- every sign-in attempt ends, and a failed Connect never kills a live one (DW-277/278)
- give checkboxes and radio buttons a visible outline
- match contacts while a word is still being typed
- apply the find-contacts tag filter and strip every company key on the update fallback (72.5)
- open a merge-history card through a real button
- translate error and merge-history screens, extend the command palette, drop dead code (lot 3)
- show the real consent state of each integration (DW-225/251/252/258)
- classic-mode batch 2 — UX and visual consistency
- translate the client ID placeholder and test the shipped strings
- classic-mode batch 1 — visible bugs found in the front-end review
- install the Electron binary after npm ci
- see contacts that are edited or created after the first sync (DW-282)
- make PostHog statistics usable after opt-in
- cancelled meetings and deleted contacts stop counting as last interaction
- restore globs prettier rewrote as emphasis
- sort canonical keys with an explicit comparator
- refuse to save after the credential store failed to load
- clear the SonarCloud gate on the nightly job and dispatcher
- a non-list sensitivity reply is a failed read, not a crash
- review pass 2 patches; story to review
- undo never lowers privacy; review pass 1 patches
- never stringify a non-string meeting title (Sonar S6551)
- use Object.hasOwn for the KG field lookup (Sonar S6653)
- address PR review on Story 80.3
- address PR review on Story 80.2
- match every id of a coalesced kg:change, not only the first
- silence Session writes, not the nonexistent UserSession type
- ensure vec_entities exists on every writable open
- drop the unused CLI entry point of the signing hook
- import the Apple certificate on CI and fail on nested signing failures
- skip the macOS afterSign hook on non-darwin packs
- load sqlite-vec from app.asar.unpacked in packaged builds
- resolve the v13 SQLite driver's declarations under bundler resolution
- singular/plural-neutral wording in the prebuild no-op log line
- ship only the target's SQLite prebuild; fix Windows verifier
- keep dev scripts working on the v13 prebuilt SQLite binaries
- resolve the push guard's branch where git actually runs
- install the CLI without lifecycle scripts and resolve git from fixed paths
- handle a rejected main promise and drop a dead comparison
- use one credential pattern for scrubbing and redaction
- keep credentials out of check commands and uploaded transcripts
- rename the pinned plugin marketplace so Claude review can start
- deny every git global option in agent-dispatch
- never save caches from the agent-dispatch job
- widen the agent-dispatch deny list
- make the agent-dispatch workflow able to run end to end
- review against the base branch's REVIEW.md
- make Claude Code Review post its review and apply REVIEW.md
- find git anywhere in a command and ask when unsure
- close parser gaps in the push guard
- stop two flakes that fail the nightly suite
- park the node detail card below the graph controls
- bound submitMultiStepModal's isEnabled probe
- report the pointer enter React misses too; deflake the 86.10 Escape test
- address PR #1011 SonarCloud findings
- address PR #1007 SonarCloud findings
- address PR #1013 SonarCloud findings
- address PR #1015 SonarCloud findings
- address PR #1012 SonarCloud findings
- restored focus never latches the rail; catch the pointer leave React misses
- seed engine source records on Settings Import
- map CSV camelCase fields so name-only rows persist
- persist share-sheet contacts with a flat property bag
- persist meetings and keep the sync cursor on write failure
- apply 54.3 code-review fixes
- attach connections through a named factory (Sonar S1848)
- keep ending relationships behind mcp_allow_delete until Epic 71
- emit graph changes after N-way merge
- restore deleteContact files swept into the 70.7 docs commit
- make Story 69.9 AI Agent Access claims true (PR #965 review)
- drop redundant Entity cast in update-contact
- commit the MCPSettingsSection snapshot; align ESLint guard timeout
- undo removes custom attribute values copied onto the survivor
- make the Electron suite pass on Linux CI
- make ESLint guard tests and Entity cast budget pass in CI
- report a refused Contacts permission on Connect
- show a permission hint instead of "No contacts found"
- emit task changes through the GraphChangePort
- useStrengthMap tolerates a malformed or failed strength page
- route the typed-records handler group through the GraphChangePort
- make ReconnectSuggestionsList spinner decorative
- make ReconnectSuggestionsList spinner decorative
- clear the 5 SonarCloud findings on M9 slice 4 (Reliability D)
- clear the 16 SonarCloud findings on M9 slice 2
- linear time-suffix parsing and a non-async parseDue handler
- clear the 6 SonarCloud findings on Story 11-3
- clear the 11 SonarCloud findings on Story 11.2
- explicit code-point comparator in the graph-change ratchet
- clear the 4 SonarCloud findings on slice 1b
- clear the 16 SonarCloud findings on slice 1a
- synchronous up/down for the observations index migration
- translate LoadingSpinner label and add decorative opt-out
- Sonar S6819 and S7776 on the Reconnect tab
- drop async from the mock's await-less stopWatching (Sonar S7058)
- update-contact writes works_at and tagged_with, not just properties
- pass createRelation {from,to,type} and refuse non-contact deletes
- clean up a killed change-history helper at once
- never re-enable the change watch after the plugin unloads (DW-260)
- report the real write-back drain result in Settings (DW-257, DW-261)
- follow mac_contacts consent with the live watch and the poll (DW-260, DW-262)
- build merge snapshot ids with randomUUID (S2245)
- clear PR #969's await-in-loop findings
- Sonar findings on the 49-5 What to Fix surface
- address Sonar findings on the 49-4 disposition code (PR #967)
- name the Profile Gaps status setter after its value (Sonar)
- Sonar findings on the 49-3 Profile Gaps panel
- re-home contact interactions on merge, move them back on undo
- a malformed properties row no longer fails property-filtered queries
- keep the profile when Gemma slips a field's scalar type (DW-212)
- harden Profile Gaps panel focus and refresh (PR #963 review)
- key plural emails[]/phones[] in blocking keys and repair null-key rows
- hold an empty full resync instead of mass-tombstoning (DW-46)
- start AI utility-process RPC timeouts on dequeue, not on send (DW-211)
- scope crm-summary entity counts by type
- log field names, not values, when contact create fails
- time out token-endpoint requests
- keep a failed COMMIT's transaction rollback-able
- clear PR #966's SonarCloud findings
- consent-stopped scan shows translated copy and Manage consent CTA (DW-202)
- drop await-less async in the 49-2 rollup (Sonar)
- Story 54.2 review follow-up — account-bound runs, folder and paging guards, honest sync notices
- a far-future interaction no longer hides older ones (49-1)
- keep submitMultiStepModal's button state a full union
- Epic 49 review — fresh recency, honest absence, epic aligned
- reconcile the consent-gate bundle with dev's GmailOAuthService
- do not restore a grant after disconnect
- read the seal before consent rows in the status snapshot
- stop stale consent reads from mislabelling integrations
- unblock build, MCP types, and flaky test:all paths
- stale_interaction reads real interactions; lookups fail loud
- drop Status regexes that still tripped Sonar S8786
- quiet Sonar S8786/S7781 in sprint-status check
- resync lockfile on dev; restore dompurify ^3.4.17 floor
- clear the PR's SonarCloud reliability issues
- mark DataTableToolbar props Readonly for Sonar S6759
- Escape in Graph mode respects open dialogs (86.10)
- harden TanStack Table v9 select-all and filter/sort tests
- override nested dotenv to v18 for the MCP natural path
- fail closed on company lookup mismatches and errors
- guard Gmail token refresh with storeIfGeneration
- invoke PowerShell by absolute path in win signature check
- restore Windows code signing and stop Apple-cert fallback (33.2)
- clear Sonar findings in check-sprint-status
- the graph stays current after a create (86.5)
- do not persist a refresh after disconnect deletes the grant
- do not attach employment to the first company in the graph
- do not merge same-name contacts with different emails
- do not restore a grant after disconnect, or lose one on reconnect failure
- keep consent refusal codes through the connector
- count skipped backfills and stop misreading its counter
- keep a connected Outlook account reachable, confirm consent in any order
- close the sign-in races and Outlook-side loopback ownership gaps found in review
- keep the consent disclosure open until the user answers
- fail closed on malformed consent and seal payloads
- stop Gmail and Outlook from killing each other's sign-in
- roll back grant and revoke when the audit fails
- do not restore a grant after disconnect, or lose one on reconnect failure
- keep a connected account connected through a failed reconnect
- clear the critical npm audit advisories that fail the Quality job
- clear the critical npm audit advisories that fail the Quality job
- write conflict resolution onto the matching source record
- ignore contacts-only Outlook accounts in calendar resolution (DW-2)
- read and write contact emails through relations
- do not create a contact when add-contact check finds a duplicate
- make find-duplicates and get-network work
- clear Sonar findings on N-way option values
- clear Sonar S7503 on PR #904 (async without await)
- keep loser emails when N-way options lack relation.value
- do not overwrite contacts when skip-duplicates is selected
- copy nested loser keys and drop them again on undo
- open read-only when not the writer; unregister merge-contacts
- drop transferred relations when undoing a merge
- do not force the DevTools port under e2e
- break the i18n render loop that remounted the settings page
- drop merge-filled fields when undoing a merge
- pin fields a reassigned loser payload would hide
- do not reset-delete contacts that still have other sources
- gate Google Calendar tokens on the Gmail consent interlock
- do not auto-merge contacts that still share a connector
- keep user pins and real data safe on merge undo
- correct propose-contact review findings
- close review gaps in the manual-edit source-record tap
- tombstone every Apple ident on contact delete
- restore pins and source records when undoing a merge
- write a manual source record on contact workflow edits
- stop merge/reset from deleting live Apple contacts (#887)
- fail the merge when a reported surviving edge is missing
- revive Apple tombstone when a contact undo lands
- sync-source-scoping final review fixes
- remove unnecessary pragma and transaction wrapper from migration
- extract persistMergedSurvivorship under the file-size gate
- pin changed fields so survivorship cannot hide merge picks
- keep duplicate works_at properties on an existing edge
- stop address-book dump after consent withdrawal
- gate token refresh on the consent interlock
- stop submitMultiStepModal hanging when the modal closes mid-poll
- make test:e2e leave the checkout app-runnable, test:unit self-heal
- resolve Sonar maintainability findings
- delete engine-imported contacts on reset
- let setupKGTestEnvironment actually write blocking keys
- keep duplicate-only fields during N-way field selection
- fill missing fields during historical auto-merge
- transfer leftover relations during field-selection merge
- transfer selected meeting IDs during field-selection merge
- bound fast-uri override to stay within major 3
- repair stale EntityServiceFacade constructions and drift gates
- harden socket, frame limits, and timeout requeue
- serialize duplicate group persistence
- coalesce concurrent model pipeline loads
- use fieldset instead of role=group in duplicate list controls
- ignore superseded scan outcomes in useDuplicateDetection
- make cancel reach the run it targets and surface it as cancelled
- keep community washes under reused bridge glows
- record a user abort as a cancelled activity
- load the review-time candidate pool with embeddings
- align the whole @tiptap stack on 3.31.3
- use Number.isFinite in community halo guard
- clear sharp/onnx/adm-zip CVE chain (SEC-02)
- patch CVE floors, shrink useConnectors, clear madge cycles
- use Number.isFinite in community halo guard
- keep AbortSignal optional on resolved pipeline config
- clear sharp/onnx/adm-zip CVE chain (SEC-02)
- patch CVE floors, shrink useConnectors, clear madge cycles
- hide contact header position until navigation loads
- clear Sonar reduce and updateContact complexity
- remediate npm audit vulnerabilities (15 -> 7, all moderates cleared)
- keep RunAsNode fuse on for packaged MCP launch
- enable DIFF_COVERAGE_STRICT and reject empty-measurement 100%
- enforce AD-2 single-writer lock for Electron and MCP
- set MCP launch guards and read tagged_with on the contact list
- keep everything except the transport off the JSON-RPC stdout stream (#843)
- stop create-epics-and-stories overwriting the shared epics.md (#839)
- repoint renderer calls off two phantom preload surfaces (#833)
- resolve macOS notarization failures + security hardening (#822) (#827)
- full-extent reset clears click-to-isolate (Epic 61 retro item 1, post-merge H1) (#828)
- resolve unit/integration failures, native ABI mismatch, and vitest project collision (#820)
- disable electron-builder auto-signing, handle via afterSign hook (#817)
- update certificate hash to newly issued Developer ID Application cert
- implement afterSign hook to handle code signing conflicts
- disable automatic signing to let afterSign hook handle it
- expand regex to exclude pre-signed onnxruntime binaries
- attempt glob pattern for onnxruntime dylib exclusion
- correct glob pattern for signIgnore
- exclude pre-signed onnxruntime dylibs from re-signing
- exclude pre-signed onnxruntime dylibs from re-signing
- use identity name instead of hardcoded hash (#810)
- use correct identity hash, restrict env override to CI
- use identity name instead of hardcoded hash
- stop sending `q` — forbidden under the gmail.metadata scope (#797)
- request calendar.calendarlist.readonly for Google grant (#796)
- stop running unit tests inside the packaging step
- clear only the .node bindings, not the whole build directory
- select release platforms via the matrix, not a job-level if
- retry the Windows build-dir clean, and pre-create the release
- serialise the release matrix so both platforms don't race to create the release
- stop forcing source builds on the Node ABI path
- add explicit type attribute to sidebar toggle buttons
- declare terser, which the renderer minifier requires
- let prebuild-install resolve Electron 42, unblocking the Windows build
- align collapsed sidebar icons to top
- replace collapsed sidebar nodes/edges with view mode toggle
- correct Epics 1-49 status tracking — move spec-complete/never-started to backlog

### ⚡️ Performance

- re-key blocking keys in batches (DW-345) (#1112)
- cache halo grouping and drop forced layouts from the overlay redraw (PERF-01)
- stop republishing mirror state on every layout frame (PERF-01)
- cut overlay afterRender cost for FPS
- replace O(n²) spreadHorizontally with sort+linear pack
- stop hydrating the embedding BLOB on entity list queries
- cache halo grouping and drop forced layouts from the overlay redraw (PERF-01)
- stop republishing mirror state on every layout frame (PERF-01)
- cut overlay afterRender cost for FPS
- replace O(n²) spreadHorizontally with sort+linear pack
- enable production minification and code-splitting in renderer build

### Internal

69 refactor, 154 docs, 85 test, 32 ci, 97 chore, 4 build, 3 style commits (refactoring, documentation, tests, CI, maintenance); see git history.

## [2.0.4] - 2026-08-17

Patch release. **No application changes** — the last of the releases that exist
only to repair the installer pipeline. Cut from the `v2.0.3` tag with two fixes
cherry-picked; **zero `src/` changes**.

**This is the first release to ship a Windows installer.** Both platforms now
package successfully, verified before release by a dispatch build:

|                                             |                                        |
| ------------------------------------------- | -------------------------------------- |
| `PersonalFLOW-2.0.4-mac-arm64.dmg` / `.zip` | packaged, strict verifier passed       |
| `PersonalFLOW-2.0.4-win-x64.exe`            | **first ever**, strict verifier passed |

### 🐛 Bug Fixes

- **Windows packaging switched native ABIs mid-build.** `build:publish` ran a
  unit test suite in the middle of packaging: `build:mcp` chained `test:mcp`,
  and npm's automatic `pretest:mcp` hook exists specifically to switch native
  modules to the Node ABI. Packaging then tried to unlink a `.node` file that
  vitest had loaded. Unix permits unlinking open files; Windows does not, which
  is why only Windows ever failed. `build:mcp` no longer runs tests —
  `tests/unit/mcp` already runs in the CI test job, so this removes a redundant
  execution rather than coverage.
- **The pre-rebuild clean removed more than it needed to.** It deleted the
  entire `build/` tree; it now removes only `build/Release/*.node`, which is
  what `prebuild-install`'s existence check consults. The removal cannot be
  skipped entirely: `prebuild-install` no-ops when a binding exists, so the
  rebuild would otherwise report success while keeping the previous ABI's
  binary.

### 📝 Notes

Both fixes also apply to `build`, `build:signed`, `build:draft`, `build:mac`
and `build:win`, which all chain `build:mcp`.

Three earlier attempts treated the symptom at the wrong layer — retrying the
delete, narrowing it, and removing it — because a swallowed failure surfaced
three steps later as a misleading `gyp ERR! clean error`. A `workflow_dispatch`
path added in the meantime now packages either platform without publishing, so
this class of failure is reproducible in minutes instead of costing a release.

## [2.0.3] - 2026-08-16

Patch release. **No application changes** — like 2.0.1 and 2.0.2, this exists
only to complete the installer pipeline. Cut from the `v2.0.2` tag with one fix
cherry-picked; **zero `src/` changes**.

2.0.2 published working macOS installers for the first time since 0.10.0, but
stopped short of a complete set and Windows still produced nothing. Both causes
are addressed here.

### 🐛 Bug Fixes

- **Windows: a locked build directory failed silently, breaking the rebuild
  later.** On Windows a freshly written `.node` file stays briefly locked, so
  removing the build directory threw `EBUSY`. The cleanup logged a warning and
  carried on with a stale directory in place; `prebuild-install` then could not
  overwrite it and node-gyp's own clean failed too, so the real fault surfaced
  three steps later as a misleading `gyp ERR! clean error`. The cleanup now
  retries and fails loudly if it still cannot remove the directory.
- **macOS: the upload aborted after 3 of 6 artifacts.** electron-builder
  resolves the target release by listing releases and matching on tag, then
  creates one if it finds no match. That listing is eventually consistent, so a
  release created moments earlier can be missing from it and the create then
  fails with `422 already_exists`. The release is now created before the build
  runs, so the publisher only ever uploads.

### 📝 Notes

`EP_GH_IGNORE_TIME` is now set for the publish step. electron-builder refuses to
upload into a release published more than two hours ago — returning silently
rather than failing — which, with the release matrix running sequentially, could
have produced a green build with no artifacts attached.

**Correction to the 2.0.2 notes.** That entry attributed the `422` to the macOS
and Windows jobs racing each other, and serialised the release matrix on that
basis. The serialisation works and is retained, but it was not the cause: in the
2.0.2 run macOS hit the same `422` while running alone. The race is between
concurrent uploads _within_ a single job, which is what the pre-created release
addresses.

## [2.0.2] - 2026-08-16

Patch release. **No application changes** — like 2.0.1, this exists only to get
working installers published. Cut from the `v2.0.1` tag with two fixes
cherry-picked; **zero `src/` changes**.

2.0.1 confirmed that the earlier Windows and authentication fixes worked, then
failed on the two problems those fixes exposed. This release addresses both.

### 🐛 Bug Fixes

- **Windows build failed on the Node ABI rebuild.** `rebuildForNode()` set
  `npm_config_build_from_source`, which makes `npm rebuild` skip the package's
  `prebuild-install || node-gyp rebuild` install script and compile from source
  — impossible under MSVC. A matching prebuild
  (`better-sqlite3-v12.8.0-node-v127-win32-x64.tar.gz`) existed all along; the
  build simply never asked for it. Dropping the flag lets prebuild-install run
  first, with node-gyp preserved as an automatic fallback for ABIs that have no
  prebuild.
- **Both platforms raced to create the same release.** The macOS and Windows
  matrix jobs each run `electron-builder --publish=always` against the same
  release in the artifacts repo, and electron-builder creates it when missing.
  Starting one second apart, both issued create-a-release and the loser got
  `422 Unprocessable Entity`, aborting its upload — which is why 2.0.1
  published a single orphan `.dmg.blockmap` and no installers. The release
  matrix is now serialised (`max-parallel: 1`), so the first job creates the
  release and the second reuses it.

### 📝 Notes

The 2.0.1 release in the artifacts repository was deleted: it carried only that
orphan blockmap, had zero downloads, and was being advertised as the latest
release ahead of `v0.10.0`, the most recent version with real installers.

## [2.0.1] - 2026-08-16

Patch release. **No application behaviour changes** — 2.0.1 is 2.0.0 with a
working build pipeline. Cut from the `v2.0.0` tag with only the two fixes below
cherry-picked, deliberately excluding unrelated work that landed on `dev` after
2.0.0 was released.

If 2.0.0 is already installed and running, there is nothing here for you. This
release exists because 2.0.0 shipped without installers.

### 🐛 Bug Fixes

- **Windows installer could not be built.** `postinstall` compiled
  `better-sqlite3-multiple-ciphers` from source against Electron 42's headers,
  which fails under MSVC (`cppgc/heap.h: error C3861: '__builtin_frame_address':
identifier not found`). It should never have compiled at all — upstream
  publishes a matching `electron-v146-win32-x64` prebuild. The blocker was that
  `prebuild-install` carried its own nested `node-abi@3.87.0`, which predates
  Electron 42 and cannot resolve its ABI, so the prebuild was never fetched. A
  scoped override pins that copy to `^4.31.0`, matching the override already in
  place for `@electron/rebuild`.
- **Renderer production build failed.** `minify: 'terser'` was configured
  without terser being declared as a dependency; since Vite 3 it is optional, so
  the build died with `[vite:terser] terser not found`. Now declared.

### 🔢 Versions

`package.json`, `package-lock.json` and the Chrome extension manifest all move
to `2.0.1` together. The extension itself is unchanged — the versions are kept
in lockstep because `scripts/build-extension-zip.cjs` names the published ZIP
from `package.json` while Chrome displays the manifest's version.

## [2.0.0] - 2026-08-14

Development window: 2026-05-22 → 2026-08-14 (743 non-merge commits).

This release closes Epics 30/31 (graph), 44 (LinkedIn), 46 (metadata linking),
50–52 (capture, local AI, deduplication), 53 (two-way sync), 55–56 (freshness and
temporal employment), 57–59 (capture health, trust map, LinkedIn DMA) and 61
(graph focus and declutter).

> **Why 2.0.0.** The in-binary API surface (plugin `IPluginContext`, IPC channels,
> MCP tools) changed only additively — no consumer contract was removed. The major
> bump reflects the two surfaces that upgrade _independently_ of the binary and can
> therefore leave a user in a mixed-version state:
>
> 1. **Database** — migrations are **forward-only**, so a database opened by 2.0.0
>    can no longer be read by 0.10.0.
> 2. **Chrome extension** — breaking, separately installed, and with no version
>    handshake to detect the mismatch. It must be reinstalled.
>
> The version also skips 1.x deliberately: the `v1.0.1`–`v1.0.4` tags predate the
> current release line, and a `1.x` number would sort below them for
> `electron-updater`.
>
> **Before upgrading: back up your database, and plan to reinstall the extension.**
> See "Breaking Changes" below.

### ✨ Features

**Knowledge graph visualization (Epics 30, 31, 61)**

- Interactive Sigma.js WebGL knowledge graph with a real canvas renderer
- Mode-aware layouts: hub-spoke and layered bands, plus company-centered work mode
- Community halos via Louvain detection, bridge highlighting, degree-based node sizing
- Edge visual encoding by relation type; dashed edges for former relationships
- Click to isolate a neighborhood and frame the camera; pane click restores; `Esc` clears isolation first
- Focus-driven camera, focus from anywhere, declutter and progressive disclosure
- Company mode full load with dedup and frozen layout
- Legend with edge types and analytics indicators, filter toggles, min-connections filter
- Tag view fits to screen and adapts on resize; filter acts as a visual lens

**Deduplication and identity (Epic 52)**

- Raw source-record layer — a non-destructive identity foundation
- Explainable Fellegi-Sunter matcher with indexed blocking keys
- One engine, one threshold, with embeddings decided
- Survivorship engine: strategy registry, pin store, and survivorship applied at read
- Aggregation-exceptions rule store, making merges reversible
- Merge-review panel showing reasons and star-picks
- Corpus backfill migration plus a user-invoked historical dedup sweep

**Local AI and prompt quality (Epic 51)**

- Local `chat()` on bundled Gemma with honest per-capability AI status
- Validate-and-retry on local LLM output — typed failures instead of silent `[]`
- Dedup JSON contract with few-shot exemplars replacing the YES/NO vote
- Non-destructive sanitizer with untrusted-content isolation
- Prompt-eval harness baselining shipped prompts, with a nightly ratcheted gate
- Only local AI providers are exposed; the cloud tier is gated at runtime

**LinkedIn capture and DMA (Epics 44, 50, 57, 59)**

- Canonical LinkedIn URL normalization; `linkedin_url` as dedupe hash and blocking key
- Lookup-first import — a URL match means update, not duplicate
- "Update existing" capture affordance with a diff/apply reconciliation engine
- Fresher data never loses silently
- Provider-agnostic LLM rich-profile extractor and an "Enrich with AI" panel
- DMA consent flow, connections snapshot pull, snapshot-to-snapshot job-change diff, and a cadence scheduler
- Capture-health diagnostics panel, extraction-source telemetry, and queue-loss warnings
- Consent opt-in UI with honest refusal in the extension; extension origin pinned and capture gated on explicit consent
- Identity OAuth migrated to OpenID Connect

**Two-way sync and Apple Contacts (Epic 53)**

- Provider-agnostic two-way sync engine with a `sync_status` base snapshot
- Conflicts as first-class data, with policy conflicts and quarantine
- Native `CNChangeHistory` capability plus a Node bridge; AppleScript scan retired
- Full bidirectional sync with live watch, O(changes) sync, and a configurable auto-sync interval

**Freshness and temporal data (Epics 55, 56)**

- `last_verified_at` — a real verification timestamp
- Staleness surfaced everywhere on a live query path; sort by last interaction is now real
- Interaction timestamps sourced from Gmail and calendar
- Reconnect-suggestion ranker
- Job-change hints from email domains, upgraded to company→domain matching
- `asOf(date)` employment query API end to end (service, IPC, preload, renderer)
- Career-history backfill with dedup/conflict matching and accept-routing

**Search**

- Hybrid search composing RRF fusion, heading boost, and MMR reranking
- `kg:search:hybrid` IPC handler with a 60/min limit, Zod schema, and preload exposure
- `sqlite-vec` KNN via `vec_entities`, cosine metric, wired end to end
- Soft-delete/restore propagated to `vec_entities` with a chunked backfill
- Network page wired to global `useNetworkSearch` with skeletons, semantic badges, timeout race, and typed fallbacks

**Calendar, MCP, and platform**

- Provider-agnostic calendar account resolver and connector registry; `MicrosoftCalendarConnector`
- MCP per-category consent gating, graph query and delete tools, and an audit trail for every AI agent tool invocation
- `RelationshipInferenceService` for co-attendance, with inferred edges rendered and confirm/dismiss in the graph
- Email and calendar metadata tag-based contact linking
- Network allowlist enforced at both network layers
- Three-mirror IPC contract ratchet; phantom relationship channels deleted
- Scoped Stryker mutation testing (nightly plus a PR diff gate)

### 🐛 Bug Fixes

206 fixes landed across the graph renderer, deduplication and merge semantics,
IPC contracts, OAuth and integration lifecycles, temporal/employment queries,
migrations, and the test suites. Notable areas:

- OAuth/auth lifecycle hardened for Gmail, Apple, and LinkedIn, including renderer notification on loopback OAuth completion
- Write-back consent gates enforced in the Apple Contacts service and sync engine tap
- LinkedIn DMA no longer reports a 403 geo-block as revoked consent
- Both critical `npm audit` advisories resolved; `tar` bumped to clear a critical CVE

### ⚡️ Performance

- Lean, bounded edge-list fetch for the graph instead of loading the whole relations table
- Entity DSL search filters and pagination pushed into SQL; `is_current` filtering moved into SQL
- Entity/relation indexes consolidated to match real query predicates
- Dedup scores on preprocessed entities, yields during comparison, and surfaces truncation
- Stored embeddings reused in the duplicate scan
- Renderer shares readiness state, dedups in-flight gets, and coalesces change storms
- IPC stops recompiling whitelist regexes and double-copying payloads per call
- Logging stops serializing full payloads on hot paths; PII redacted in KG logs
- Startup uses `PRAGMA quick_check` instead of a full `integrity_check`
- Prepared statements cached in `RelationSearchHelper`

### ♻️ Refactoring

100 refactors, concentrated on god-class decomposition, shared OAuth/PKCE
extraction, privacy allowlist construction, and SonarCloud finding remediation.

### 🧪 Tests

99 test commits, including E2E stabilization, visual-regression baselines for the
two-mode graph, provider contract fixtures proven against both Graph and Apple
shapes, and test-collection guards.

### 📝 Documentation

118 documentation commits, including the Epic 58 trust map and root sweep, ADRs
0032–0034 (cloud-AI tier feature flag, IPC three-mirror contract ratchet,
extension capture consent and TOFU origin pin), and removal of artifacts that no
longer reflected the shipped code.

### 💥 Breaking Changes

**Migrations are forward-only. Back up your database before upgrading.** Once
2.0.0 has opened a database, 0.10.0 can no longer read it. Every migration ships
a `down()`, but rolling the whole release back is not a supported path.

_Schema changes applied on first launch:_

- `entities.valid_from` and `relations.valid_from` are dropped
  (`20260712000000-promote-employment-temporality`). The ADR-015 audit confirmed
  both were dead — no writer, always `null` — so no stored data is lost.
  `entities.valid_to` is live and retained. Employment temporality is now served
  by indexed VIRTUAL generated columns.
- The `observations` table is rebuilt from `observations_canonical` via
  `DROP` + `RENAME` (`20260710120000-repair-legacy-observations-schema`) to
  repair databases carrying the legacy column layout.
- `detected_changes` is dropped and Apple sync state is cut over to `sync_status`
  (`20260713010000-cutover-apple-sync-state-to-sync-status`).
- `idx_entities_temporal` is dropped; KG indexes are consolidated to match real
  query predicates (`20260705000000-consolidate-kg-performance-indexes`).

_Chrome extension — you must reinstall it:_

The LinkedIn extension is versioned and distributed **separately** from the app
(sideloaded via "Load unpacked" or the release zip), and the app performs **no
version handshake** with it — access is gated by origin alone
(`src/plugins/linkedin/server/extensionOriginPolicy.ts`). An outdated extension
therefore fails _silently and differently_ rather than reporting a version error.

- **Extension `1.0.2` → `2.0.0`**, realigned onto the application's version. Treat
  the majors as a matched pair: **app 2.x requires extension 2.x.**
- `content/voyager-interceptor.js` is **removed**, along with its `content_scripts`
  registration for `https://www.linkedin.com/in/*` in the MAIN world. Profile
  capture no longer intercepts Voyager API traffic.
- Capture is gated on explicit consent, with an opt-in UI and an honest refusal
  path when consent is absent.
- The extension origin is now pinned. Because the manifest ships no `key`, the
  extension ID is not stable across machines or reinstalls; operators can pin IDs
  explicitly with the `PF_LINKEDIN_EXTENSION_IDS` environment variable.
- Identity OAuth moved to OpenID Connect.
- Extraction-source telemetry and queue-loss warnings were added
  (`utils/telemetry.js`).

_Other behavioral changes:_

- The AppleScript-based contact scan is retired in favour of native
  `CNChangeHistory`. Existing Apple sync state is migrated automatically.
- Cloud AI providers are no longer exposed; only local providers are selectable,
  with the cloud tier gated at runtime.
- Phantom relationship IPC channels were deleted. They had no callers, so no
  working integration is affected.

_Not breaking:_ the plugin API (`src/plugins/core`) changed additively, and no
live IPC channel or MCP tool was removed.

### 🔌 Compatibility Surfaces

PersonalFLOW exposes four independently-visible contracts. Their upgrade
characteristics differ, which is what the version number has to account for:

| Surface                       | Ships with the app?                        | Changed in 2.0.0                              |
| ----------------------------- | ------------------------------------------ | --------------------------------------------- |
| IPC channels (`kg:*`)         | Yes — atomic with the binary               | Additive; dead channels removed               |
| MCP tools                     | Yes — atomic with the binary               | Additive (consent gating, graph query/delete) |
| Plugin API (`IPluginContext`) | Yes — atomic with the binary               | Additive (`+140 / -3`)                        |
| **Chrome extension**          | **No — installed and upgraded separately** | **Breaking; reinstall required**              |
| Database schema               | Migrated on first launch                   | Forward-only                                  |

Only the extension and the database can leave a user in a mixed-version state.
Both are called out above.

### 🔢 Versioning Note

This release jumps from `0.10.0` to `2.0.0`. The `v1.0.1`–`v1.0.4` tags date from
2025-06-01 and belong to a superseded versioning line; releasing into `1.x` would
produce a version that sorts below them under semver, which `electron-updater`
uses to determine the newest release. `2.0.0` clears them unambiguously.

---

## [0.10.0] - 2026-05-22

See `git log v0.9.0..v0.10.0` for details.

[2.0.4]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.3...v2.0.4
[2.0.3]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.2...v2.0.3
[2.0.2]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/ch8ri0s/PersonalFlow/compare/v0.10.0...v2.0.0
[0.10.0]: https://github.com/ch8ri0s/PersonalFlow/compare/v0.9.0...v0.10.0
