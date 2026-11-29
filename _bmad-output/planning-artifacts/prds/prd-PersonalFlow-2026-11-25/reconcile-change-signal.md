# Reconciliation: change signal vs. PRD (Contact-Focused Release)

Checked 2026-11-26 against the draft of `prd.md` as it stood before the fixes this report led to (305 lines then; the final file is longer), plus `addendum.md` and `.memlog.md` in this folder. Line numbers refer to that draft, not to the final `prd.md`; find a passage by its requirement ID. Inputs: Olivier's original request (2026-11-25) and his ten follow-up answers.

Verdict: the ten answers are all present and mostly faithful. The gaps are (1) one answer that collides with the MCP pillar, (2) the four "focus" pillars being mostly frozen instead of invested in, (3) the name/phone query wish being re-routed away from AI and MCP, (4) Claude and "other AI chat" never made a requirement, and (5) several unmarked additions and stale lines.

## Coverage of the ten answers

| Answer                                                     | Where                         | Status                                          |
| ---------------------------------------------------------- | ----------------------------- | ----------------------------------------------- |
| Windows: file import only, no sync this release            | FR-L1, FR-L5, §5              | Present; wording overstated (A2, A3)            |
| Ollama default, ONNX for embeddings only                   | FR-L17, FR-L21, §8 row `FR32` | Present; "embeddings" only named in §8 (A8)     |
| Gmail hidden for everyone, code kept                       | FR-L7, §0, §6.2               | Faithful                                        |
| Only in-app AI chat stays visible                          | FR-L8, FR-L20                 | Present; collides with MCP (A1)                 |
| ChatGPT required; desktop app only acceptable              | FR-L25, §5, Q3                | Present; one stale, contradictory row (C2)      |
| vCard import supported                                     | FR-L26, FR-L3                 | Faithful                                        |
| Do not install Ollama, guide the user                      | FR-L18                        | Faithful; recommended model left undefined (C4) |
| Epic 84 deferred                                           | §5, §6.2, §8                  | Faithful                                        |
| Outlook hidden for now                                     | FR-L8, §6.2                   | Faithful                                        |
| Extraction stays visible, setup prompt when Ollama missing | FR-L27                        | Faithful                                        |

## (a) Missing, weakened, contradicted, over-extended

### A1. Hiding the Suggestions inbox removes the place where assistant writes land (contradiction, highest impact)

- PRD line 117 (FR-L8): "The LinkedIn extension path, Google Calendar and the Suggestions inbox are hidden on the same terms as Gmail."
- PRD line 59 (UJ-L3): "A contact the assistant adds appears in the app."
- PRD line 187: "The Assistant Front-End PRD remains the requirements source for agent writes, consent and redaction."
- PRD line 195 (FR-L23): "No tool requires a hidden source, and no tool description or result refers the assistant to one."

The Assistant Front-End PRD (2026-09-08) defines the Suggestions Inbox as the queue for every agent proposal (its line 92: "Proposals live in the **Suggestions Inbox**") and, as narrowed on 2026-10-27 (its lines 209-214), says `add-contact`, `update-contact`, `link-contacts` "are always proposals accepted in the Review Console" and return "queued as proposal". In code, `src/mcp/plugins/contacts/tools/proposeContact.ts` writes review cards and the `triage-inbox` MCP prompt tells the assistant "proposals are reviewed and approved by me in the app". With the inbox hidden "on the same terms as Gmail" (no entry point anywhere), an assistant's added contact has nowhere to be accepted, so UJ-L3 cannot complete and FR-L9 ("Nothing visible depends on something hidden") is breached by the MCP pillar itself. FR-L23 only guards against hidden _sources_, not hidden _surfaces_.

Olivier's answer was about visibility of four named surfaces; he was not told that the inbox is the MCP write queue. Neither the PRD, the addendum (§D lists `propose-contact` without comment) nor the log records this dependency. Needs a decision: keep a review queue for agent proposals visible (possibly renamed and stripped of Gmail-fed content), or switch agent writes to direct for this release. Not verified here: whether the shipped `add-contact` handler queues or writes directly today; I confirmed the PRD text, `proposeContact.ts` and the prompt only.

### A2. "Windows Sync" is reported as met; it was deferred

- PRD line 103 (FR-L5): "The user's request for "Windows Sync" is met by file import, because Windows offers no local contact store an unpackaged desktop app can read (see `addendum.md` §B)."

His answer was "file import only on Windows, no sync this release". The wish is postponed, not satisfied. §6.2 has no "Windows contact sync: deferred" row, and §5 states it only as a flat non-goal (line 208: "No contact sync on Windows."), so the original wish leaves no trace as future work.

### A3. A Windows fact stated more firmly than the research supports

- Same line 103: "Windows offers no local contact store an unpackaged desktop app can read".
- Addendum line 31: "Not verified: behaviour of the store API in an unpackaged process on current Windows 11".
- Addendum line 27: "An unpackaged Electron app would need a sparse package and a native helper."

The research says "hard and low-yield", the PRD says "impossible". The decision stands either way, but the reason should be worded as the addendum words it.

### A4. Name and phone queries: his sentence was about what the AI can answer; the PRD moves them out of AI and does not carry them to MCP

- Request: "...avoiding the painful onnyx if you think it's not powerful enough for performing some queries, like search by name, by phone number, things like that."
- PRD line 137 (FR-L12): "Typing a name in search returns matching contacts at once, with no model installed or running."
- PRD line 171 (FR-L19): "the user asks a question in plain language about contacts and their connections and gets an answer drawn from the graph, computed on the machine."
- PRD line 195 (FR-L23): "Every MCP tool works with only imported contacts."

Deterministic search (FR-L12 to FR-L15) is a sound reading and probably what he wants, but it is the PRD's reading. Log line 16 records it as "(decision) Name, phone and email lookups must not need a model" with no "(Olivier)" attribution, and the PRD carries no assumption tag. What is lost: nothing requires that a plain-language question such as "whose number is 079 ..." works through local AI (FR-L19 names no query classes; SM-L4's evaluation set is undefined), and nothing requires that an assistant can look up by phone through MCP, although he says the MCP "runs different queries". Addendum line 42 notes phone search has no caller in the renderer; whether `find-contacts` matches on phone is not stated anywhere.

### A5. Claude and "other AI chat" are never a requirement

- Request: "The MCP server is for if people already have Claude, ChatGPT, or other ai chat installed on the machine."
- PRD line 201 (FR-L25): "ChatGPT is a supported assistant" (the only assistant with its own FR).
- PRD line 199 (FR-L24): "The connect step names the assistants that work in this release and says plainly which do not".
- PRD line 59: Claude Desktop appears only in UJ-L3, a journey tagged `[ASSUMPTION: A-7]`.

Claude is the first assistant he names, and no FR commits to it. "Others" is left to an unspecified list; the addendum (line 51) knows Claude Desktop, LM Studio and Cursor work and that Gemini is unverified, but none of that reaches a requirement.

### A6. The headline, local sync, has no requirement beyond the first run

- Request opens with: "a lighter scope, where local sync (Apple or Windows contact )".
- PRD line 87 (FR-L2): "...runs the first sync, and shows how many contacts arrived."
- PRD line 28 (pillar 1): "**Contacts**: get them in, keep them clean, find any of them instantly."

Apple Contacts sync is the one local sync that survives, yet only its onboarding entry is specified. Nothing says whether it stays current after the first run, in which direction, or how conflicts show; the Product PRD only lists "one-way import with change detection" and "bidirectional sync" as growth items (its lines 116-117). CM-L2 (line 256) relies on it: "nothing adds contacts automatically except Apple Contacts sync." The word "sync" is absent from the vision.

### A7. Over-extensions (scope he did not ask for), unmarked unless noted

- Line 103 (FR-L5): "The onboarding and import screens on Windows explain how to export contacts from Outlook, Outlook.com, Google or iCloud as CSV or vCard." New copy and upkeep; also at odds with line 226: "no mention of email as a source anywhere in the app" and line 107: "The completion step mentions no hidden source."
- Line 203 (FR-L25): "The connect step is guided from inside PersonalFLOW and does not ask the user to edit configuration by hand." His requirement was "supported"; A-3 flags feasibility only, and addendum line 61 says writing the shared Codex config from another app is untested.
- Line 199 (FR-L24): a per-assistant list of "application, plan, any extra step". Sensible, not requested, not tagged.
- Line 107 (FR-L6): three next steps including "set up local AI (FR-L18)". Only the assistant step is tagged (A-4).
- Line 125 (FR-L10) one-time notice and line 129 (FR-L11) honest signals: new work, correctly tagged A-5.
- Line 235: "LinkedIn extension and profile tab". He hid the extension; the profile tab is an addition and sits awkwardly with line 125: "Contacts, relations and notes that came from a hidden source stay in the graph and stay editable."
- Lines 33 and 226: "Email is no longer part of the product story for this release" and "no mention of email as a source anywhere in the app". He asked to "lower the Gmail integration and even hide it"; the PRD generalises Gmail to email as a concept. Defensible once Outlook was hidden too, but it is a wider statement than his.
- Line 191 (FR-L22): "an assistant holds no copy of its own." Not his words and not enforceable; a cloud assistant keeps whatever passed through the chat. "Source of trust" means PersonalFLOW is authoritative, which the rest of the sentence already says.

### A8. Minor

- The ONNX decision is visible only in the overrides table (line 266: "only embeddings stay bundled"). FR-L21 (line 183) says "Semantic search and similarity-based duplicate detection keep working without Ollama" without naming the embedding model as the one remaining bundled model.
- "Hidden for now": §0 line 18 covers reversibility ("Anything hidden can return in a later release without being rebuilt"). No condition or owner for bringing Gmail or Outlook back is stated; acceptable, noted for completeness.
- Line 47 lists as non-users "People whose contacts live only in Gmail or Outlook and who expect a live sync"; these are the same people FR-L5 writes export guidance for. He did not ask to exclude anyone.

## (b) Qualitative intent that got lost

### B1. "Focus really on" became "leave unchanged" for three of the four pillars

- Request closes with: "so that we focus really on: the contact; the graph view; the MCP; the local AI queries."
- Line 26: "This release ships four things and does them well".
- Line 133: "Core contact management, duplicate detection and merge, and CSV export are unchanged from the Product PRD."
- Line 153: "The graph view is unchanged from the Product PRD ... and the work already shipped."
- Line 187: "The server and its tools are unchanged from what is shipped."
- Line 214: "No new graph features beyond what is shipped."

Nearly every FR is about onboarding, hiding or the Ollama switch. Nothing says what "does them well" means for contacts, graph or MCP: no quality bar, no known-defect list, no polish items. Line 214 is a decision nobody made; it is not in the request, the answers or the log, and it is untagged. If the intent is "freed capacity goes into these four", the PRD does not say where it goes.

### B2. "Lighter" has no measure

- Request: "review the project to focus on a lighter scope".

The PRD removes surfaces but adds 27 requirements, some of them new builds (vCard import, guided ChatGPT registration, one-time upgrade notice, honest-signal states, export guidance, supported-assistant list). There is no appetite, no must/should split and no minimum cut, so a reader cannot tell whether the release got lighter. His phrase "for the release now" signals urgency that appears nowhere.

### B3. "The painful ONNX"

- Request: "avoiding the painful onnyx".

He expresses a dislike, then accepts ONNX for embeddings. The PRD keeps it without acknowledging the pain or saying what is done to contain it (what the user still downloads, what still fails without it). Risk table line 283 covers Ollama's install cost; no row covers the remaining ONNX part. His "if you think it's not powerful enough" asked for a judgment: the evidence is in addendum §C (line 39: plain-language query "works only with Ollama today"), but the PRD never states the verdict.

### B4. "Review that thoroughly against the current PRD and impact"

- §8 lists overrides and §6.2 lists treatments, which answers "against the current PRD".
- Impact is thinner: in-progress Epics 69-72 (assistant surface) are not mentioned in the PRD at all (only addendum line 70), and the consequence in A1 was missed. No statement of what work stops, what continues, and what is new.

### B5. "Source of trust ... accessed through the MCP that runs different queries"

The read side is his emphasis: the app is trusted, assistants query it. The PRD leads with writes (line 30: "queries and updates the graph"; line 191: "reads and changes contact data"). Writes come from the earlier PRD, not from this request, and they are exactly where A1 bites.

## (c) Log vs. PRD, and untagged PRD statements

### C1. Log entries not reflected

- Log line 13: "Overrides Product PRD FR32 ... and Epic 51.2 (bundled model as always-on floor)". §8 has the `FR32` row (line 266) but no Epic 51.2 row.
- Log line 16: decision on model-free lookups carries no source; see A4. Should be attributed or tagged as an assumption in the PRD.
- Log line 10: "plugin off by default". Implementation detail, present only in addendum §A; fine.
- Log line 34 ("desktop-only ChatGPT support awaits Olivier's confirmation") is superseded by line 35 but not struck; a reader of the log alone sees both.

### C2. Stale and contradictory override row

- Line 271: "`architecture-overrides-2026-10-03.md`: ChatGPT web unsupported | Overridden: ChatGPT is a required assistant (FR-L25); the route is open (Q3)".
- Line 212: "ChatGPT on the web and on mobile is therefore not supported."
- Line 292 (Q3): "ChatGPT is supported through its desktop app only (decided 2026-11-26...)".
- Log line 35: "remaining Q3 items are verification tasks, not product decisions".

The route is decided, and ChatGPT web is still unsupported, so the earlier document is confirmed, not overridden. The row predates the desktop-only decision.

### C3. PRD statements with no basis in request, answers or log, and not tagged

- Line 214: "No new graph features beyond what is shipped." (see B1)
- Line 241: "Evidence Ledger, introductions, licensing, macOS Share Extension | Epics 74-76, 19-22, 24, 66-67 | Not in this release". He never mentioned these; the only cover is log line 7 ("everything else is hidden or deferred"), which is the scribe's paraphrase of "focus really on". Licensing in particular is a commercial decision.
- Line 239: "Email tag linking, email content extraction | Epics 46, 18 | Paused". Follows from Gmail hidden, but not logged.
- Line 103: export guidance; line 203: no hand-edited configuration; line 199: supported-assistant list; line 107: "set up local AI" next step; line 235: "profile tab" (all in A7).
- Line 95 (FR-L26): the field list, "from the contacts page", and "added, merged or skipped" reporting. Reasonable detail for "vCard import shall be supported", but invented and untagged.
- Line 141 (FR-L13) format list and line 145 (FR-L14) partial email match: covered loosely by "things like that"; untagged.
- Lines 47-49 (§2.2 Non-Users): inferred; the journeys beside them are tagged A-7, these are not.
- Line 283: "a multi-gigabyte download". Addendum line 44 gives "about 4 GB" for the Windows installer only.

### C4. Open item missing from §10

- Line 167 (FR-L18): "which model the app recommends".
- Addendum line 44: "the current default model name `llama3` should be revisited against the project's own evaluation set."

The recommended model drives FR-L18, SM-L4 and CM-L1 and is undecided, yet §10 lists only Q3, Q6 and Q8.

### C5. Correctly handled

Assumptions A-3 to A-8 are tagged inline and indexed. A-1 and A-2 were confirmed by Olivier and removed, with log lines 28 and 30 as the trace. Q1, Q2, Q4, Q5 and Q7 are closed in the log. The ChatGPT test result in addendum §D matches log line 32.
