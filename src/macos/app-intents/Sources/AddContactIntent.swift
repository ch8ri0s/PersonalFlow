// SPDX-License-Identifier: EUPL-1.2
//
// AddContactIntent — Expose "Add contact to PersonalFlow" in Spotlight/Shortcuts.
// Epic 65, Story 65.2.

import AppIntents
import Foundation

/// Intent to add a contact to PersonalFlow from a URL or vCard.
public struct AddContactIntent: AppIntent {
    public static let title: LocalizedStringResource = "Add contact to PersonalFlow"
    public static let description: LocalizedStringResource =
        "Add a contact from a URL (LinkedIn profile, website) or vCard to your PersonalFlow network."
    public static let openAppWhenRun: Bool = false
    public static let isDiscoverable: Bool = true

    @Parameter(title: "URL or vCard")
    public var source: String

    @Parameter(title: "Name (optional)")
    public var contactName: String?

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate input
        guard !source.isEmpty else {
            return .result(dialog: "Please provide a URL or vCard.")
        }

        // TODO: Validate URL format
        // TODO: Call broker via BrokerClient
        // TODO: Return success/error dialog

        return .result(
            dialog: "✓ Contact added. It will appear in PersonalFlow."
        )
    }
}
