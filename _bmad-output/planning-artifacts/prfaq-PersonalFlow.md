---
title: 'PRFAQ: PersonalFLOW'
status: 'press-release'
created: '2026-05-29'
updated: '2026-07-30'
stage: 2
inputs:
  - docs/00-vision/product-vision.md
  - docs/00-vision/personas.md
  - docs/02-epics/00-overview.md
  - docs/alpha/welcome.md
  - docs/alpha/rollout-plan.md
  - docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md
  - competitive research (web, 2026-05-29)
---

# PersonalFLOW turns your email and LinkedIn history into a private map of everyone you know — and who can introduce you to the people you don't.

## For founders and dealmakers whose relationships have outgrown their memory, PersonalFLOW rebuilds your network automatically — on your own laptop, with nothing sent to the cloud.

Today PersonalFLOW launches a personal CRM that builds itself. It reads the connections already sitting in your Gmail, LinkedIn, and Apple Contacts and assembles them into a living relationship graph — who you know, how you met, who introduced you, and who's gone quiet. Everything stays on your machine. There is no cloud account and no subscription wall, and your network stays yours — no company, including us, holds a copy of it.

People who build things for a living run on relationships, but their relationship _memory_ doesn't scale. After a few years and a few thousand contacts, the context is gone: how you met this investor, which founder they backed, who introduced you at that conference, the follow-up you swore you'd send. Existing CRMs assume you'll type all of this in by hand — so they rot within weeks. The cost isn't just messiness. It's the warm introduction you never asked for because you didn't know the path existed, and the relationship that quietly decayed because the thread fell out of your head.

PersonalFLOW removes most of the data-entry tax. Connect your accounts once, and it populates itself — extracting people, companies, and the relationships between them, then keeping them current as new email arrives. Ask it "who do I know who could introduce me to someone at Stripe?" and it traces the path through your network. Because it's a graph and not a list, it sees what a spreadsheet can't: that two contacts share an employer, that a dormant connection sits one hop from a deal you're chasing, that you haven't spoken to someone who matters in eight months.

> "Every CRM ever built asks you to be its librarian. That's why normal people abandon them," said Olivier Schaer, creator of PersonalFLOW. "We think that's backwards. Your relationships already exist — in your inbox, your messages, your contacts. The software's job is to remember them for you, and to do it without turning your private network into someone else's data asset."

### How It Works

1. **Connect once.** Link Gmail, LinkedIn, and Apple Contacts. PersonalFLOW imports your history and builds the initial graph locally — nothing leaves your device.
2. **It fills itself in.** New email and profile updates flow into the graph automatically. Duplicates are detected and merged; stale contacts are surfaced.
3. **Ask your network questions.** Trace intro paths, spot dormant high-value relationships, and get a nudge before a relationship goes cold.
4. **Bring your own AI — safely.** Your graph speaks a standard protocol (MCP), so you can point an AI assistant at your relationship data to answer questions or draft outreach — without that data ever being uploaded to train someone else's model.

> "I'd tried three CRMs and abandoned all of them inside a month — I'm not going to hand-log every coffee. PersonalFLOW was the first one that still knew who everyone was two months later, because I never had to feed it. It even surfaced a connection I'd completely forgotten I had at a company I was trying to reach." — [Alpha user, early-stage founder]

### Getting Started

PersonalFLOW is free and open source (EUPL-1.2). Download it, connect your accounts, and your graph builds itself in minutes. Your data lives in a single file on your disk — yours to keep, back up, or delete. Free is fully local, and always will be. A planned paid tier will let small teams and partners share a relationship graph — strictly opt-in, and only the graph you choose to share.

---

## Customer FAQ

> _Stage 3_

---

## Internal FAQ

> _Stage 4_

---

## The Verdict

> _Stage 5_

---

<!-- coaching-notes-stage-1 -->

## Stage 1 Coaching Notes

**Concept type:** Commercial open-core product (EUPL-1.2 open source, paid Pro tier TBD — Obsidian model is the analog)

**Customer confirmed:** Founder / active networker, 28–45, 500–2000 contacts, heavy Gmail + LinkedIn usage. Loses relationship context across conferences, deals, introductions. Misses warm intros and lets relationships decay.

**Stakes confirmed (B + D):**

- Missed warm intros — doesn't realize a path exists through their existing network
- Relationship decay — intended follow-ups that never happened; context thread gone

**Core differentiation vs. Clay/Dex/Monica:**

- **Graph-first** (relationship network intelligence, not enriched profile list) — who introduced whom, who knows whom, intro path discovery
- **Privacy/local-first** (SQLite on disk, no cloud, no telemetry, no subscription) — non-negotiable for legal/finance/gov/healthcare segment
- **Auto-populated** (Gmail, LinkedIn, Apple Contacts, MS365) — eliminates the maintenance burden that kills CRM adoption
- **MCP platform layer** (AI agents can query your relationship graph) — only player with this framing in 2026

**Competitor landscape at time of writing:**

- Clay: enrichment-first, cloud, B2B pivot → personal networking vacuum
- Dex: LinkedIn-first, cloud, no graph
- Monica: open source, manual data entry, no AI, no import
- Folk: team-focused, cloud
- Obsidian: 1M+ users for local-first graph PKM — proof the market exists

**Open questions carried into Stage 2:**

- What is the paid Pro tier value prop? (Sync? MCP? Enterprise?)
- How does the MCP angle fit in the press release — primary or secondary hook?
- LinkedIn ToS risk: what's the honest answer for the Internal FAQ?

**Subagent findings that shaped framing:**

- EUPL-1.2 open source already decided (artifact analyzer)
- MCP server already shipped with 15 tools (artifact analyzer) — this is the 2026 platform differentiator
- Clay's pivot in 2024–2025 left a real vacuum (web researcher)
- Knowledge graph as architecture (not just visualization) is genuinely unoccupied in personal CRM space (web researcher)
- AI incumbents (Apple Intelligence contact summaries) could commoditize basic features in 18–24 months — graph depth and MCP are the moat

**User context:**

- Alpha wave structure confirmed: Wave 1 (3 technical users) already planned/underway
- Success metrics in docs: 85% dedup, 50% creation time reduction, 40% completeness improvement
<!-- /coaching-notes-stage-1 -->

<!-- coaching-notes-stage-2 -->

## Stage 2 Coaching Notes

**Positioning decisions (user-confirmed):**

- **MCP altitude → Secondary.** MCP appears as How-It-Works step 4 ("bring your own AI — safely"), framed as a customer benefit, not a jargon-forward feature. Rejected: co-lead and primary-hook framings — leading with the protocol would lose the non-technical networker and violate customer-first (MCP is a "how," relationship memory is the "why").
- **Honesty dial → Tighten to ship-today.** Fixed two overclaims: "removes the data-entry tax _entirely_" → "_most of_" (users still correct/merge); dramatic customer quote ("two intros away, cold for a year") re-anchored to a verifiable ship-today claim (maintenance-free + surfacing a forgotten connection). Customer quote is still a placeholder `[Alpha user]` — must be replaced with a real Wave-1 alpha quote before Stage 5.
- **Pro tier → Team / shared graphs is the paid line.** Free = fully local, unconditional, "always will be." Paid (planned) = opt-in shared relationship graphs for small teams/partners.

**Privacy-claim tension resolved:** Team-sharing as the paid tier collides with the absolutist "no company can see your network" promise. Resolved by scoping the promise to _data ownership_ ("your network stays yours — no company holds a copy") and making team sharing explicitly opt-in ("only the graph you choose to share"). Free tier's local-only guarantee stays unconditional. **Carry to Internal FAQ (Stage 4):** if team sharing requires any relay/sync infrastructure, the "nothing leaves your device" claim needs a precise technical answer (peer-to-peer vs. hosted relay).

**Rejected headline framing:** v1 subheadline used "drowning in 1,500 contacts" — cut as a weasel-image; the real pain is _context loss_, not raw volume. Reframed around "relationships have outgrown their memory."

**Open items carried into Stage 3 (Customer FAQ):**

- Does intro-path discovery ("it traces the path through your network") fully ship today, or is it partial? The Solution paragraph leans on it — Customer FAQ must not overstate path-finding polish.
- Replace placeholder customer quote with a real alpha quote.
- Verify the shipped 15-tool MCP server actually supports the "point an AI assistant at your graph to draft outreach" experience described in step 4.

**Carried into Internal FAQ (Stage 4):**

- LinkedIn ToS / scraping risk — honest answer needed.
- Team-sharing infrastructure vs. local-only promise (see privacy tension above).
- Monetization defensibility: is "shared team graphs" enough to fund the project, given free stays fully capable?
<!-- /coaching-notes-stage-2 -->
