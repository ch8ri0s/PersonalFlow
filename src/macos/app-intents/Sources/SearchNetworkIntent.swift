// SPDX-License-Identifier: EUPL-1.2
//
// SearchNetworkIntent — Expose "Search my network for [query]" in Spotlight/Shortcuts.
// Epic 65, Story 65.4.

import AppIntents
import Foundation

/// Result from searching the network.
public struct SearchResult: Identifiable {
    public let id: String
    public let name: String
    public let company: String?
    public let headline: String?

    public var description: String {
        var parts = [name]
        if let company = company {
            parts.append(company)
        }
        if let headline = headline {
            parts.append(headline)
        }
        return parts.joined(separator: " • ")
    }
}

/// Intent to search the user's network.
public struct SearchNetworkIntent: AppIntent {
    public static let title: LocalizedStringResource = "Search my network"
    public static let description: LocalizedStringResource =
        "Search PersonalFlow for contacts matching a query."
    public static let openAppWhenRun: Bool = false
    public static let isDiscoverable: Bool = true

    @Parameter(title: "Search for")
    public var query: String

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate input
        guard !query.trimmingCharacters(in: .whitespaces).isEmpty else {
            return .result(dialog: "Please enter a search query.")
        }

        do {
            // Get broker socket path
            let socketPath = try getSocketPath()
            let brokerClient = BrokerClient(socketPath: socketPath)

            // Call broker search_network method with required query parameter
            let params: [String: AnyCodable] = ["query": .string(query)]

            let result = try await brokerClient.call(method: "search_network", params: params)

            // Parse results
            if let resultObj = result?.objectValue,
               let contactsArray = resultObj["contacts"]?.arrayValue {
                let count = contactsArray.count
                return .result(
                    dialog: "Found \(count) contact\(count == 1 ? "" : "s") matching '\(query)'."
                )
            }

            return .result(
                dialog: "No contacts found for '\(query)'."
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
