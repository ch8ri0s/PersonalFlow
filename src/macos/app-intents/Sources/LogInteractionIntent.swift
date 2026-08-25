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

/// Query for fetching contacts from the broker via search_network.
public struct ContactQuery: EntityQuery {
    public init() {}

    public func entities(matching string: String) async throws -> [ContactQueryResult] {
        // Search for contacts matching the query via broker
        return try await searchContactsViaBroker(query: string.isEmpty ? "*" : string)
    }

    public func entities(for identifiers: [String]) async throws -> [ContactQueryResult] {
        // For direct ID lookup, search and filter
        let allContacts = try await searchContactsViaBroker(query: "*")
        return allContacts.filter { identifiers.contains($0.id) }
    }

    private func searchContactsViaBroker(query: String) async throws -> [ContactQueryResult] {
        let socketPath = try getSocketPath()
        let brokerClient = BrokerClient(socketPath: socketPath)

        let params: [String: AnyCodable] = ["query": .string(query)]
        let result = try await brokerClient.call(method: "search_network", params: params)

        guard let resultObj = result?.objectValue,
              let contactsArray = resultObj["contacts"]?.arrayValue else {
            return []
        }

        return contactsArray.compactMap { contactValue in
            guard let contactObj = contactValue.objectValue,
                  let id = contactObj["id"]?.stringValue,
                  let name = contactObj["name"]?.stringValue else {
                return nil
            }

            let company = contactObj["company"]?.stringValue
            return ContactQueryResult(id: id, displayName: name, company: company)
        }
    }

    private func getSocketPath() throws -> String {
        guard let teamID = ProcessInfo.processInfo.environment["PERSONALFLOW_TEAM_ID"], !teamID.isEmpty else {
            throw BrokerError.brokerNotRunning
        }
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

/// Intent to log an interaction with a contact.
public struct LogInteractionIntent: AppIntent {
    public static let title: LocalizedStringResource = "Log interaction with contact"
    public static let description: LocalizedStringResource =
        "Record an interaction (meeting, call, message) with a contact in PersonalFlow."
    public static let openAppWhenRun: Bool = false
    public static let isDiscoverable: Bool = true

    @Parameter(title: "Contact", requestValueDialog: "Which contact did you interact with?")
    public var contact: ContactQueryResult

    @Parameter(title: "Date (YYYY-MM-DD)")
    public var interactionDate: String

    @Parameter(title: "Notes (optional)")
    public var notes: String?

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate inputs
        guard !contact.id.isEmpty else {
            return .result(dialog: "Please select a contact.")
        }

        guard !interactionDate.isEmpty else {
            return .result(dialog: "Please provide a date (YYYY-MM-DD).")
        }

        do {
            // Get broker socket path
            let socketPath = try getSocketPath()
            let brokerClient = BrokerClient(socketPath: socketPath)

            // Build params with required fields (date is passed as-is)
            var params: [String: AnyCodable] = [
                "contact_id": .string(contact.id),
                "date": .string(interactionDate),
            ]

            // Add optional notes if provided
            if let notes = notes, !notes.isEmpty {
                params["notes"] = .string(notes)
            }

            let result = try await brokerClient.call(method: "log_interaction", params: params)

            // Parse response
            if let resultObj = result?.objectValue,
               let status = resultObj["status"]?.stringValue {
                if status == "queued" {
                    return .result(
                        dialog: "Interaction logged (queued). PersonalFlow will process it when it launches."
                    )
                }
            }

            return .result(
                dialog: "✓ Logged interaction with \(contact.displayName)."
            )
        } catch let error as BrokerError {
            return .result(dialog: "Error: \(error.errorDescription ?? "Unknown error")")
        } catch {
            return .result(dialog: "An unexpected error occurred.")
        }
    }

    private func getSocketPath() throws -> String {
        guard let teamID = ProcessInfo.processInfo.environment["PERSONALFLOW_TEAM_ID"], !teamID.isEmpty else {
            throw BrokerError.brokerNotRunning
        }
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
