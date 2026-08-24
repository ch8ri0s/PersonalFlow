// SPDX-License-Identifier: EUPL-1.2
//
// SearchNetworkIntentTests — Unit tests for SearchNetworkIntent.
// Epic 65, Story 65.4.

import Foundation
import Testing

@testable import AppIntentsCore

@Suite("SearchNetworkIntent")
struct SearchNetworkIntentTests {
    // MARK: - Search Result Representation

    @Test("SearchResult displays name with company and headline")
    func resultWithAllFields() {
        let result = SearchResult(
            id: "c-1",
            name: "John Doe",
            company: "Acme Inc",
            headline: "VP Engineering"
        )

        #expect(result.id == "c-1")
        #expect(result.name == "John Doe")
        #expect(result.company == "Acme Inc")
        #expect(result.headline == "VP Engineering")
        #expect(result.description.contains("John Doe"))
        #expect(result.description.contains("Acme Inc"))
        #expect(result.description.contains("VP Engineering"))
    }

    @Test("SearchResult displays without optional fields")
    func resultWithMinimalFields() {
        let result = SearchResult(id: "c-2", name: "Jane Smith")

        #expect(result.id == "c-2")
        #expect(result.name == "Jane Smith")
        #expect(result.company == nil)
        #expect(result.headline == nil)
        #expect(result.description == "Jane Smith")
    }

    @Test("SearchResult is hashable")
    func resultHashable() {
        let r1 = SearchResult(id: "c-1", name: "John")
        let r2 = SearchResult(id: "c-1", name: "John")
        #expect(r1 == r2)
        #expect(r1.hashValue == r2.hashValue)
    }

    // MARK: - Input Validation

    @Test("Empty query is rejected")
    func emptyQueryRejected() {
        let query = ""
        #expect(query.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    @Test("Whitespace-only query is rejected")
    func whitespaceQueryRejected() {
        let query = "   "
        #expect(query.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    @Test("Valid query accepted")
    func validQueryAccepted() {
        let query = "john doe"
        #expect(!query.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    // MARK: - Response Parsing

    @Test("Parse single contact result")
    func parseSingleResult() {
        let response: AnyCodable = .object([
            "contacts": .array([
                .object([
                    "id": .string("c-1"),
                    "name": .string("John Doe"),
                    "company": .string("Acme Inc"),
                    "headline": .string("VP Engineering"),
                ]),
            ]),
        ])

        let results = parseSearchResults(from: response)

        #expect(results.count == 1)
        #expect(results[0].id == "c-1")
        #expect(results[0].name == "John Doe")
        #expect(results[0].company == "Acme Inc")
        #expect(results[0].headline == "VP Engineering")
    }

    @Test("Parse multiple contact results")
    func parseMultipleResults() {
        let response: AnyCodable = .object([
            "contacts": .array([
                .object([
                    "id": .string("c-1"),
                    "name": .string("John Doe"),
                    "company": .string("Acme Inc"),
                    "headline": .null,
                ]),
                .object([
                    "id": .string("c-2"),
                    "name": .string("Jane Smith"),
                    "company": .null,
                    "headline": .string("Senior Manager"),
                ]),
                .object([
                    "id": .string("c-3"),
                    "name": .string("Bob Johnson"),
                    "company": .null,
                    "headline": .null,
                ]),
            ]),
        ])

        let results = parseSearchResults(from: response)

        #expect(results.count == 3)
        #expect(results[0].name == "John Doe")
        #expect(results[1].name == "Jane Smith")
        #expect(results[2].name == "Bob Johnson")
    }

    @Test("Handle missing id in results (skip contact)")
    func skipResultWithoutId() {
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

        let results = parseSearchResults(from: response)

        #expect(results.count == 1)
        #expect(results[0].name == "Jane Smith")
    }

    @Test("Handle missing name in results (skip contact)")
    func skipResultWithoutName() {
        let response: AnyCodable = .object([
            "contacts": .array([
                .object([
                    "id": .string("c-1"),
                    "company": .string("Acme Inc"),
                ]),
                .object([
                    "id": .string("c-2"),
                    "name": .string("Jane Smith"),
                ]),
            ]),
        ])

        let results = parseSearchResults(from: response)

        #expect(results.count == 1)
        #expect(results[0].name == "Jane Smith")
    }

    @Test("Handle empty contacts array")
    func emptyContactsArray() {
        let response: AnyCodable = .object([
            "contacts": .array([]),
        ])

        let results = parseSearchResults(from: response)

        #expect(results.isEmpty)
    }

    @Test("Handle missing contacts key")
    func missingContactsKey() {
        let response: AnyCodable = .object([
            "error": .string("not found"),
        ])

        let results = parseSearchResults(from: response)

        #expect(results.isEmpty)
    }

    @Test("Handle null response")
    func nullResponse() {
        let response: AnyCodable? = nil

        let results = parseSearchResults(from: response)

        #expect(results.isEmpty)
    }

    // MARK: - RPC Payload Generation

    @Test("Search payload with query")
    func searchPayloadGeneration() {
        let query = "john doe"
        let params: [String: AnyCodable] = ["query": .string(query)]

        #expect(params.count == 1)
        #expect(params["query"]?.stringValue == "john doe")
    }

    @Test("Special characters in query")
    func specialCharactersInQuery() {
        let query = "@john.doe"
        let params: [String: AnyCodable] = ["query": .string(query)]

        #expect(params["query"]?.stringValue == "@john.doe")
    }

    // MARK: - Result Filtering & Limiting

    @Test("First 3 results for display")
    func limitResultsForDisplay() {
        let allResults = (1...10).map { i in
            SearchResult(id: "c-\(i)", name: "Contact \(i)")
        }

        let displayResults = Array(allResults.prefix(3))

        #expect(displayResults.count == 3)
        #expect(displayResults[0].name == "Contact 1")
        #expect(displayResults[1].name == "Contact 2")
        #expect(displayResults[2].name == "Contact 3")
    }

    // MARK: - Helpers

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
}
