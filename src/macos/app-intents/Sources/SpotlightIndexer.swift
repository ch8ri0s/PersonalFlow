// SPDX-License-Identifier: EUPL-1.2
//
// SpotlightIndexer — Index contacts into CoreSpotlight for system search.
// Epic 65, Story 65.5.

import CoreSpotlight
import Foundation

/// Manages indexing of contacts into CoreSpotlight for Spotlight search.
public final class SpotlightIndexer: Sendable {
    private let brokerClient: BrokerClient
    private let socketPath: String

    public init(socketPath: String) {
        self.socketPath = socketPath
        self.brokerClient = BrokerClient(socketPath: socketPath)
    }

    /// Index all contacts into Spotlight (initial or full re-index).
    public func indexAllContacts() async {
        do {
            let contacts = try await fetchAllContacts()
            indexContacts(contacts)
        } catch {
            print("Error indexing contacts: \(error)")
        }
    }

    /// Remove contacts from Spotlight index.
    public func removeFromIndex(contactIDs: [String]) {
        CSSearchableIndex.default().deleteSearchableItems(withIdentifiers: contactIDs) { error in
            if let error = error {
                print("Error removing from Spotlight: \(error)")
            }
        }
    }

    /// Clear entire Spotlight index.
    public func clearIndex() {
        CSSearchableIndex.default().deleteAllSearchableItems { error in
            if let error = error {
                print("Error clearing Spotlight index: \(error)")
            }
        }
    }

    // MARK: - Private

    // MARK: - Private

    private func fetchAllContacts() async throws -> [SpotlightContact] {
        let params: [String: AnyCodable] = [:]
        let result = try await brokerClient.call(method: "get_contacts", params: params)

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
            let headline = contactObj["headline"]?.stringValue
            let email = contactObj["email"]?.stringValue

            return SpotlightContact(
                id: id,
                name: name,
                company: company,
                headline: headline,
                email: email
            )
        }
    }

    private func indexContacts(_ contacts: [SpotlightContact]) {
        let searchableItems = contacts.map { contact in
            makeSearchableItem(from: contact)
        }

        CSSearchableIndex.default().indexSearchableItems(searchableItems) { error in
            if let error = error {
                print("Error indexing contacts to Spotlight: \(error)")
            }
        }
    }

    private func makeSearchableItem(from contact: SpotlightContact) -> CSSearchableItem {
        let attributeSet = CSSearchableItemAttributeSet(contentType: .contact)

        // Title: contact name
        attributeSet.title = contact.name

        // Description: company + headline
        var description = ""
        if let company = contact.company {
            description = company
        }
        if let headline = contact.headline {
            if !description.isEmpty {
                description += " • "
            }
            description += headline
        }
        attributeSet.contentDescription = description.isEmpty ? nil : description

        // Keywords for search
        var keywords: [String] = [contact.name]
        if let company = contact.company {
            keywords.append(company)
        }
        if let headline = contact.headline {
            keywords.append(headline)
        }
        if let email = contact.email {
            keywords.append(email)
        }
        attributeSet.keywords = keywords

        // Create searchable item
        let item = CSSearchableItem(
            uniqueIdentifier: contact.id,
            domainIdentifier: "com.personalflow.contacts",
            attributeSet: attributeSet
        )

        return item
    }
}

/// Represents a contact for indexing.
struct SpotlightContact {
    let id: String
    let name: String
    let company: String?
    let headline: String?
    let email: String?
}
