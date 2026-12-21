---
epicNumber: 2
title: 'Local AI Infrastructure'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 2: Local AI Infrastructure

The system provides on-device AI capabilities for entity extraction, similarity computation, and intelligent suggestions without data leaving the device.

**FRs covered:** FR29, FR30, FR32, FR33, FR34, FR69

### Story 2.1: Initialize AI UtilityProcess

As a user,
I want AI processing to run in an isolated process,
So that AI operations don't block the main application and crashes don't affect my work.

**Acceptance Criteria:**

**Given** the application starts
**When** initialization completes
**Then** an Electron utilityProcess is spawned for AI operations
**And** a MessagePort connection is established for communication
**And** a health check confirms the AI process is responsive

**Given** the AI process crashes
**When** the main process detects the crash
**Then** the AI process is automatically restarted with exponential backoff
**And** a maximum of 3 restart attempts are made
**And** pending AI requests are rejected with an appropriate error

**Given** the AI process is unresponsive for more than 5 seconds
**When** a health check fails
**Then** a warning is logged
**And** the system falls back to main thread processing if available

---

### Story 2.2: Entity Extraction from Text

As a user,
I want the system to extract contacts and companies from text,
So that I can automatically populate my Knowledge Graph from unstructured data.

**Acceptance Criteria:**

**Given** text containing names, companies, or email addresses
**When** the AI extraction service processes the text
**Then** structured entities are returned with extracted fields (name, company, email)
**And** extraction runs entirely on-device using Flan-T5 model
**And** no data is transmitted to external services

**Given** text with multiple entities
**When** extraction completes
**Then** each entity is returned as a separate suggestion
**And** entities include confidence scores

**Given** the AI process is busy or unavailable
**When** extraction is requested
**Then** the request is queued (max 50 items)
**And** the user sees a "Processing..." indicator

---

### Story 2.3: Compute Entity Similarity Embeddings

As a user,
I want entities to have vector embeddings computed,
So that semantic search and duplicate detection can work accurately.

**Acceptance Criteria:**

**Given** a new entity is created or modified
**When** the embedding service processes the entity
**Then** a 384-dimensional vector embedding is generated using MiniLM model
**And** the embedding is stored in the SQLite database as a BLOB
**And** the entity is marked with embedding_status = 'complete'

**Given** multiple entities need embeddings
**When** the embedding queue is processed
**Then** entities are processed in batches for efficiency
**And** processing happens in the background without blocking UI

**Given** an entity's key fields (name, company, notes) are updated
**When** the update is saved
**Then** the embedding is regenerated to reflect the new content

---

### Story 2.4: AI Provider Fallback Chain

As a user,
I want AI features to work even if my preferred provider is unavailable,
So that I have reliable AI capabilities.

**Acceptance Criteria:**

**Given** AI processing is requested
**When** the primary provider (Ollama) is available
**Then** the request is processed by Ollama

**Given** the primary provider (Ollama) is unavailable
**When** AI processing is requested
**Then** the system automatically falls back to Transformers.js
**And** the fallback is logged for debugging
**And** the user is not interrupted or notified (silent fallback)

**Given** all AI providers are unavailable
**When** AI processing is requested
**Then** core features (CRUD, manual search) continue to work
**And** AI-dependent features show "AI unavailable" status
**And** the system retries provider availability periodically

---

### Story 2.5: Display AI Confidence Indicators

As a user,
I want to see confidence levels for AI-generated suggestions,
So that I can make informed decisions about accepting them.

**Acceptance Criteria:**

**Given** the AI generates a suggestion (entity extraction, duplicate match)
**When** the suggestion is displayed to the user
**Then** a confidence indicator is shown (High/Medium/Low or percentage)
**And** the indicator uses appropriate visual styling (green/yellow/red)

**Given** a suggestion has low confidence (< 60%)
**When** displaying the suggestion
**Then** the UI emphasizes that review is recommended
**And** the suggestion is visually distinguished from high-confidence items

**Given** multiple suggestions are displayed
**When** the user views the list
**Then** suggestions are sorted by confidence (highest first) by default

---

### Story 2.6: Require Human Confirmation for AI Actions

As a user,
I want all AI suggestions to require my explicit approval,
So that I maintain control over what enters my Knowledge Graph.

**Acceptance Criteria:**

**Given** the AI extracts entities from imported data
**When** extraction completes
**Then** entities appear in the Suggestions Inbox, not the main contact list
**And** no changes are made to the Knowledge Graph without my action

**Given** I am viewing an AI suggestion
**When** I click "Approve" or "Accept"
**Then** the suggestion is applied to the Knowledge Graph
**And** an audit log entry is created with timestamp and action type

**Given** I am viewing an AI suggestion
**When** I click "Dismiss" or "Reject"
**Then** the suggestion is removed from the inbox
**And** it is not applied to the Knowledge Graph
**And** an audit log entry records the dismissal

**Given** I want to review suggestions later
**When** I click "Defer" or simply leave the suggestion
**Then** it remains in the Suggestions Inbox for future review

---
