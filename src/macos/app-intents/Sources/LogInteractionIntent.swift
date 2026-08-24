// SPDX-License-Identifier: EUPL-1.2
//
// LogInteractionIntent — Expose "Log interaction with [contact]" in Spotlight/Shortcuts.
// Epic 65, Story 65.3.

import AppIntents
import Foundation

/// Represents a contact for the intent picker (placeholder for Phase 2).
public struct ContactQueryResult: Identifiable, Hashable, AppEntity {
    public let id: String
    public let displayName: String
    public let company: String?

    public static let defaultQuery = ContactQuery()
    public static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Contact")

    public init(id: String, displayName: String, company: String? = nil) {
        self.id = id
        self.displayName = displayName
        self.company = company
    }

    public var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(
            title: .init(stringLiteral: displayName),
            subtitle: company.map { .init(stringLiteral: $0) }
        )
    }
}

/// Query for fetching contacts from the broker.
public struct ContactQuery: EntityQuery {
    public init() {}

    public func entities(matching string: String) async throws -> [ContactQueryResult] {
        // TODO: Phase 2 — Call broker search_network method
        // For now, return empty; this will be implemented with contact picker
        return []
    }

    public func entities(for identifiers: [String]) async throws -> [ContactQueryResult] {
        // TODO: Phase 2 — Fetch specific contacts by ID from broker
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

    @Parameter(title: "Contact ID")
    public var contactID: String

    @Parameter(title: "Date")
    public var interactionDate: String

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate inputs
        guard !contactID.isEmpty else {
            return .result(dialog: "Please provide a contact ID.")
        }

        guard !interactionDate.isEmpty else {
            return .result(dialog: "Please provide a date.")
        }

        do {
            // Get broker socket path
            let socketPath = try getSocketPath()
            let brokerClient = BrokerClient(socketPath: socketPath)

            // Call broker log_interaction method with required params
            let params: [String: AnyCodable] = [
                "contact_id": .string(contactID),
                "date": .string(interactionDate),
            ]

            _ = try await brokerClient.call(method: "log_interaction", params: params)

            return .result(
                dialog: "✓ Logged interaction."
            )
        } catch let error as BrokerError {
            return .result(dialog: "Error: \(error.errorDescription ?? "Unknown error")")
        } catch {
            return .result(dialog: "An unexpected error occurred.")
        }
    }

    private func getSocketPath() throws -> String {
        let teamID = ProcessInfo.processInfo.environment["PERSONALFLOW_TEAM_ID"] ?? "TEAMID"
        let groupID = "\(teamID).com.personalflow.crm.group"

        let fm = FileManager.default
        guard let container = fm.containerURL(
            forSecurityApplicationGroupIdentifier: groupID
        ) else {
            throw BrokerError.brokerNotRunning
        }

        return container.appendingPathComponent("personalflow.sock").path
    }
}
