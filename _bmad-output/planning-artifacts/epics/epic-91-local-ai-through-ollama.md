---
epicNumber: 91
title: 'Local AI through Ollama'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: [90] # Story 91.5 needs 90.4; 91.9 needs 90.7
sourceFile: '_bmad-output/planning-artifacts/epics/program-contact-focused-release.md (pre-shard, 2026-12-07)'
shardedAt: '2026-12-07'
---

## Epic 91: Local AI through Ollama

Users who want AI run it on their own machine. Chat, plain-language questions and extraction work through Ollama; every AI entry point shows a clear state instead of an error; the guided local AI setup is reachable from Settings.

**Covers:** FR-L17, FR-L18, FR-L19, FR-L20, FR-L21 (path unreachable), FR-L27; NFR-CF4, NFR-CF6, NFR-CF7 (embeddings survive), NFR-CF8; AD-29, AD-14, AD-11, AD-20; UX-DR11, UX-DR47, UX-DR48, UX-DR49, UX-DR50, UX-DR51; owner ruling 3 (offline). Order follows the additional requirements: port, constant module and status read first; features next; the forbidden-import gate last. Code anchors from `origin/dev`: `AIProviderManager`, `OllamaProvider`, `LLMProviderRegistry`, `TextGenerationService`, the `11434` literal, `AIProvidersPanel*` and `HardwareRecommendationBanner`.

### Story 91.1: One generation port with a pinned model

As a user,
I want every AI feature to use one Ollama connection with one model setting,
So that AI behaves the same everywhere and on every machine.

**Acceptance Criteria:**

**Given** `AIProviderManager` with `OllamaProvider`
**When** chat, plain-language queries, extraction, sender classification or the dedup band generate text
**Then** they go through that port
**And** `LLMProviderRegistry` delegates to it and keeps no client, cache, default model or setting of its own

**Given** one constant module holding the base URL, `qwen3.5:4b-q4_K_M`, `num_ctx`, the `think` flag and the minimum Ollama version
**When** any request is sent
**Then** `num_ctx` is always set explicitly, and queries and extraction send `think: false`

**Given** a fresh install
**When** settings are read
**Then** `ai.mode` is `ollama` and `ai.model` is the default tag, without the user choosing (FR-L17)
**And** migrating existing `local` and `cloud` values is left to Epic 94 (AD-32)

**Given** the Ollama localhost URL
**When** a request leaves the app
**Then** it passes `networkGuard.ts` and `NetworkAllowlistService` (AD-11)

### Story 91.2: One status read with eight states

As a user,
I want the app to know exactly where my local AI stands,
So that every screen tells me the same thing instead of failing.

**Acceptance Criteria:**

**Given** one status read, the only poller
**When** it runs against a fake Ollama
**Then** it reports each of the FR-L18 states `os_unsupported`, `not_installed`, `not_running`, `ollama_outdated` (below the pinned minimum), `model_missing`, `other_model_available`, `below_memory_floor` and `ready`, each with a test

**Given** a machine below the memory floor (8 GB on Apple Silicon; 16 GB on Intel Macs, Windows and other CPU-only machines)
**When** status is read
**Then** it is `below_memory_floor`, whatever Ollama's state

**Given** another installed model that offers tool calls and fits the floor
**When** the default tag is missing
**Then** the status is `other_model_available` and names that model

**Given** a call that fails after `ready`
**When** it is reported
**Then** callers see it the same way as a status that is not `ready`

**Given** the renderer
**When** it needs the status
**Then** it reads it through one typed IPC channel (all mirrors in one change), receives a change event and can request a recheck
**And** no other code probes Ollama

**Given** a machine sold with exactly the floor (for example an 8 GB Apple Silicon Mac reporting about 7.9 GiB)
**When** status is read
**Then** the floor compares against nominal installed memory, so it passes; a test pins the boundary

**Given** one failed probe right after `ready`
**When** the status read runs
**Then** it retries once before reporting `not_running`, so the state does not flap

**Given** `OLLAMA_HOST` set to a non-default address
**When** the app starts
**Then** the constant module reads it once at startup and uses it as the base URL only if it is a loopback address (`localhost`, `127.0.0.1`, `::1`); any other value is ignored and the status says why (NFR-CF6, AD-11)
**And** the AD-29 gate still holds

### Story 91.3: No bundled model and no cloud AI

As a user,
I want the app to stop downloading or running its own model and to offer no cloud AI,
So that AI only ever runs through Ollama on my machine.

**Acceptance Criteria:**

**Given** the AD-14 child process
**When** it starts
**Then** it creates no `text-generation` pipeline and keeps only embeddings
**And** the bundled-model download path is unreachable, not removed (FR-L21)

**Given** Settings and every AI screen
**When** they render
**Then** no bundled-model download, hardware recommendation for it, or cloud provider is offered (NFR-CF6)

**Given** built-in semantic search
**When** its embeddings model is not yet present
**Then** it says it is not ready
**And** deterministic search is unaffected

### Story 91.4: In-app chat runs on local AI

As a user,
I want the chat inside PersonalFLOW to run on my local AI and to tell me plainly when it cannot,
So that I am never shown an error.

**Acceptance Criteria:**

**Given** status `ready`
**When** I chat
**Then** replies come from `ai.model` through the port

**Given** any status other than `ready`
**When** I open the chat
**Then** it stays visible and shows that state in one sentence with a link to local AI setup (FR-L20)
**And** there is no error, toast or endless spinner (NFR-CF8)

### Story 91.5: Ask about my contacts in plain language

As a user,
I want to ask a question about my contacts and connections in my own words and get an answer computed on my machine,
So that I do not need any cloud service.

**Acceptance Criteria:**

**Given** status `ready`
**When** I ask a plain-language question
**Then** `NLQueryService` answers it from the graph through the port (FR-L19)

**Given** a question that is really a lookup (for example "who has 079 123 45 67")
**When** it is answered
**Then** it returns the same contacts as deterministic search, using Story 90.4's matcher

**Given** status not `ready`
**When** I ask
**Then** the entry point shows the state and no error

**Given** a question longer than `num_ctx`
**When** I ask it
**Then** it is refused with a clear message, never silently cut

### Story 91.6: Evaluate the default model

As the release owner,
I want a fixed evaluation set run against the default model,
So that the SM-L4 threshold, the default tag and the minimum Ollama version are confirmed rather than assumed.

**Acceptance Criteria:**

**Given** an evaluation set built by Story 84.3's method (PersonalFLOW tools; English, French and German; `think: false`)
**When** it runs on `qwen3.5:4b-q4_K_M` and `qwen3.5:9b-q4_K_M`
**Then** pass rates are recorded and the SM-L4 threshold is set (NFR-CF4)

**Given** the results
**When** the default tag or the minimum version must change
**Then** only the constant module changes (a seed change to AD-29, not a new AD)

**Given** the evaluation set
**When** the story lands
**Then** it lives in the repo and can be rerun as a release gate

### Story 91.7: Extraction never loses what I typed

As a user,
I want extraction from pasted or chat text to keep my text when AI is not ready,
So that I can come back to it after setup.

**Acceptance Criteria:**

**Given** `EntityExtractionService` and chat extraction
**When** they run
**Then** they go through the port, not the Transformers pipeline

**Given** status not `ready`
**When** I paste text and ask for extraction
**Then** the entry point stays visible and shows the state
**And** the text I typed or pasted stays in place (FR-L27, NFR-CF7)

**Given** sender classification
**When** it runs
**Then** it uses the port and runs with status not `ready` without error

**Given** text longer than `num_ctx`
**When** extraction runs
**Then** it is processed in chunks, never silently cut

### Story 91.8: The duplicate check never auto-merges without AI

As a user,
I want doubtful duplicates to wait for my review when local AI is unavailable,
So that no contact is merged on a guess.

**Acceptance Criteria:**

**Given** the dedup LLM band
**When** it runs
**Then** it uses the port (the `ai.useRegistryForDedup` path)

**Given** a pair in the LLM band and status not `ready`
**When** dedup runs
**Then** the pair goes to the review band, is never auto-merged and never marked `llm_verified`
**And** a test covers this with status not `ready`

### Story 91.9: A guided local AI setup

As a user,
I want a guide that walks me through installing Ollama, starting it and getting the model,
So that I can set up local AI without reading docs.

**Acceptance Criteria:**

**Given** the local AI guide (built on Story 90.7's `setup-row`; mounted in Settings here and at `/onboarding/local-ai` by Epic 93)
**When** it opens
**Then** it shows three setup rows (install, start, model) following UX-DR47's table, each mapped to its AD-29 status
**And** the model is named by tag from the constant module, never from i18n values (UX-DR49)

**Given** `other_model_available`
**When** I press "Use this model"
**Then** `ai.model` is saved and the status becomes `ready`

**Given** the guide is visible and focused
**When** time passes
**Then** it rechecks every 3 seconds and announces only a state change
**And** "Check again" always answers, saying "No change" plus the state when nothing changed (UX-DR50)

**Given** offline
**When** the install or model row is pending
**Then** it adds "needs an internet connection" and nothing blocks (owner ruling 3)

**Given** `os_unsupported` or `below_memory_floor`
**When** the guide opens
**Then** one statement of the reason replaces the rows (UX-DR48)

**Given** Settings
**When** the guide is opened from there
**Then** it renders inside the shell per UX-DR11, with Back to Settings and no Continue

### Story 91.10: Local AI in Settings

As a user,
I want Settings to show my local AI status and let me pick the model,
So that I can change or fix it later.

**Acceptance Criteria:**

**Given** Settings → AI
**When** it renders
**Then** it shows the AD-29 status in one sentence, the model in use and a link to the local AI guide
**And** the old provider, bundled-model and hardware cards are gone

**Given** the model choice
**When** I pick the default, `qwen3.5:9b-q4_K_M` ("better answers, slower", shown only at 16 GB or more) or another installed model that offers tool calls and fits the floor
**Then** it is saved once as `ai.model`

**Given** `os_unsupported` or `below_memory_floor`
**When** Settings renders
**Then** the statement replaces the rows and the setup link (UX-DR48)

### Story 91.11: The AD-29 gate in CI

As a maintainer,
I want CI to reject any second path to text generation,
So that the single-port rule cannot erode.

**Acceptance Criteria:**

**Given** code outside the port and the constant module
**When** CI runs
**Then** it fails on imports of `TextGenerationService`, `ai-sdk-ollama`, `ollama` or `@ai-sdk/*`, on a `'text-generation'` pipeline task, and on the `11434` literal (AD-20)

**Given** each generation-dependent service
**When** tests run
**Then** each has a test with status not `ready`
