# Frame — <slice name>

> One slice. One Frame doc. Max one page.
> Written together at the start of beat 1. Not edited mid-slice — if reality
> diverges from the Frame, re-Frame the next slice.

**Tribe:** eGov | Energy | Mobility | PersonalFlow *(Personal CRM / Local-first Desktop)* — *(pick one; drives which no-go preset applies)*

---

## 1. Outcome

*One sentence. Present tense. User-visible. Names a real user role.*

<Examples:
  · eGov: "A canton agent can issue a residence certificate to a citizen in under 90s.">
  · Energy: "An operator can detect an out-of-range meter reading within 60s of ingestion.">
  · Mobility: "A passenger sees the live ETA for line 21 updated every 10s.">
  · PersonalFlow: "A user captures a LinkedIn profile into their local Knowledge Graph in under 1.5s with no outbound call.">

## 2. Appetite

*A budget, not an estimate. If you blow it, re-scope — do not push.*

<e.g. "3 engineer-days. Re-Frame trigger: day 4 morning.">

## 3. No-gos

*Invariants that must hold regardless. Each one names the **check** that
enforces it. No check, no no-go. Below are the six universal categories —
fill in the concrete check for your Tribe (or load the preset from the `facts-first-sectors` skill).*

- **Accessibility** — enforced by: <e.g. axe-core WCAG AA in CI (eGov) / ops dashboard a11y audit (Energy) / mobile app a11y (Mobility) / DialogDescription + axe-core on Electron renderer (PersonalFlow)>.
- **Privacy / data protection** — enforced by: <log-scanner test for the personal-data class your Tribe handles (PersonalFlow adds: egress audit + cloud-LLM gate test)>.
- **Audit trail** — enforced by: Gherkin "Then an audit record is written" on every state change *(PersonalFlow: an immutable observation row with source = "user" or "plugin:<name>")*.
- **Domain conformance** — enforced by: <eCH-NNNN validator (eGov) / IEC 61968 validator (Energy) / GTFS-RT validator (Mobility) / KG entity-type registry + Zod IPC schema (PersonalFlow)>.
- **Performance / SLO** — enforced by: <e.g. p95 < 800ms gate (eGov) / real-time grid SLO (Energy) / tracking-update freshness (Mobility) / IPC + FTS + embedding latency gates on the 50k-entity fixture (PersonalFlow)>.
- **Backward compatibility** — enforced by: contract diff vs. published version *(PersonalFlow: forward-only migrations + additive IPC payloads + `IPluginContext` version gate)*.
- *<slice-specific no-go>* — enforced by: *<named check>*. *(PersonalFlow's default slice-specific no-go is **portability**: an export/import round-trip preserves semantic equality.)*

## 4. Out of scope

*Three to five bullets. Aggressively narrow. "Not this slice" is fine and
encouraged.*

- <e.g. "Bulk-issue endpoint — not this slice.">
- <e.g. "PDF rendering customization — not this slice.">
- <e.g. "Mobile-first redesign — not this slice.">

## 5. Open questions

*Questions to resolve in beat 2 (Contract). Not now. Park them here.*

- <e.g. "Does the citizen need to sign the request electronically?">
- <e.g. "Is the audit record stored in the eGovHub bus or locally?">

---

## Squad

- **Slice owner:** <name>
- **Contract pair (beat 2):** <name 1> + <name 2>
- **Reviewer:** <name>
- **Date framed:** <YYYY-MM-DD>

---

> *Exit Frame when:* outcome agreed, appetite agreed, every no-go has a named
> check, out-of-scope listed, pair named. Then move to beat 2.
