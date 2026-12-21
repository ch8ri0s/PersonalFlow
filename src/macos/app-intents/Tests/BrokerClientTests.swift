// SPDX-License-Identifier: EUPL-1.2
//
// BrokerClientTests — Unit tests for broker JSON-RPC communication.
// Epic 65: Test coverage for App Intents.

import Testing

@testable import AppIntentsCore

@Suite("BrokerClient")
struct BrokerClientTests {
    @Test("broker not running error on missing socket")
    func brokerNotRunning() async {
        let brokerClient = BrokerClient(socketPath: "/tmp/test-personalflow-nonexistent.sock")

        do {
            _ = try await brokerClient.call(method: "ping", params: [:])
            Issue.record("Expected brokerNotRunning error")
        } catch let error as BrokerError {
            if case .brokerNotRunning = error {
                // Expected
            } else {
                Issue.record("Expected brokerNotRunning, got \(error)")
            }
        } catch {
            Issue.record("Expected BrokerError, got \(error)")
        }
    }

    // TODO: Add tests for:
    // - Successful JSON-RPC calls (requires mock broker socket)
    // - Timeout handling
    // - Invalid response handling
    // - Broker error responses
}
