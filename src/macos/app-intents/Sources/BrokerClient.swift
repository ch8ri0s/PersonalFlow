// SPDX-License-Identifier: EUPL-1.2
//
// BrokerClient — JSON-RPC client for personalFlowBroker communication.
// Epic 65: App Intents communication layer.

import Foundation

/// Errors that can occur during broker communication.
enum BrokerError: LocalizedError {
    case brokerNotRunning
    case connectionTimeout
    case invalidResponse
    case brokerError(code: Int, message: String)
    case requestFailed(reason: String)

    var errorDescription: String? {
        switch self {
        case .brokerNotRunning:
            return "PersonalFlow is not running. Your intent will be processed when it launches."
        case .connectionTimeout:
            return "PersonalFlow did not respond in time. Please try again."
        case .invalidResponse:
            return "PersonalFlow returned an unexpected response."
        case .brokerError(let code, let message):
            return "PersonalFlow error (\(code)): \(message)"
        case .requestFailed(let reason):
            return "Request failed: \(reason)"
        }
    }
}

/// JSON-RPC request to broker.
struct BrokerRequest: Codable {
    let jsonrpc: String = "2.0"
    let method: String
    let params: [String: AnyCodable]
    let id: Int
}

/// JSON-RPC response from broker.
struct BrokerResponse: Codable {
    let jsonrpc: String
    let id: Int
    let result: AnyCodable?
    let error: BrokerErrorResponse?
}

struct BrokerErrorResponse: Codable {
    let code: Int
    let message: String
    let data: [String: AnyCodable]?
}

/// Type-erased Codable wrapper for JSON values.
enum AnyCodable: Codable {
    case null
    case bool(Bool)
    case int(Int)
    case double(Double)
    case string(String)
    case array([AnyCodable])
    case object([String: AnyCodable])

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()

        if container.decodeNil() {
            self = .null
        } else if let bool = try? container.decode(Bool.self) {
            self = .bool(bool)
        } else if let int = try? container.decode(Int.self) {
            self = .int(int)
        } else if let double = try? container.decode(Double.self) {
            self = .double(double)
        } else if let string = try? container.decode(String.self) {
            self = .string(string)
        } else if let array = try? container.decode([AnyCodable].self) {
            self = .array(array)
        } else if let object = try? container.decode([String: AnyCodable].self) {
            self = .object(object)
        } else {
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Cannot decode AnyCodable"
            )
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()

        switch self {
        case .null:
            try container.encodeNil()
        case .bool(let bool):
            try container.encode(bool)
        case .int(let int):
            try container.encode(int)
        case .double(let double):
            try container.encode(double)
        case .string(let string):
            try container.encode(string)
        case .array(let array):
            try container.encode(array)
        case .object(let object):
            try container.encode(object)
        }
    }
}

/// Client for communicating with personalFlowBroker.
public class BrokerClient {
    private let socketPath: String
    private let requestTimeout: TimeInterval = 5.0

    public init(socketPath: String) {
        self.socketPath = socketPath
    }

    /// Send a JSON-RPC request to the broker and return the response.
    public func call(method: String, params: [String: AnyCodable]) async throws -> AnyCodable? {
        let requestId = Int.random(in: 1...1_000_000)
        let request = BrokerRequest(method: method, params: params, id: requestId)

        // TODO: Implement actual Unix socket communication
        // This is a placeholder for the real implementation
        throw BrokerError.brokerNotRunning
    }
}
