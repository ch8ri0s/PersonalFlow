// SPDX-License-Identifier: EUPL-1.2
import Foundation

// MARK: - JSONValue

/// A fully typed JSON value.
///
/// The broker never inspects intent payloads — it forwards them to Electron
/// verbatim — but the contract forbids `Any` in interfaces, so params travel as
/// this closed enum instead of `[String: Any]`.
public enum JSONValue: Codable, Equatable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Double.self) {
            self = .number(value)
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else if let value = try? container.decode([JSONValue].self) {
            self = .array(value)
        } else if let value = try? container.decode([String: JSONValue].self) {
            self = .object(value)
        } else {
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Unsupported JSON value"
            )
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .null: try container.encodeNil()
        case let .bool(value): try container.encode(value)
        case let .number(value):
            // Round-trip integral numbers as integers so `{"id": 1}` does not
            // come back as `1.0` on the extension side.
            if value == value.rounded(), abs(value) < 9_007_199_254_740_992 {
                try container.encode(Int(value))
            } else {
                try container.encode(value)
            }
        case let .string(value): try container.encode(value)
        case let .array(value): try container.encode(value)
        case let .object(value): try container.encode(value)
        }
    }

    /// Convenience accessor for object members.
    public subscript(key: String) -> JSONValue? {
        guard case let .object(members) = self else { return nil }
        return members[key]
    }

    public var stringValue: String? {
        guard case let .string(value) = self else { return nil }
        return value
    }

    public var objectValue: [String: JSONValue]? {
        guard case let .object(value) = self else { return nil }
        return value
    }
}

// MARK: - Identifier

/// JSON-RPC request identifier — the multiplexing key on the single socket.
public enum JSONRPCID: Codable, Equatable, Hashable, Sendable {
    case number(Int)
    case string(String)

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let value = try? container.decode(Int.self) {
            self = .number(value)
        } else if let value = try? container.decode(Double.self) {
            guard value.isFinite else {
                throw DecodingError.dataCorruptedError(
                    in: container,
                    debugDescription: "JSON-RPC id must be a finite number (not NaN or Infinity)"
                )
            }
            self = .number(Int(value))
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else {
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "JSON-RPC id must be a string or a number"
            )
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case let .number(value): try container.encode(value)
        case let .string(value): try container.encode(value)
        }
    }

    public var displayValue: String {
        switch self {
        case let .number(value): return String(value)
        case let .string(value): return value
        }
    }
}

// MARK: - Errors

/// JSON-RPC 2.0 error codes used by the broker (mirrors
/// `specs/001-macos-extensions-phase1/contracts/rpc-schema.json`).
public enum JSONRPCErrorCode: Int, Sendable {
    case parseError = -32700
    case invalidRequest = -32600
    case methodNotFound = -32601
    case invalidParams = -32602
    case internalError = -32603
    /// Electron unavailable, queue full, transport failure, …
    case serverError = -32000
}

public struct JSONRPCError: Codable, Equatable, Sendable {
    public let code: Int
    public let message: String
    public let data: JSONValue?

    public init(code: Int, message: String, data: JSONValue? = nil) {
        self.code = code
        self.message = message
        self.data = data
    }

    public init(code: JSONRPCErrorCode, message: String, data: JSONValue? = nil) {
        self.init(code: code.rawValue, message: message, data: data)
    }

    public static let parseError = JSONRPCError(code: .parseError, message: "Parse error")
    public static let invalidRequest = JSONRPCError(
        code: .invalidRequest,
        message: "Invalid Request"
    )

    public static func methodNotFound(_ method: String) -> JSONRPCError {
        JSONRPCError(
            code: .methodNotFound,
            message: "Method not found",
            data: .object(["method": .string(method)])
        )
    }
}

// MARK: - Methods

/// Methods the broker accepts from extensions.
public enum BrokerMethod: String, CaseIterable, Codable, Sendable {
    case addContact = "add_contact"
    case logInteraction = "log_interaction"
    case searchNetwork = "search_network"
    case captureFromShare = "capture_from_share"
    case getContacts = "get_contacts"
    case ping

    /// `ping` is answered by the broker itself; everything else needs Electron.
    public var requiresElectron: Bool { self != .ping }
}

// MARK: - Request / Response

public struct JSONRPCRequest: Codable, Equatable, Sendable {
    public let jsonrpc: String
    public let method: String
    public let params: JSONValue?
    public let id: JSONRPCID?

    public init(
        jsonrpc: String = "2.0",
        method: String,
        params: JSONValue? = nil,
        id: JSONRPCID?
    ) {
        self.jsonrpc = jsonrpc
        self.method = method
        self.params = params
        self.id = id
    }

    /// `BrokerMethod` when the method name is one the broker knows.
    public var brokerMethod: BrokerMethod? { BrokerMethod(rawValue: method) }
}

public struct JSONRPCResponse: Codable, Equatable, Sendable {
    public let jsonrpc: String
    public let id: JSONRPCID?
    public let result: JSONValue?
    public let error: JSONRPCError?

    private init(id: JSONRPCID?, result: JSONValue?, error: JSONRPCError?) {
        self.jsonrpc = "2.0"
        self.id = id
        self.result = result
        self.error = error
    }

    public static func success(id: JSONRPCID?, result: JSONValue) -> JSONRPCResponse {
        JSONRPCResponse(id: id, result: result, error: nil)
    }

    public static func failure(id: JSONRPCID?, error: JSONRPCError) -> JSONRPCResponse {
        JSONRPCResponse(id: id, result: nil, error: error)
    }

    public var isError: Bool { error != nil }

    /// `null` id is required by the spec for parse errors, and Foundation's
    /// encoder drops `nil` optionals, so encode the null explicitly.
    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(jsonrpc, forKey: .jsonrpc)
        if let id {
            try container.encode(id, forKey: .id)
        } else {
            try container.encodeNil(forKey: .id)
        }
        try container.encodeIfPresent(result, forKey: .result)
        try container.encodeIfPresent(error, forKey: .error)
    }

    private enum CodingKeys: String, CodingKey {
        case jsonrpc, id, result, error
    }
}

// MARK: - Codec

/// Result of decoding one inbound frame.
public enum JSONRPCDecodeOutcome: Equatable {
    /// A well-formed request naming a method the broker implements.
    case request(JSONRPCRequest)
    /// Malformed frame — respond with `response` and keep the connection open.
    case rejected(JSONRPCResponse)
}

/// Frame codec. Framing is newline-delimited JSON: one JSON-RPC object per
/// line, which keeps multiplexing on a single socket trivially parseable from
/// Swift, Node, and `nc` alike.
public enum JSONRPCCodec {
    public static let frameDelimiter = UInt8(ascii: "\n")

    private static let decoder = JSONDecoder()

    private static func makeEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        // Deterministic output keeps the golden assertions in the tests stable.
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return encoder
    }

    /// Decodes one frame, classifying every malformed shape into the JSON-RPC
    /// error the contract prescribes.
    public static func decode(frame: Data) -> JSONRPCDecodeOutcome {
        guard let request = try? decoder.decode(JSONRPCRequest.self, from: frame) else {
            // Distinguish "not JSON at all" (-32700) from "JSON but not a
            // JSON-RPC request" (-32600). The id, when recoverable, is echoed
            // so the caller can match the failure to its request.
            guard (try? decoder.decode(JSONValue.self, from: frame)) != nil else {
                return .rejected(.failure(id: nil, error: .parseError))
            }
            let recoveredID = (try? decoder.decode(PartialID.self, from: frame))?.id
            return .rejected(.failure(id: recoveredID, error: .invalidRequest))
        }

        guard request.jsonrpc == "2.0" else {
            return .rejected(
                .failure(
                    id: request.id,
                    error: JSONRPCError(
                        code: .invalidRequest,
                        message: "Invalid Request",
                        data: .object(["reason": .string("jsonrpc must be \"2.0\"")])
                    )
                )
            )
        }

        // The contract requires an id on every request; a missing id would
        // leave the response unroutable on the multiplexed socket.
        guard request.id != nil else {
            return .rejected(
                .failure(
                    id: nil,
                    error: JSONRPCError(
                        code: .invalidRequest,
                        message: "Invalid Request",
                        data: .object(["reason": .string("missing request id")])
                    )
                )
            )
        }

        guard request.brokerMethod != nil else {
            return .rejected(.failure(id: request.id, error: .methodNotFound(request.method)))
        }

        return .request(request)
    }

    public static func encode(_ response: JSONRPCResponse) throws -> Data {
        try makeEncoder().encode(response)
    }

    public static func encode(_ request: JSONRPCRequest) throws -> Data {
        try makeEncoder().encode(request)
    }

    /// Encodes a response as a newline-terminated frame ready for the socket.
    public static func frame(_ response: JSONRPCResponse) -> Data {
        var data = (try? encode(response)) ?? Data(#"{"jsonrpc":"2.0","id":null,"error":{"code":-32603,"message":"Internal error"}}"#.utf8)
        data.append(frameDelimiter)
        return data
    }

    public static func frame(_ request: JSONRPCRequest) throws -> Data {
        var data = try encode(request)
        data.append(frameDelimiter)
        return data
    }

    public static func decodeResponse(frame: Data) -> JSONRPCResponse? {
        try? decoder.decode(JSONRPCResponse.self, from: frame)
    }

    /// Best-effort id recovery from an otherwise invalid request envelope.
    private struct PartialID: Decodable {
        let id: JSONRPCID?
    }
}

// MARK: - Frame buffer

/// Accumulates bytes off a socket and yields complete newline-delimited frames.
///
/// Extensions may write a request in several `write(2)` calls, or pipeline
/// several requests into one; both are normal on a stream socket.
public struct FrameBuffer {
    private var buffer = Data()
    private let maxFrameBytes: Int

    /// Guards against an extension streaming an unbounded line into a broker
    /// that is supposed to hold nothing but an ephemeral queue.
    public init(maxFrameBytes: Int = 1 << 20) {
        self.maxFrameBytes = maxFrameBytes
    }

    public var isOverflowed: Bool { buffer.count > maxFrameBytes }

    /// Appends bytes. Returns `false` when the buffer would exceed `maxFrameBytes`
    /// (caller should reject and disconnect). Complete frames already buffered
    /// remain available via `nextFrame()` before the overflow check.
    @discardableResult
    public mutating func append(_ data: Data) -> Bool {
        if buffer.count + data.count > maxFrameBytes {
            // Still accept bytes that complete the current frame budget only if
            // we are already over — mark overflow without growing unboundedly.
            if buffer.count <= maxFrameBytes {
                let room = max(0, maxFrameBytes + 1 - buffer.count)
                if room > 0 {
                    buffer.append(data.prefix(room))
                }
            }
            return false
        }
        buffer.append(data)
        return true
    }

    /// Pops the next complete frame, if one is buffered. Empty lines are
    /// skipped (a bare newline is not a parse error).
    public mutating func nextFrame() -> Data? {
        while let index = buffer.firstIndex(of: JSONRPCCodec.frameDelimiter) {
            let frame = buffer.subdata(in: buffer.startIndex..<index)
            buffer.removeSubrange(buffer.startIndex...index)
            let trimmed = frame.trimmingTrailingCarriageReturn()
            if !trimmed.isEmpty {
                return trimmed
            }
        }
        return nil
    }

    /// Remaining unterminated bytes — treated as a final frame on EOF so a
    /// client that closes without a trailing newline is still served.
    public mutating func flush() -> Data? {
        let remaining = buffer.trimmingTrailingCarriageReturn()
        buffer.removeAll(keepingCapacity: false)
        return remaining.isEmpty ? nil : remaining
    }
}

extension Data {
    fileprivate func trimmingTrailingCarriageReturn() -> Data {
        var copy = self
        while let last = copy.last, last == UInt8(ascii: "\r") || last == UInt8(ascii: " ") {
            copy.removeLast()
        }
        return copy
    }
}
