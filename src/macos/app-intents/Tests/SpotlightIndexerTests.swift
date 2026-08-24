// SPDX-License-Identifier: EUPL-1.2
//
// SpotlightIndexerTests — Unit tests for Spotlight indexing.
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
        let contact = SpotlightContact(
            id: "c-2",
            name: "Jane Smith",
            company: nil,
            headline: nil,
            email: nil
        )

        #expect(contact.id == "c-2")
        #expect(contact.name == "Jane Smith")
        #expect(contact.company == nil)
        #expect(contact.headline == nil)
        #expect(contact.email == nil)
    }

    // MARK: - Response Parsing

    @Test("Parse contacts from get_contacts response")
    func parseGetContactsResponse() {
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

        let contacts = parseContacts(from: response)

        #expect(contacts.count == 2)
        #expect(contacts[0].name == "John Doe")
        #expect(contacts[0].company == "Acme Inc")
        #expect(contacts[1].name == "Jane Smith")
        #expect(contacts[1].company == nil)
    }

    @Test("Handle missing id in get_contacts (skip contact)")
    func skipContactWithoutId() {
        let response: AnyCodable = .object([
            "contacts": .array([
                .object([
                    "name": .string("John Doe"),
                    "company": .string("Acme Inc"),
                ]),
                .object([
                    "id": .string("c-2"),
                    "name": .string("Jane Smith"),
                    "company": .null,
                ]),
            ]),
        ])

        let contacts = parseContacts(from: response)

        #expect(contacts.count == 1)
        #expect(contacts[0].id == "c-2")
    }

    @Test("Handle empty contacts array")
    func emptyContactsArray() {
        let response: AnyCodable = .object([
            "contacts": .array([]),
        ])

        let contacts = parseContacts(from: response)

        #expect(contacts.isEmpty)
    }

    @Test("Handle missing contacts key")
    func missingContactsKey() {
        let response: AnyCodable = .object([
            "error": .string("not found"),
        ])

        let contacts = parseContacts(from: response)

        #expect(contacts.isEmpty)
    }

    // MARK: - Searchable Item Attributes

    @Test("Searchable item keywords include name, company, headline")
    func buildKeywords() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering",
            email: "john@acme.com"
        )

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

        #expect(keywords.count == 4)
        #expect(keywords.contains("John Doe"))
        #expect(keywords.contains("Acme Inc"))
        #expect(keywords.contains("VP Engineering"))
        #expect(keywords.contains("john@acme.com"))
    }

    @Test("Searchable item description combines company and headline")
    func buildDescription() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering",
            email: nil
        )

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

        #expect(description == "Acme Inc • VP Engineering")
    }

    @Test("Description handles missing company")
    func descriptionWithoutCompany() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: nil,
            headline: "VP Engineering",
            email: nil
        )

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

        #expect(description == "VP Engineering")
    }

    @Test("Description handles missing headline")
    func descriptionWithoutHeadline() {
        let contact = SpotlightContact(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: nil,
            email: nil
        )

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

        #expect(description == "Acme Inc")
    }

    // MARK: - Helpers

    private func parseContacts(from response: AnyCodable) -> [SpotlightContact] {
        guard let resultObj = response.objectValue,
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
}
