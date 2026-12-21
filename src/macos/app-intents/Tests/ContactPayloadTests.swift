// SPDX-License-Identifier: EUPL-1.2
//
// ContactPayloadTests — canonical tests for the shared broker contact parser.
// Parsing edge cases live here once; intent and indexer suites test only
// their own mapping on top of this parser.
// Epic 65.

import Foundation
import Testing

@testable import AppIntentsCore

@Suite("ContactPayload")
struct ContactPayloadTests {
    // MARK: - Parsing

    @Test("Parse contacts with full and minimal fields")
    func parseContacts() {
        let response: AnyCodable = .object([
            "contacts": .array([
                .object([
                    "id": .string("c-1"),
                    "name": .string("John Doe"),
                    "company": .string("Acme Inc"),
                    "headline": .string("VP Engineering"),
                    "email": .string("john@acme.com"),
                ]),
                .object([
                    "id": .string("c-2"),
                    "name": .string("Jane Smith"),
                    "company": .null,
                    "headline": .null,
                    "email": .null,
                ]),
            ]),
        ])

        let contacts = ContactPayload.contacts(from: response)

        #expect(contacts.count == 2)
        #expect(contacts[0].id == "c-1")
        #expect(contacts[0].name == "John Doe")
        #expect(contacts[0].company == "Acme Inc")
        #expect(contacts[0].headline == "VP Engineering")
        #expect(contacts[0].email == "john@acme.com")
        #expect(contacts[1].name == "Jane Smith")
        #expect(contacts[1].company == nil)
        #expect(contacts[1].headline == nil)
        #expect(contacts[1].email == nil)
    }

    @Test("Contacts missing id or name are skipped")
    func skipMalformedContacts() {
        let response: AnyCodable = .object([
            "contacts": .array([
                .object(["id": .string("c-1"), "name": .string("Alice")]),
                .object(["name": .string("Bob")]),
                .object(["id": .string("c-3"), "company": .string("TechCorp")]),
                .object(["id": .string("c-4"), "name": .string("Charlie")]),
            ]),
        ])

        let contacts = ContactPayload.contacts(from: response)

        #expect(contacts.map(\.id) == ["c-1", "c-4"])
    }

    @Test("Empty contacts array yields no contacts")
    func emptyContactsArray() {
        let response: AnyCodable = .object(["contacts": .array([])])
        #expect(ContactPayload.contacts(from: response).isEmpty)
    }

    @Test("Missing contacts key yields no contacts")
    func missingContactsKey() {
        let response: AnyCodable = .object(["error": .string("not found")])
        #expect(ContactPayload.contacts(from: response).isEmpty)
    }

    @Test("Nil response yields no contacts")
    func nilResponse() {
        #expect(ContactPayload.contacts(from: nil).isEmpty)
    }

    // MARK: - Display Helpers

    @Test("Display summary combines company and headline")
    func displaySummary() {
        func contact(company: String?, headline: String?) -> BrokerContact {
            BrokerContact(id: "c-1", name: "John Doe", company: company, headline: headline)
        }

        #expect(contact(company: "Acme Inc", headline: "VP Engineering").displaySummary == "Acme Inc • VP Engineering")
        #expect(contact(company: "Tech Corp", headline: nil).displaySummary == "Tech Corp")
        #expect(contact(company: nil, headline: "Senior Manager").displaySummary == "Senior Manager")
        #expect(contact(company: nil, headline: nil).displaySummary == "")
    }

    @Test("Search keywords include name and known attributes")
    func searchKeywords() {
        let full = BrokerContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering",
            email: "john@acme.com"
        )
        #expect(full.searchKeywords == ["John Doe", "Acme Inc", "VP Engineering", "john@acme.com"])

        let minimal = BrokerContact(id: "c-2", name: "Jane Smith")
        #expect(minimal.searchKeywords == ["Jane Smith"])
    }
}
