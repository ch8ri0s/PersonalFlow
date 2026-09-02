// SPDX-License-Identifier: EUPL-1.2
//
// ContactPayload — shared decoding of broker contact payloads.
// Epic 65.
//
// Single source of truth for the `{"contacts": [...]}` response shape returned
// by the broker's search_network and get_contacts methods. All intents and the
// Spotlight indexer decode through this parser.

import Foundation

/// One contact decoded from a broker `{"contacts": [...]}` payload.
public struct BrokerContact: Sendable {
    public let id: String
    public let name: String
    public let company: String?
    public let headline: String?
    public let email: String?

    public init(
        id: String,
        name: String,
        company: String? = nil,
        headline: String? = nil,
        email: String? = nil
    ) {
        self.id = id
        self.name = name
        self.company = company
        self.headline = headline
        self.email = email
    }

    /// "Company • Headline" summary shown under the contact name.
    public var displaySummary: String {
        [company, headline].compactMap { $0 }.joined(separator: " • ")
    }

    /// Keywords for Spotlight search: name plus any known attributes.
    public var searchKeywords: [String] {
        [name] + [company, headline, email].compactMap { $0 }
    }
}

/// Decodes contacts from broker responses.
public enum ContactPayload {
    /// Extract contacts from a `{"contacts": [...]}` response.
    /// Entries missing `id` or `name` are skipped.
    public static func contacts(from response: AnyCodable?) -> [BrokerContact] {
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

            return BrokerContact(
                id: id,
                name: name,
                company: contactObj["company"]?.stringValue,
                headline: contactObj["headline"]?.stringValue,
                email: contactObj["email"]?.stringValue
            )
        }
    }
}
