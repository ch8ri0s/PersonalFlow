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

    @Parameter(title: "Search for", requestValueDialog: "Who are you looking for?")
    public var query: String

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate input
        guard !query.trimmingCharacters(in: .whitespaces).isEmpty else {
            return .result(dialog: "Please enter a search query.")
        }

        // TODO: Call broker search_network method
        // TODO: Parse results
        // TODO: Return results or "no matches" dialog

        return .result(
            dialog: "Searching PersonalFlow for '\(query)'..."
        )
    }
}
