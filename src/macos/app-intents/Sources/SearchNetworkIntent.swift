// SPDX-License-Identifier: EUPL-1.2
//
// SearchNetworkIntent — Expose "Search my network for [query]" in Spotlight/Shortcuts.
// Epic 65, Story 65.4.

import AppIntents
import Foundation

/// Result from searching the network (Identifiable for deepLinking).
public struct SearchResult: Identifiable, Hashable {
    public let id: String
    public let name: String
    public let company: String?
    public let headline: String?

    public init(id: String, name: String, company: String? = nil, headline: String? = nil) {
        self.id = id
        self.name = name
        self.company = company
        self.headline = headline
    }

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

    public var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(
            title: .init(stringLiteral: name),
            subtitle: description.count > name.count ? .init(stringLiteral: description) : nil
        )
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

            // Parse results from broker
            let results = parseSearchResults(from: result)

            if results.isEmpty {
                return .result(
                    dialog: "No contacts found for '\(query)'."
                )
            }

            let count = results.count
            let resultText = count == 1 ? "1 contact" : "\(count) contacts"
            let contactList = results.prefix(3).map(\.description).joined(separator: "\n")

            return .result(
                dialog: "Found \(resultText) matching '\(query)':\n\(contactList)"
            )
        } catch let error as BrokerError {
            return .result(dialog: "Error: \(error.errorDescription ?? "Unknown error")")
        } catch {
            return .result(dialog: "An unexpected error occurred.")
        }
    }

    // MARK: - Response Parsing

    /// Parse contact results from broker response.
    private func parseSearchResults(from response: AnyCodable?) -> [SearchResult] {
        guard let resultObj = response?.objectValue,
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
            let headline = contactObj["headline"]?.stringValue

            return SearchResult(id: id, name: name, company: company, headline: headline)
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
