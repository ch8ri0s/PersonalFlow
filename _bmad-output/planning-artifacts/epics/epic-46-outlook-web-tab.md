---
epicNumber: 46
title: 'Outlook Web Tab — Ambient Contact & Meeting Discovery'
status: 'draft'
supersedes: 'epic-37-outlook-365-plugin (stories 37.1+ — no Azure app registration, no Graph API)'
dependencies:
  - 34 # Plugin Core Infrastructure — IPluginContext pattern
  - 44 # LinkedIn Profile Tab — WebContentsView + DOM scraping precedent
relatedEpics:
  - 5  # Gmail Integration — GmailScanService, ContactClassifier, SuggestionScoringService patterns
  - 20 # Contact Discovery — suggestion review UI that surfaces results
authoredAt: '2026-05-16'
---

## Epic 46: Outlook Web Tab — Ambient Contact & Meeting Discovery

Users can connect their Outlook account (personal outlook.com or corporate outlook.office.com) by signing in once inside an embedded browser tab. PersonalFLOW then runs a weekly background scan through the message list DOM — inbox and sent items, last 7 days — extracting senders, classifying them without raw headers, and ranking them against a 6-month rolling interaction count. Top non-contact senders surface as contact suggestions in the existing review UI. No Azure app registration, no OAuth tokens, no Microsoft API quota — the session lives in a sandboxed Chromium partition.

**Approach rationale:** Epic 37 (placeholder) assumed MS365 API (Graph + OAuth). This epic replaces that approach with embedded web browsing, matching the LinkedIn Tab (Epic 44) pattern. Trade-off accepted: no bulk historical scan; reactive DOM-only classification is weaker than header-based (Gmail); selector maintenance cost is higher. Benefit: zero setup friction for the user, works for personal and federated corporate accounts alike.

**Key services reused:**
- `OutlookWebBrowserService` ← mirrors `linkedinTabBrowserService.ts`
- `OutlookDomSelectors` ← mirrors `linkedinDomSelectors.ts`
- `ContactSuggestionPipeline` ← already source-agnostic (comment names Outlook explicitly)
- `SuggestionScoringService` ← unchanged
- `ContactClassifier` ← adapted: no raw headers, email-pattern + LLM fallback only
- `GmailScanLlmFallback` ← reused for ambiguous senders

**IPC namespace:** `kg:outlook-web:*`

**Database:** two new tables — `outlook_sender_interactions` (rolling 6-month tally) + `outlook_web_scan_state` (scan progress/resume).

---

### Story 46.1: Outlook Web Browser Shell + Sign-in Detection

One-time sign-in flow via embedded WebContentsView; connection persists across restarts.

### Story 46.2: Database Schema — Scan State + 6-Month Interaction Store

Migration adding `outlook_web_scan_state` and `outlook_sender_interactions` tables.

### Story 46.3: DOM Scraper — Message List Extractor + Virtualized Scroll Engine

Navigate inbox + sent items (last 7 days), scroll the virtualized list, extract sender rows.

### Story 46.4: Outlook-Adapted Email Classifier (No Raw Headers)

`OutlookEmailClassifier` wrapping `ContactClassifier` with email-pattern + LLM fallback signals only.

### Story 46.5: Background Scan Orchestrator + Scheduler

`OutlookScanService` — weekly scheduled scan, manual trigger, progress events, cancellation.

### Story 46.6: Contact Ranking + Suggestion Generation

Post-scan ranking pass feeding `ContactSuggestionPipeline`; deduplication before suggestion creation.

### Story 46.7: Settings UI — Connection Card + Scan Progress UX

Outlook Web card in Settings › Integrations: connect/disconnect, last scan info, scan-now, progress bar.

---
