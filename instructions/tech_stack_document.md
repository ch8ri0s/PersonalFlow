> **HISTORICAL** — early brief, not the live stack. See [`instructions/README.md`](./README.md). Prefer root [`CLAUDE.md`](../CLAUDE.md) and [`src/database/migrations/`](../src/database/migrations/).

## Tech stack

Platform: Electron + Vite + React (TypeScript)
Styling: Shadcn UI + TailwindCSS
State: React Context or Zustand/Redux
Storage: Encrypted SQLite or JSON store
Encryption: AES‑256 GCM via WebCrypto / Node crypto
AI: LangChain JS + local Mistral 7B (llama.cpp / GPT4All)
Optional AI: OpenAI GPT‑4 / Anthropic Claude
Email: imapflow / node‑imap
Enrichment: Kaspr or BrightData API
Logging: Local file logger (info/debug/error)
