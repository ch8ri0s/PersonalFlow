> **HISTORICAL** — early brief, not the live stack. See [`instructions/README.md`](./README.md). Prefer root [`CLAUDE.md`](../CLAUDE.md) and [`src/database/migrations/`](../src/database/migrations/).

# PersonalFlow – Product Requirements Document

## Goals

PersonalFlow is a privacy-first, AI-enhanced personal CRM designed to help individuals manage relationships and contacts more effectively. The goal is to consolidate all contact information, interactions, and reminders in one secure place, leveraging AI to provide insights while keeping user data completely private and under user control. With contacts often scattered across email, phone, LinkedIn, and other platforms, PersonalFlow serves as a single hub that ensures nothing falls through the cracks. It emphasizes a **contact‑centric design** (focusing on people and interactions rather than sales pipelines) and a **desktop‑first experience** for power‑user efficiency, with plans to extend to mobile later. In summary, the product aims to enable users to build stronger personal and professional relationships by remembering key details, prompting timely follow‑ups, and safeguarding sensitive information.

---

## Users

### Target Personas

- **The Networker**  
  A freelance consultant who meets many people, wants to keep notes and set follow‑up reminders, and appreciates AI suggestions for who to catch up with next.

- **The Privacy‑Conscious Connector**  
  A user who wants to manage friends and colleagues’ info but without exposing data to cloud services – they prefer a locally stored, encrypted solution.

- **The Relationship Manager**  
  Someone who isn’t in sales but treats personal relationships professionally – they want a tool to remember birthdays, last conversations, and prompt them to reach out regularly.

### User Needs

- Easy way to input and organize contact details
- Overview of relationship “health” (e.g. who hasn’t been contacted recently)
- Reminders for important dates or promised follow‑ups
- AI‑driven suggestions for strengthening the network
- Absolute trust that all data (contact details, notes, etc.) remains private

---

## Features

### Contact List View (Table‑Style)

- Central table of all contacts, spreadsheet‑style
- Customizable columns: Name, Company, Last Contact Date, Tags, etc.
- Inline editing (click‑to‑edit any cell)
- Powerful filtering & grouping (e.g. “last contacted > 3 months ago”)
- Quick‑action buttons per row: email, add note, set reminder, enrich
- Sorting by any column (birthdays, last interaction, etc.)

### Contact Details Panel

- Expandable side panel or dedicated screen
- Standard fields: name, avatar, phone, email, organization, title, birthday, address, tags
- **Notes**: Markdown‑supported free‑form section
- **Interaction History**: Timeline of last 6 months or 10 interactions (emails, meetings, calls, manual logs)
- **Reminders & Follow‑ups**: Set date/interval + note; visible here and in global Reminders screen
- **LinkedIn Enrichment Trigger**: Manual “Enrich” button via Kaspr or BrightData (opt‑in)

### Contact Import / Export

- Supported formats: CSV, vCard (.vcf), JSON
- Field‑mapping UI + preview
- Deduplication check (merge or skip duplicates)
- Export full or filtered contact sets

### IMAP Email Integration (Metadata Sync)

- Connect to email via IMAP (Gmail, Outlook, etc.)
- Pull only metadata (sender/recipient, date, subject)
- Auto‑update “Last Contacted” and add interaction entries
- Suggest new contacts from unmatched addresses
- Read‑only: no email bodies stored or read

### Auto‑Populate Organization

- Heuristic: derive organization from email domain (e.g. `alice@acmeinc.com` → “Acme Inc”)
- Saves time and ensures consistency

### AI‑Powered Features

- **Auto‑categorization** via local LLM (LangChain + Mistral)
- **Follow‑up Suggestions** based on interaction patterns
- **AI Search / Query**: natural‑language over contacts & notes
- **Note Summarization** (future extension)

### Reporting Dashboard

- **Communication Frequency**: chart of interactions per week/month
- **Last Contacted Overview**: contacts dormant for X months
- **Follow‑up Effectiveness**: reminders completed vs. missed, average follow‑up time
- Real‑time updates, exportable to PDF/CSV

### Multi‑Language Support

- English (default) + French
- Framework: i18n (e.g. i18next)
- Locale‑aware dates & number formats

### Security & Privacy

- AES‑256 client‑side encryption (data at rest & in transit)
- Master passphrase + OS biometric unlock (Touch ID, Windows Hello)
- Zero‑knowledge by default: no data leaves device unless explicitly synced or via opt‑in APIs
- No email bodies stored, no telemetry collected

### Cross‑Device Sync (Future)

- Self‑hosted encrypted cloud (Obsidian‑style)
- End‑to‑end encrypted blobs on server
- Conflict resolution & merge support

---

## Security

1. **Client‑Side Encryption**
   - AES‑256 GCM, key derived from passphrase or OS keychain
2. **Authentication**
   - Master password + biometric unlock
   - Auto‑lock on idle or app close
3. **Data Privacy**
   - No default external communication
   - Opt‑in only for LinkedIn, AI, IMAP
   - No email bodies stored
4. **App Hardening**
   - Electron sandboxing & context isolation
   - Sanitized markdown rendering
5. **Testing & Audits**
   - Security testing, dependency updates, possible third‑party audit

   ***

## AI Capabilities

- **Local AI (LangChain + Mistral 7B)** for offline privacy
- **Auto‑categorization** & **follow‑up suggestions**
- **Natural‑language search** over contacts & notes
- **Optional Cloud Mode** (OpenAI/Claude) with user API keys
- **Future**: Summarization, email draft generation, sentiment analysis

---

## Layout & UX Principles

- **Three‑Pane Layout**: Left nav, center list, right detail
- **Minimalist Interface**: Contact‑focused, no sales‑pipeline bloat
- **Inline Editing & Shortcuts**: Spreadsheet‑like efficiency
- **Accessibility**: Keyboard nav, screen reader support, high contrast
- **Responsive**: Prepares for mobile port
- **Feedback & Performance**: Loading states, virtualization, smooth animations
- **Trust Signals**: Lock icons & privacy reminders in UI
- **Internationalization**: Accommodate English & French text lengths

---
