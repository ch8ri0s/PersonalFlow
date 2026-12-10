# Epic 65 Phase 2: Manual Test Checklist

**Objective:** Verify all App Intents work correctly, Spotlight indexing syncs, and deep linking functions end-to-end before App Store submission.

**Prerequisites:**
- macOS 14.0+ (App Intents framework requirement)
- PersonalFlow dev build running with personalFlowBroker socket available
- Team ID configured in environment: `PERSONALFLOW_TEAM_ID`

---

## Test 1: AddContact Intent Surfaces in Spotlight

**Given:** PersonalFlow app is running  
**When:** User opens Spotlight (Cmd+Space) and searches "add contact"  
**Then:**
- [ ] "Add contact to PersonalFLOW" intent appears in Spotlight results
- [ ] Intent description is visible: "Add a contact from a URL (a profile page or website) or vCard to your PersonalFLOW network."
- [ ] Tap intent → parameter picker appears asking for "URL or vCard"

**Error Handling:**
- [ ] Try empty input → error dialog: "Please provide a URL or vCard"
- [ ] Try invalid URL → error dialog: "Please provide a valid URL or vCard"
- [ ] Broker unreachable → error dialog: "PersonalFlow is not running"

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 2: AddContact Intent Callable from Shortcuts

**Given:** Shortcuts app is open  
**When:** User searches for "PersonalFlow" or "Add contact" in Shortcuts intent browser  
**Then:**
- [ ] "Add contact to PersonalFLOW" intent is listed
- [ ] Tappable and draggable into a shortcut workflow
- [ ] Running the shortcut invokes the intent with provided URL parameter

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 3: LogInteraction Intent Surfaces in Spotlight

**Given:** PersonalFlow app is running with ≥1 contact  
**When:** User opens Spotlight and searches "log interaction"  
**Then:**
- [ ] "Log interaction with contact" intent appears in Spotlight results
- [ ] Intent description is visible: "Record an interaction (meeting, call, message) with a contact"
- [ ] Tap intent → contact picker appears asking to select a contact

**Contact Picker Behavior:**
- [ ] Search field filters contacts by name/company
- [ ] Selecting a contact → date picker appears
- [ ] Date picker accepts YYYY-MM-DD format (2026-08-23)
- [ ] Optional notes field accepts multiline text

**Error Handling:**
- [ ] No contacts in PersonalFlow → "No contacts available" message
- [ ] Empty date field → error dialog: "Please provide a date (YYYY-MM-DD)"

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 4: SearchNetwork Intent Surfaces in Spotlight

**Given:** PersonalFlow app is running with ≥3 contacts  
**When:** User opens Spotlight and searches "search network" or "search my network"  
**Then:**
- [ ] "Search my network" intent appears in Spotlight results
- [ ] Intent description is visible: "Search PersonalFlow for contacts matching a query"
- [ ] Tap intent → search field appears
- [ ] Search for "john" → results show top 3 matching contacts with names, companies, headlines

**Result Formatting:**
- [ ] Result displays name and company (if available)
- [ ] Result displays headline (if available)
- [ ] Results are limited to top 3 (even if >3 matches)

**Error Handling:**
- [ ] Empty search → error dialog: "Please enter a search query"
- [ ] No matches → "No contacts found for 'xyz'" message

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 5: Spotlight Indexing Syncs Contacts

**Given:** PersonalFlow is running  
**When:**
1. Create a new contact in PersonalFlow (e.g., "Test Contact")
2. Open Spotlight and search for the contact name within 2 seconds

**Then:**
- [ ] Contact appears in Spotlight search results
- [ ] Contact metadata (company, headline, email) are indexed and searchable
- [ ] Result title shows contact name
- [ ] Result subtitle shows company and/or headline

**Concurrent Updates:**
- [ ] Create 5 contacts rapidly (within 1 second)
- [ ] Spotlight index updates without duplicates or crashes
- [ ] All 5 contacts appear in search results

**Deletion:**
- [ ] Delete a contact from PersonalFlow
- [ ] Within 2 seconds, contact no longer appears in Spotlight search

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 6: Deep Linking from Spotlight to Contact Detail

**Given:** PersonalFlow has ≥1 contact indexed in Spotlight  
**When:** User searches Spotlight for contact name, taps a contact result  
**Then:**
- [ ] PersonalFlow app opens (or comes to foreground)
- [ ] Correct contact is displayed/selected
- [ ] Deep link URL follows format: `com.personalflow.crm://contact/{contactId}`
- [ ] User can immediately see contact details (name, company, headline, email)

**Multiple Contacts:**
- [ ] Create 3 different contacts in Spotlight
- [ ] Tap each Spotlight result → each opens to correct contact (no mixing)

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 7: Stress Test — Rapid Intent Invocations

**Given:** PersonalFlow is running  
**When:** Run 100 rapid intent calls (via script or manual spam-tapping)  
```bash
# Example: rapid AddContact calls via Spotlight
for i in {1..100}; do
  # Simulate: Spotlight → AddContact → Enter URL → Confirm
done
```

**Then:**
- [ ] No crashes or hangs
- [ ] No stuck index operations
- [ ] No duplicate queue entries visible
- [ ] Broker responds to all 100 calls (or times out gracefully)
- [ ] UI remains responsive

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 8: Localization / User-Facing Strings

**Given:** All intents are running  
**When:** User interacts with intent parameter pickers and dialogs  
**Then:**
- [ ] All dialog text is localized (English by default; test with locale settings if available)
- [ ] No hardcoded strings visible (all using `LocalizedStringResource`)
- [ ] Error messages are user-friendly and include hint for recovery

**Supported Locales (if time permits):**
- [ ] English (en)
- [ ] French (fr) — if localization files available
- [ ] German (de) — if localization files available

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 9: App Store Entitlements Verification

**Technical Check (Xcode project settings):**

**Info.plist:**
- [ ] `com.apple.security.application-groups` contains `$(TeamIdentifierPrefix)com.personalflow.crm.group`
- [ ] `NSAppIntentsUsageDescription` is present and user-friendly
- [ ] `NSSpotlightServices` is enabled

**Code Signing:**
- [ ] Framework is signed with team certificate
- [ ] Run: `codesign --verify --verbose .build/release/AppIntentsCore.framework`
- [ ] Output: "valid on disk" and team ID matches PersonalFlow team ID

**Frameworks & Permissions:**
- [ ] AppIntents framework is linked
- [ ] CoreSpotlight framework is linked
- [ ] Foundation is linked
- [ ] Darwin (Unix) is linked for socket communication

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 10: Privacy Manifest

**Given:** App Store submission requirements  
**When:** Privacy manifest is audited for APIs used  
**Then:**
- [ ] PrivacyInfo.xcprivacy lists:
  - `CoreSpotlight` (for contact indexing)
  - `AppIntents` (for shortcut parameter pickers)
  - Darwin sockets (for IPC communication)
- [ ] No undeclared APIs are used
- [ ] Manifest is included in bundle

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 11: Code Signing & Build Verification

**Given:** Clean build of app-intents framework  
**When:** Running `swift build -c release`  
**Then:**
- [ ] Build succeeds with no errors
- [ ] No warnings related to security or entitlements
- [ ] Framework binary is created: `.build/release/AppIntentsCore.framework`
- [ ] Can be embedded in PersonalFlow Electron app

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Test 12: Accessibility & Keyboard Navigation

**Given:** All intents are running  
**When:** User navigates using keyboard (Tab, Space, Return)  
**Then:**
- [ ] Parameter pickers are keyboard-accessible
- [ ] Tab order is logical (left→right, top→bottom)
- [ ] VoiceOver announces intent names and parameter descriptions
- [ ] All buttons are labeled for accessibility

**Pass/Fail:** ☐ PASS ☐ FAIL

---

## Sign-Off

| Test | Status | Notes |
|------|--------|-------|
| 1. AddContact Spotlight | ☐ PASS | _________________ |
| 2. AddContact Shortcuts | ☐ PASS | _________________ |
| 3. LogInteraction Spotlight | ☐ PASS | _________________ |
| 4. SearchNetwork Spotlight | ☐ PASS | _________________ |
| 5. Spotlight Indexing Sync | ☐ PASS | _________________ |
| 6. Deep Linking | ☐ PASS | _________________ |
| 7. Stress Test (100 calls) | ☐ PASS | _________________ |
| 8. Localization | ☐ PASS | _________________ |
| 9. App Store Entitlements | ☐ PASS | _________________ |
| 10. Privacy Manifest | ☐ PASS | _________________ |
| 11. Build Verification | ☐ PASS | _________________ |
| 12. Accessibility | ☐ PASS | _________________ |

**Overall Result:** ☐ READY FOR APP STORE ☐ NEEDS FIXES

**Date:** ________________  
**Tester:** ________________  
**Bugs Found:** ________________

---

## Known Issues / Limitations

- [ ] Team ID must be set via environment variable `PERSONALFLOW_TEAM_ID` (not yet hardcoded)
- [ ] Deep linking requires PersonalFlow main app to handle `com.personalflow.crm://` URL scheme
- [ ] Spotlight indexing is asynchronous; allow 1-2s for contact to appear after creation
- [ ] Broker timeout is 5 seconds; slower networks may fail on large contact lists

---

## Post-Test Cleanup

1. Close all Spotlight searches
2. Clear app data if needed: `rm -rf ~/Library/Caches/com.personalflow.*`
3. Restart PersonalFlow if creating many test contacts
4. Delete test contacts created during manual tests
