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

    private func fetchAllContacts() async throws -> [SpotlightContact] {
        let result = try await brokerClient.call(method: "get_contacts", params: [:])
        return ContactPayload.contacts(from: result)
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
        let description = contact.displaySummary
        attributeSet.contentDescription = description.isEmpty ? nil : description

        // Keywords for search
        attributeSet.keywords = contact.searchKeywords

        // Create searchable item
        let item = CSSearchableItem(
            uniqueIdentifier: contact.id,
            domainIdentifier: "com.personalflow.contacts",
            attributeSet: attributeSet
        )

        return item
    }
}

/// Represents a contact for indexing — the broker payload shape, unchanged.
public typealias SpotlightContact = BrokerContact
