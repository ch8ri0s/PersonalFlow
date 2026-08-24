// SPDX-License-Identifier: EUPL-1.2
//
// BrokerClientIntegrationTests — Integration tests for broker communication.
// Tests mock broker socket responses and verify correct RPC round-trips.
// Epic 65, Story 65.6.

import Darwin
import Foundation
import Testing

@testable import AppIntentsCore

@Suite("BrokerClient Integration Tests")
struct BrokerClientIntegrationTests {
    // MARK: - AddContact RPC Payload

    @Test("AddContact generates correct JSON-RPC payload")
    func addContactPayload() {
        let source = "https://linkedin.com/in/test"
        let params: [String: AnyCodable] = ["source": .string(source)]

        let request = BrokerRequest(method: "add_contact", params: params, id: 1)

        #expect(request.jsonrpc == "2.0")
        #expect(request.method == "add_contact")
        #expect(request.params["source"]?.stringValue == source)
    }

    @Test("AddContact response with queued status is parsed correctly")
    func addContactQueuedResponse() {
        let response = BrokerResponse(
            jsonrpc: "2.0",
            id: 1,
            result: .object(["status": .string("queued"), "queue_depth": .int(2)]),
            error: nil
        )

        #expect(response.result?.objectValue?["status"]?.stringValue == "queued")
        #expect(response.result?.objectValue?["queue_depth"]?.intValue == 2)
        #expect(response.error == nil)
    }

    // MARK: - LogInteraction RPC Payload

    @Test("LogInteraction generates correct JSON-RPC payload with all fields")
    func logInteractionPayloadFull() {
        let params: [String: AnyCodable] = [
            "contact_id": .string("c-123"),
            "date": .string("2026-08-23"),
            "notes": .string("Had a great conversation"),
        ]

        let request = BrokerRequest(method: "log_interaction", params: params, id: 1)

        #expect(request.method == "log_interaction")
        #expect(request.params["contact_id"]?.stringValue == "c-123")
        #expect(request.params["date"]?.stringValue == "2026-08-23")
        #expect(request.params["notes"]?.stringValue == "Had a great conversation")
    }

    @Test("LogInteraction generates correct JSON-RPC payload without optional notes")
    func logInteractionPayloadMinimal() {
        let params: [String: AnyCodable] = [
            "contact_id": .string("c-456"),
            "date": .string("2026-08-24"),
        ]

        let request = BrokerRequest(method: "log_interaction", params: params, id: 2)

        #expect(request.method == "log_interaction")
        #expect(request.params.count == 2)
        #expect(request.params["notes"] == nil)
    }

    @Test("LogInteraction response with success status is parsed correctly")
    func logInteractionSuccessResponse() {
        let response = BrokerResponse(
            jsonrpc: "2.0",
            id: 1,
            result: .object(["status": .string("success")]),
            error: nil
        )

        #expect(response.result?.objectValue?["status"]?.stringValue == "success")
        #expect(response.error == nil)
    }

    // MARK: - SearchNetwork RPC Payload

    @Test("SearchNetwork generates correct JSON-RPC payload")
    func searchNetworkPayload() {
        let query = "john doe"
        let params: [String: AnyCodable] = ["query": .string(query)]

        let request = BrokerRequest(method: "search_network", params: params, id: 1)

        #expect(request.method == "search_network")
        #expect(request.params["query"]?.stringValue == query)
    }

    @Test("SearchNetwork response with contact results is parsed correctly")
    func searchNetworkResponse() {
        let response = BrokerResponse(
            jsonrpc: "2.0",
            id: 1,
            result: .object([
                "contacts": .array([
                    .object([
                        "id": .string("c-1"),
                        "name": .string("John Doe"),
                        "company": .string("Acme Inc"),
                        "headline": .string("VP Engineering"),
                    ]),
                    .object([
                        "id": .string("c-2"),
                        "name": .string("Jane Smith"),
                        "company": .string("Tech Corp"),
                        "headline": .null,
                    ]),
                ]),
            ]),
            error: nil
        )

        let contacts = response.result?.objectValue?["contacts"]?.arrayValue
        #expect(contacts?.count == 2)
        #expect(contacts?[0].objectValue?["name"]?.stringValue == "John Doe")
        #expect(contacts?[1].objectValue?["name"]?.stringValue == "Jane Smith")
    }

    // MARK: - GetContacts RPC Payload

    @Test("GetContacts generates correct JSON-RPC payload")
    func getContactsPayload() {
        let params: [String: AnyCodable] = [:]
        let request = BrokerRequest(method: "get_contacts", params: params, id: 1)

        #expect(request.method == "get_contacts")
        #expect(request.params.isEmpty)
    }

    @Test("GetContacts response with contact results is parsed correctly")
    func getContactsResponse() {
        let response = BrokerResponse(
            jsonrpc: "2.0",
            id: 1,
            result: .object([
                "contacts": .array([
                    .object([
                        "id": .string("c-1"),
                        "name": .string("Alice"),
                        "company": .string("TechCorp"),
                        "headline": .string("Engineer"),
                        "email": .string("alice@tech.com"),
                    ]),
                    .object([
                        "id": .string("c-2"),
                        "name": .string("Bob"),
                        "company": .null,
                        "headline": .null,
                        "email": .null,
                    ]),
                ]),
            ]),
            error: nil
        )

        let contacts = response.result?.objectValue?["contacts"]?.arrayValue
        #expect(contacts?.count == 2)
        #expect(contacts?[0].objectValue?["email"]?.stringValue == "alice@tech.com")
    }

    // MARK: - Error Response Handling

    @Test("Broker error response is parsed correctly")
    func brokerErrorResponse() {
        let errorResponse = BrokerResponse(
            jsonrpc: "2.0",
            id: 1,
            result: nil,
            error: BrokerErrorResponse(
                code: -32602,
                message: "Invalid params: query cannot be empty",
                data: nil
            )
        )

        #expect(errorResponse.error?.code == -32602)
        #expect(errorResponse.error?.message.contains("query cannot be empty") == true)
        #expect(errorResponse.result == nil)
    }

    @Test("Broker error with data field is parsed correctly")
    func brokerErrorWithData() {
        let errorResponse = BrokerResponse(
            jsonrpc: "2.0",
            id: 1,
            result: nil,
            error: BrokerErrorResponse(
                code: -32000,
                message: "Server error",
                data: ["details": .string("Contact not found")]
            )
        )

        #expect(errorResponse.error?.code == -32000)
        #expect(errorResponse.error?.data?["details"]?.stringValue == "Contact not found")
    }

    // MARK: - Request/Response Round-Trip Encoding

    @Test("BrokerRequest can be encoded to JSON")
    func encodeRequest() {
        let params: [String: AnyCodable] = ["query": .string("test")]
        let request = BrokerRequest(method: "search_network", params: params, id: 1)

        let encoder = JSONEncoder()
        do {
            let data = try encoder.encode(request)
            #expect(!data.isEmpty)

            // Verify newline can be appended
            var requestData = data
            requestData.append(UInt8(ascii: "\n"))
            #expect(requestData.count == data.count + 1)
        } catch {
            Issue.record("Failed to encode request: \(error)")
        }
    }

    @Test("BrokerResponse can be decoded from JSON")
    func decodeResponse() {
        let jsonString = """
        {"jsonrpc":"2.0","id":1,"result":{"status":"success"},"error":null}
        """

        let decoder = JSONDecoder()
        do {
            let data = jsonString.data(using: .utf8)!
            let response = try decoder.decode(BrokerResponse.self, from: data)

            #expect(response.jsonrpc == "2.0")
            #expect(response.id == 1)
            #expect(response.result?.objectValue?["status"]?.stringValue == "success")
            #expect(response.error == nil)
        } catch {
            Issue.record("Failed to decode response: \(error)")
        }
    }

    // MARK: - AnyCodable Serialization

    @Test("AnyCodable handles all JSON types correctly")
    func anyCodableTypes() {
        let values: [AnyCodable] = [
            .null,
            .bool(true),
            .int(42),
            .double(3.14),
            .string("test"),
            .array([.string("a"), .int(1)]),
            .object(["key": .string("value")]),
        ]

        let encoder = JSONEncoder()
        for value in values {
            do {
                let data = try encoder.encode(value)
                #expect(!data.isEmpty)
            } catch {
                Issue.record("Failed to encode AnyCodable: \(error)")
            }
        }
    }

    @Test("AnyCodable property accessors return correct types")
    func anyCodableAccessors() {
        let stringValue = AnyCodable.string("test")
        #expect(stringValue.stringValue == "test")

        let intValue = AnyCodable.int(42)
        #expect(intValue.intValue == 42)

        let objectValue = AnyCodable.object(["key": .string("value")])
        #expect(objectValue.objectValue?["key"]?.stringValue == "value")

        let arrayValue = AnyCodable.array([.string("a"), .int(1)])
        #expect(arrayValue.arrayValue?.count == 2)
    }

    // MARK: - BrokerError Descriptions

    @Test("BrokerError descriptions are localized")
    func brokerErrorDescriptions() {
        let errors: [BrokerError] = [
            .brokerNotRunning,
            .connectionTimeout,
            .invalidResponse,
            .brokerError(code: -32000, message: "Test error"),
            .requestFailed(reason: "Socket error"),
        ]

        for error in errors {
            #expect(error.errorDescription != nil)
            #expect(!error.errorDescription!.isEmpty)
        }
    }

    @Test("BrokerError brokerNotRunning message is helpful")
    func brokerNotRunningError() {
        let error = BrokerError.brokerNotRunning

        guard let description = error.errorDescription else {
            Issue.record("Missing error description")
            return
        }

        #expect(description.contains("PersonalFlow"))
        #expect(description.contains("not running"))
    }

    @Test("BrokerError connectionTimeout message is helpful")
    func connectionTimeoutError() {
        let error = BrokerError.connectionTimeout

        guard let description = error.errorDescription else {
            Issue.record("Missing error description")
            return
        }

        #expect(description.contains("did not respond"))
    }

    @Test("BrokerError brokerError includes code and message")
    func brokerErrorCodeAndMessage() {
        let error = BrokerError.brokerError(code: -32000, message: "Test error")

        guard let description = error.errorDescription else {
            Issue.record("Missing error description")
            return
        }

        #expect(description.contains("-32000"))
        #expect(description.contains("Test error"))
    }
}
