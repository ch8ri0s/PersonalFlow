// SPDX-License-Identifier: EUPL-1.2
//
// BrokerClientTests — Unit tests for broker JSON-RPC communication.
// Epic 65: Test coverage for App Intents.

import XCTest

@testable import AppIntentsCore

final class BrokerClientTests: XCTestCase {
    var brokerClient: BrokerClient!

    override func setUp() {
        super.setUp()
        // TODO: Set up test broker socket path
        brokerClient = BrokerClient(socketPath: "/tmp/test-personalflow.sock")
    }

    override func tearDown() {
        brokerClient = nil
        super.tearDown()
    }

    func testBrokerNotRunning() async {
        // Given: broker is not running
        // When: we try to call the broker
        // Then: we should get a brokerNotRunning error
        do {
            _ = try await brokerClient.call(method: "ping", params: [:])
            XCTFail("Expected brokerNotRunning error")
        } catch let error as BrokerError {
            if case .brokerNotRunning = error {
                // Expected
            } else {
                XCTFail("Expected brokerNotRunning, got \(error)")
            }
        } catch {
            XCTFail("Expected BrokerError, got \(error)")
        }
    }

    // TODO: Add tests for:
    // - Successful JSON-RPC calls
    // - Timeout handling
    // - Invalid response handling
    // - Broker error responses
}
