# App Intents — macOS Extensions Phase 1

**Epic 65**: Native Spotlight/Shortcuts intents for PersonalFlow.

## Overview

Exposes three intents that surface in Spotlight, Shortcuts app, and Apple Intelligence:

- **AddContactIntent** — "Add contact to PersonalFlow" (URL or vCard input)
- **LogInteractionIntent** — "Log interaction with [contact]" (contact picker, date, notes)
- **SearchNetworkIntent** — "Search my network for [query]" (returns matching contacts)

All intents communicate with `personalFlowBroker` over JSON-RPC via Unix socket.

## Architecture

```
Spotlight / Shortcuts / Apple Intelligence
  ↓
  AddContactIntent / LogInteractionIntent / SearchNetworkIntent
  ↓
  BrokerClient (JSON-RPC over Unix socket)
  ↓
  personalFlowBroker (Epic 64)
  ↓
  Electron (kg:extension-intent IPC handler)
  ↓
  SQLite (encrypted)
```

## Building

```bash
cd src/macos/app-intents
swift build -c debug
swift build -c release
```

## Testing

```bash
cd src/macos/app-intents
swift test
```

## Stories

- **65.1** ✓ Set up App Intents Swift target (this file)
- **65.2** Implement AddContactIntent
- **65.3** Implement LogInteractionIntent
- **65.4** Implement SearchNetworkIntent
- **65.5** Spotlight indexing & CoreSpotlight integration
- **65.6** Test coverage for intents & Spotlight
- **65.7** Integration tests + App Store prep

## Key Files

- `BrokerClient.swift` — JSON-RPC client for broker communication
- `AddContactIntent.swift` — Add contact intent
- `LogInteractionIntent.swift` — Log interaction intent with contact picker
- `SearchNetworkIntent.swift` — Search network intent
- `Info.plist` — App Intent framework configuration

## Constraints

- Minimum macOS 14.0 (App Intents framework requirement)
- No database access (broker is stateless)
- All intents validate input locally before sending to broker
- Intents surface automatically in Spotlight/Shortcuts/Apple Intelligence

## Next Steps

1. Implement Unix socket communication in `BrokerClient.swift`
2. Implement input validation in each intent
3. Wire broker calls and response parsing
4. Add unit + integration tests
5. Manual testing with Spotlight, Shortcuts, Apple Intelligence
