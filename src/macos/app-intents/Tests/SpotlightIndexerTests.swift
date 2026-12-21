// SPDX-License-Identifier: EUPL-1.2
//
// SpotlightIndexerTests — Unit tests for Spotlight indexing.
// Payload parsing and display-helper edge cases live in ContactPayloadTests;
// this suite covers what the indexer feeds into CSSearchableItem.
// Epic 65, Story 65.5.

import Foundation
import Testing

@testable import AppIntentsCore

@Suite("SpotlightIndexer")
struct SpotlightIndexerTests {
    // MARK: - Contact Representation

    @Test("SpotlightContact with all fields")
    func contactWithAllFields() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering",
            email: "john@acme.com"
        )

        #expect(contact.id == "c-1")
        #expect(contact.name == "John Doe")
        #expect(contact.company == "Acme Inc")
        #expect(contact.headline == "VP Engineering")
        #expect(contact.email == "john@acme.com")
    }

    @Test("SpotlightContact with minimal fields")
    func contactWithMinimalFields() {
        let contact = SpotlightContact(id: "c-2", name: "Jane Smith")

        #expect(contact.id == "c-2")
        #expect(contact.name == "Jane Smith")
        #expect(contact.company == nil)
        #expect(contact.headline == nil)
        #expect(contact.email == nil)
    }

    // MARK: - Searchable Item Attributes

    @Test("Searchable item keywords include name, company, headline, email")
    func buildKeywords() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering",
            email: "john@acme.com"
        )

        #expect(contact.searchKeywords == ["John Doe", "Acme Inc", "VP Engineering", "john@acme.com"])
    }

    @Test("Searchable item description combines company and headline")
    func buildDescription() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering"
        )

        #expect(contact.displaySummary == "Acme Inc • VP Engineering")
    }
}
