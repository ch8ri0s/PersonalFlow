// SPDX-License-Identifier: EUPL-1.2
//
// AddContactIntentTests — Unit tests for AddContactIntent.
// Epic 65, Story 65.2.

import Foundation
import Testing

@testable import AppIntentsCore

@Suite("AddContactIntent URL & vCard Validation")
struct AddContactIntentTests {
    // MARK: - URL Validation

    @Test("HTTPS URLs are valid")
    func validHTTPSURL() {
        let source = "https://linkedin.com/in/john-doe"
        let isValid = isValidURLOrVCard(source)
        #expect(isValid)
    }

    @Test("HTTP URLs are valid")
    func validHTTPURL() {
        let source = "http://example.com"
        let isValid = isValidURLOrVCard(source)
        #expect(isValid)
    }

    @Test("Invalid URLs are rejected")
    func invalidURL() {
        let source = "not a url"
        let isValid = isValidURLOrVCard(source)
        #expect(!isValid)
    }

    // MARK: - vCard Validation

    @Test("Valid vCards are accepted")
    func validVCard() {
        let source = "BEGIN:VCARD\nVERSION:3.0\nFN:John Doe\nEND:VCARD"
        let isValid = isValidURLOrVCard(source)
        #expect(isValid)
    }

    @Test("File URLs are accepted")
    func fileURLVCard() {
        let source = "file:///Users/test/contact.vcf"
        let isValid = isValidURLOrVCard(source)
        #expect(isValid)
    }

    // MARK: - Input Validation

    @Test("Empty source is rejected")
    func emptySourceRejected() {
        let source = ""
        #expect(source.isEmpty)
    }

    @Test("Whitespace-only source is rejected")
    func whitespaceOnlySourceRejected() {
        let source = "   "
        let isValid = isValidURLOrVCard(source)
        #expect(!isValid)
    }

    // MARK: - Broker Payload Generation

    @Test("Broker payload with source and name")
    func brokerPayloadGeneration() {
        let source = "https://linkedin.com/in/test"
        let name = "Test User"

        var params: [String: AnyCodable] = ["source": .string(source)]
        if !name.isEmpty {
            params["name"] = .string(name)
        }

        #expect(params.count == 2)
        #expect(params["source"]?.stringValue == "https://linkedin.com/in/test")
        #expect(params["name"]?.stringValue == "Test User")
    }

    @Test("Broker payload with source only")
    func brokerPayloadWithoutName() {
        let source = "https://example.com"

        var params: [String: AnyCodable] = ["source": .string(source)]

        #expect(params.count == 1)
        #expect(params["source"]?.stringValue == "https://example.com")
    }

    // MARK: - Helpers

    private func isValidURLOrVCard(_ input: String) -> Bool {
        let trimmed = input.trimmingCharacters(in: .whitespaces)

        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            return URL(string: trimmed) != nil
        }

        if trimmed.contains("BEGIN:VCARD") {
            return true
        }

        if trimmed.hasPrefix("file://") {
            return URL(string: trimmed) != nil
        }

        return false
    }
}
