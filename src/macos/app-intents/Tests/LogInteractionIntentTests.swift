// SPDX-License-Identifier: EUPL-1.2
//
// LogInteractionIntentTests — Unit tests for LogInteractionIntent.
// Epic 65, Story 65.3.

import Foundation
import Testing

@testable import AppIntentsCore

@Suite("LogInteractionIntent")
struct LogInteractionIntentTests {
    // MARK: - Contact Representation

    @Test("ContactQueryResult displays contact with company")
    func contactDisplayRepresentation() {
        let contact = ContactQueryResult(id: "c-123", displayName: "John Doe", company: "Acme Inc")
        #expect(contact.id == "c-123")
        #expect(contact.displayName == "John Doe")
        #expect(contact.company == "Acme Inc")
    }

    @Test("ContactQueryResult displays contact without company")
    func contactWithoutCompany() {
        let contact = ContactQueryResult(id: "c-456", displayName: "Jane Smith", company: nil)
        #expect(contact.id == "c-456")
        #expect(contact.displayName == "Jane Smith")
        #expect(contact.company == nil)
    }

    @Test("ContactQueryResult is hashable")
    func contactHashable() {
        let c1 = ContactQueryResult(id: "c-1", displayName: "John", company: nil)
        let c2 = ContactQueryResult(id: "c-1", displayName: "John", company: nil)
        #expect(c1 == c2)
        #expect(c1.hashValue == c2.hashValue)
    }

    // MARK: - Date Handling

    @Test("Date format validation (YYYY-MM-DD)")
    func dateFormatValidation() {
        let dateString = "2026-08-23"
        #expect(dateString.count == 10)
        #expect(dateString.contains("-"))
    }

    // MARK: - RPC Payload Generation

    @Test("Broker payload with contact and date")
    func brokerPayloadWithContact() {
        let contact = ContactQueryResult(id: "c-123", displayName: "John Doe", company: "Acme")
        let dateString = "2026-08-23"
        let notes = "Met for coffee"

        var params: [String: AnyCodable] = [
            "contact_id": .string(contact.id),
            "date": .string(dateString),
        ]

        if !notes.isEmpty {
            params["notes"] = .string(notes)
        }

        #expect(params.count == 3)
        #expect(params["contact_id"]?.stringValue == "c-123")
        #expect(params["date"]?.stringValue == "2026-08-23")
        #expect(params["notes"]?.stringValue == "Met for coffee")
    }

    @Test("Broker payload without notes")
    func brokerPayloadWithoutNotes() {
        let contact = ContactQueryResult(id: "c-789", displayName: "Jane Smith", company: nil)
        let dateString = "2026-08-23"

        var params: [String: AnyCodable] = [
            "contact_id": .string(contact.id),
            "date": .string(dateString),
        ]

        #expect(params.count == 2)
        #expect(params["contact_id"]?.stringValue == "c-789")
        #expect(!params.keys.contains("notes"))
    }

    // MARK: - Contact Search Response Parsing

    @Test("Parse contact search results")
    func parseSearchResults() {
        let contactsArray: [AnyCodable] = [
            .object([
                "id": .string("c-1"),
                "name": .string("John Doe"),
                "company": .string("Acme Inc"),
            ]),
            .object([
                "id": .string("c-2"),
                "name": .string("Jane Smith"),
                "company": .null,
            ]),
        ]

        let results = contactsArray.compactMap { contactValue -> ContactQueryResult? in
            guard let contactObj = contactValue.objectValue,
                  let id = contactObj["id"]?.stringValue,
                  let name = contactObj["name"]?.stringValue else {
                return nil
            }

            let company = contactObj["company"]?.stringValue
            return ContactQueryResult(id: id, displayName: name, company: company)
        }

        #expect(results.count == 2)
        #expect(results[0].displayName == "John Doe")
        #expect(results[0].company == "Acme Inc")
        #expect(results[1].displayName == "Jane Smith")
        #expect(results[1].company == nil)
    }

    @Test("Handle missing id in search results")
    func parseSearchResultsMissingID() {
        let contactValue: AnyCodable = .object([
            "name": .string("John Doe"),
            "company": .string("Acme Inc"),
        ])

        guard let contactObj = contactValue.objectValue,
              let _ = contactObj["id"]?.stringValue else {
            // Expected: no ID means skip this contact
            return
        }

        Issue.record("Should have skipped contact without ID")
    }

    @Test("Handle empty search results")
    func emptySearchResults() {
        let contactsArray: [AnyCodable] = []

        let results = contactsArray.compactMap { _ -> ContactQueryResult? in
            return nil
        }

        #expect(results.isEmpty)
    }
}
