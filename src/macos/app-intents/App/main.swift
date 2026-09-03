// SPDX-License-Identifier: EUPL-1.2
//
// PersonalFlow App Intents Helper App
//
// Runs in the background to expose App Intents (Add Contact, Log Interaction, Search Network)
// to Spotlight, Shortcuts, and Apple Intelligence. Auto-launches via loginitems.
//
// No UI — app stays hidden. System discovers intents automatically via the AppIntentsCore library.

import AppKit
import AppIntentsCore

final class PersonalFlowIntentsDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.prohibited)
        print("[PersonalFlowIntents] App intents active in system")
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }
}

let app = NSApplication.shared
let delegate = PersonalFlowIntentsDelegate()
app.delegate = delegate
_ = NSApplicationMain(CommandLine.argc, CommandLine.unsafeArgv)
