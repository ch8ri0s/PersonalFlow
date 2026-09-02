// SPDX-License-Identifier: EUPL-1.2
//
// BrokerClient — JSON-RPC client for personalFlowBroker communication.
// Epic 65: App Intents communication layer.

import Darwin
import Foundation

/// Errors that can occur during broker communication.
public enum BrokerError: LocalizedError {
    case brokerNotRunning
    case connectionTimeout
    case invalidResponse
    case brokerError(code: Int, message: String)
    case requestFailed(reason: String)

    public var errorDescription: String? {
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
public struct BrokerRequest: Codable {
    public let jsonrpc: String
    public let method: String
    public let params: [String: AnyCodable]
    public let id: Int

    public init(method: String, params: [String: AnyCodable], id: Int) {
        self.jsonrpc = "2.0"
        self.method = method
        self.params = params
        self.id = id
    }
}

/// JSON-RPC response from broker.
public struct BrokerResponse: Codable {
    public let jsonrpc: String
    public let id: Int
    public let result: AnyCodable?
    public let error: BrokerErrorResponse?
}

public struct BrokerErrorResponse: Codable {
    public let code: Int
    public let message: String
    public let data: [String: AnyCodable]?
}

/// Type-erased Codable wrapper for JSON values.
public enum AnyCodable: Codable, Equatable, Sendable {
    case null
    case bool(Bool)
    case int(Int)
    case double(Double)
    case string(String)
    case array([AnyCodable])
    case object([String: AnyCodable])

    public init(from decoder: Decoder) throws {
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

    public func encode(to encoder: Encoder) throws {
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

    public var stringValue: String? {
        if case let .string(value) = self {
            return value
        }
        return nil
    }

    public var intValue: Int? {
        if case let .int(value) = self {
            return value
        }
        return nil
    }

    public var objectValue: [String: AnyCodable]? {
        if case let .object(value) = self {
            return value
        }
        return nil
    }

    public var arrayValue: [AnyCodable]? {
        if case let .array(value) = self {
            return value
        }
        return nil
    }
}

/// Client for communicating with personalFlowBroker.
public final class BrokerClient: Sendable {
    private let socketPath: String
    private let requestTimeout: TimeInterval = 5.0

    public init(socketPath: String) {
        self.socketPath = socketPath
    }

    /// Send a JSON-RPC request to the broker and return the response.
    public func call(method: String, params: [String: AnyCodable]) async throws -> AnyCodable? {
        let requestId = Int.random(in: 1...1_000_000)
        let request = BrokerRequest(method: method, params: params, id: requestId)

        // Check if broker socket exists
        guard FileManager.default.fileExists(atPath: socketPath) else {
            throw BrokerError.brokerNotRunning
        }

        do {
            // Connect to broker socket and send request
            let socketFD = try createAndConnectSocket()
            defer { close(socketFD) }

            // Send JSON-RPC request
            let encoder = JSONEncoder()
            var requestData = try encoder.encode(request)
            requestData.append(UInt8(ascii: "\n"))

            let bytesWritten = requestData.withUnsafeBytes { buffer in
                write(socketFD, buffer.baseAddress, buffer.count)
            }

            guard bytesWritten == requestData.count else {
                throw BrokerError.requestFailed(reason: "Failed to write to socket")
            }

            // Read response
            let response = try readResponse(from: socketFD)
            return response.result
        } catch let error as BrokerError {
            throw error
        } catch {
            throw BrokerError.requestFailed(reason: error.localizedDescription)
        }
    }

    private func createAndConnectSocket() throws -> Int32 {
        let socketFD = socket(AF_UNIX, SOCK_STREAM, 0)
        guard socketFD >= 0 else {
            throw BrokerError.requestFailed(reason: "Socket creation failed")
        }

        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)

        let pathCString = socketPath.utf8CString
        guard pathCString.count <= MemoryLayout.size(ofValue: addr.sun_path) else {
            close(socketFD)
            throw BrokerError.requestFailed(reason: "Socket path too long")
        }

        // Copy path to address structure
        _ = pathCString.withUnsafeBytes { pathPtr in
            withUnsafeMutableBytes(of: &addr.sun_path) { addrPtr in
                memcpy(addrPtr.baseAddress, pathPtr.baseAddress, pathCString.count - 1)
            }
        }

        // Connect
        let result = withUnsafePointer(to: &addr) { ptr in
            connect(socketFD, UnsafeRawPointer(ptr).assumingMemoryBound(to: sockaddr.self), socklen_t(MemoryLayout<sockaddr_un>.size))
        }

        guard result == 0 else {
            close(socketFD)
            throw BrokerError.brokerNotRunning
        }

        return socketFD
    }

    private func readResponse(from socketFD: Int32) throws -> BrokerResponse {
        let decoder = JSONDecoder()
        var buffer = Data()
        let deadline = Date().addingTimeInterval(requestTimeout)

        while Date() < deadline {
            var chunk = [UInt8](repeating: 0, count: 4096)
            let bytesRead = read(socketFD, &chunk, chunk.count)

            guard bytesRead >= 0 else {
                throw BrokerError.connectionTimeout
            }

            if bytesRead == 0 {
                continue // No data yet
            }

            buffer.append(chunk, count: bytesRead)

            // Look for newline-delimited JSON
            if let newlineIndex = buffer.firstIndex(of: UInt8(ascii: "\n")) {
                let jsonData = buffer.subdata(in: 0..<newlineIndex)
                do {
                    let response = try decoder.decode(BrokerResponse.self, from: jsonData)
                    return response
                } catch {
                    throw BrokerError.invalidResponse
                }
            }
        }

        throw BrokerError.connectionTimeout
    }
}
