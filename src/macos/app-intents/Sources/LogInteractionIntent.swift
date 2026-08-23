// SPDX-License-Identifier: EUPL-1.2
//
// LogInteractionIntent — Expose "Log interaction with [contact]" in Spotlight/Shortcuts.
// Epic 65, Story 65.3.

import AppIntents
import Foundation

/// Represents a contact for the intent picker.
public struct ContactQueryResult: Identifiable, Hashable, AppEntity {
    public let id: String
    public let displayName: String
    public let company: String?

    public static let defaultQuery = ContactQuery()
    public static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Contact")

    public var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(displayName)", subtitle: company ?? "")
    }
}

/// Query for fetching contacts from the broker.
public struct ContactQuery: EntityQuery {
    public func entities(matching string: String) async throws -> [ContactQueryResult] {
        // TODO: Call broker search_network method
        // TODO: Parse results and return as ContactQueryResult array
        return []
    }

    public func entities(for identifiers: [String]) async throws -> [ContactQueryResult] {
        // TODO: Fetch specific contacts by ID from broker
        return []
    }
}

/// Intent to log an interaction with a contact.
public struct LogInteractionIntent: AppIntent {
    public static let title: LocalizedStringResource = "Log interaction with contact"
    public static let description: LocalizedStringResource =
        "Record an interaction (meeting, call, message) with a contact in PersonalFlow."
    public static let openAppWhenRun: Bool = false
    public static let isDiscoverable: Bool = true

    @Parameter(title: "Contact", requestValueDialog: "Select a contact")
    public var contact: ContactQueryResult

    @Parameter(title: "Date", default: Date())
    public var interactionDate: Date

    @Parameter(title: "Notes (optional)")
    public var notes: String?

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate inputs
        guard !contact.id.isEmpty else {
            return .result(dialog: "Please select a contact.")
        }

        // TODO: Call broker log_interaction method
        // TODO: Return success/error dialog

        return .result(
            dialog: "✓ Logged interaction with \(contact.displayName)."
        )
    }
}
