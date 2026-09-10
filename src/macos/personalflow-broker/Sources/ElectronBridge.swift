// SPDX-License-Identifier: EUPL-1.2
import AppKit
import Darwin
import Foundation
import ServiceManagement

// MARK: - Electron envelope

/// The single channel Electron exposes to the broker.
///
/// Extensions speak the six-method contract (`add_contact`, `log_interaction`,
/// …); Electron sees one flat channel carrying `intent_type` + `payload`, per
/// `specs/001-macos-extensions-phase1/spec.md` ("keep IPC payloads flat,
/// transform in Electron"). Wrapping here — rather than adding an Electron
/// handler per intent — is what keeps the Electron surface at one channel.
public enum ElectronEnvelope {
    public static let method = "kg:extension-intent"

    public static func wrap(_ request: JSONRPCRequest) -> JSONRPCRequest {
        var params: [String: JSONValue] = [
            "intent_type": .string(request.method),
            "payload": request.params ?? .object([:]),
        ]
        // Extensions may put provenance on the outer params; forward it so
        // Electron's envelope schema can record `source_app` on observations.
        if let app = request.params?.objectValue?["source_app"] {
            params["source_app"] = app
        }
        return JSONRPCRequest(
            method: method,
            params: .object(params),
            id: request.id
        )
    }
}

// MARK: - Transport

public enum ElectronTransportError: Error, Equatable, CustomStringConvertible {
    /// Nothing is listening on the Electron socket (app closed).
    case unreachable(path: String, errno: Int32)
    /// Electron accepted the frame but did not answer inside the deadline.
    case timedOut(seconds: TimeInterval)
    /// Socket died mid-exchange (Electron crashed).
    case connectionLost(reason: String)
    /// Electron answered with something that is not a JSON-RPC response.
    case malformedResponse

    public var description: String {
        switch self {
        case let .unreachable(path, code):
            return "Electron socket '\(path)' unreachable (errno \(code))"
        case let .timedOut(seconds):
            return "Electron did not respond within \(seconds)s"
        case let .connectionLost(reason):
            return "Electron connection lost: \(reason)"
        case .malformedResponse:
            return "Electron returned a malformed JSON-RPC response"
        }
    }
}

/// One request/response exchange with the Electron main process.
///
/// Abstracted so the queue/timeout logic can be unit tested without a live
/// Electron; `UnixSocketElectronTransport` is the production implementation.
public protocol ElectronTransport: AnyObject {
    /// Cheap liveness probe — used to decide "queue" vs "forward" before
    /// paying for a full exchange.
    func isReachable() -> Bool
    /// Sends one JSON-RPC request and waits for the matching response.
    func exchange(_ request: JSONRPCRequest, timeout: TimeInterval) throws -> JSONRPCResponse
}

/// Something that can bring the Electron main process back up.
public protocol ElectronWakeup: AnyObject {
    /// Returns `true` when a wakeup was actually attempted (false when
    /// throttled or unsupported).
    @discardableResult
    func wake() -> Bool
}

// MARK: - Unix socket transport

/// Connects to the Electron main process over the second Unix socket in the
/// App Group container (`.sock`).
///
/// Deliberately one short-lived connection per exchange: the broker holds no
/// state, and a per-request connection means a crashed Electron can never
/// leave the broker wedged on a half-open socket.
public final class UnixSocketElectronTransport: ElectronTransport {
    private let socketPath: String
    private let logger: BrokerLogger

    public init(socketPath: String, logger: BrokerLogger = .shared) {
        self.socketPath = socketPath
        self.logger = logger
    }

    public func isReachable() -> Bool {
        guard FileManager.default.fileExists(atPath: socketPath) else { return false }
        guard let descriptor = try? connect(timeout: 1) else { return false }
        Darwin.close(descriptor)
        return true
    }

    public func exchange(_ request: JSONRPCRequest, timeout: TimeInterval) throws
        -> JSONRPCResponse
    {
        let descriptor = try connect(timeout: timeout)
        defer { Darwin.close(descriptor) }

        guard let frame = try? JSONRPCCodec.frame(request) else {
            throw ElectronTransportError.malformedResponse
        }
        try writeAll(descriptor: descriptor, data: frame)

        var buffer = FrameBuffer()
        let deadline = Date().addingTimeInterval(timeout)
        var chunk = [UInt8](repeating: 0, count: 4096)

        while Date() < deadline {
            let read = chunk.withUnsafeMutableBytes { pointer in
                Darwin.recv(descriptor, pointer.baseAddress, pointer.count, 0)
            }
            if read > 0 {
                buffer.append(Data(chunk[0..<read]))
                if let frame = buffer.nextFrame() {
                    guard let response = JSONRPCCodec.decodeResponse(frame: frame) else {
                        throw ElectronTransportError.malformedResponse
                    }
                    return response
                }
                continue
            }
            if read == 0 {
                // EOF — Electron closed without answering.
                if let tail = buffer.flush(),
                    let response = JSONRPCCodec.decodeResponse(frame: tail)
                {
                    return response
                }
                throw ElectronTransportError.connectionLost(reason: "closed before responding")
            }
            let code = errno
            if code == EAGAIN || code == EWOULDBLOCK || code == EINTR {
                // SO_RCVTIMEO expired for this slice; loop until the deadline.
                continue
            }
            throw ElectronTransportError.connectionLost(reason: String(cString: strerror(code)))
        }
        throw ElectronTransportError.timedOut(seconds: timeout)
    }

    private func connect(timeout: TimeInterval) throws -> Int32 {
        let descriptor = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard descriptor >= 0 else {
            throw ElectronTransportError.unreachable(path: socketPath, errno: errno)
        }

        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        guard UnixSocketAddress.fill(&address, with: socketPath) else {
            Darwin.close(descriptor)
            throw ElectronTransportError.unreachable(path: socketPath, errno: ENAMETOOLONG)
        }

        let size = socklen_t(MemoryLayout<sockaddr_un>.size)
        let status = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockaddrPointer in
                Darwin.connect(descriptor, sockaddrPointer, size)
            }
        }
        guard status == 0 else {
            let code = errno
            Darwin.close(descriptor)
            throw ElectronTransportError.unreachable(path: socketPath, errno: code)
        }

        // Slice the read timeout so `recv` returns periodically and the caller
        // can enforce the wall-clock deadline itself.
        var slice = timeval(tv_sec: 0, tv_usec: 250_000)
        setsockopt(descriptor, SOL_SOCKET, SO_RCVTIMEO, &slice, socklen_t(MemoryLayout<timeval>.size))
        var sendSlice = timeval(tv_sec: Int(max(1, timeout)), tv_usec: 0)
        setsockopt(
            descriptor,
            SOL_SOCKET,
            SO_SNDTIMEO,
            &sendSlice,
            socklen_t(MemoryLayout<timeval>.size)
        )
        return descriptor
    }

    private func writeAll(descriptor: Int32, data: Data) throws {
        var offset = 0
        try data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return }
            while offset < raw.count {
                let written = Darwin.send(descriptor, base + offset, raw.count - offset, 0)
                if written > 0 {
                    offset += written
                    continue
                }
                let code = errno
                if code == EINTR { continue }
                throw ElectronTransportError.connectionLost(
                    reason: String(cString: strerror(code))
                )
            }
        }
    }
}

/// Launches the PersonalFLOW app so queued intents reach a live Electron main
/// process. Prefer `SMAppService` / `NSWorkspace` over shelling to `/usr/bin/open`
/// (Story 64.8 / FR5).
public final class OpenApplicationWakeup: ElectronWakeup {
    private let bundleIdentifier: String
    private let minimumInterval: TimeInterval
    private let launch: (String) -> Bool
    private let lock = NSLock()
    private var lastAttempt: Date?
    private let logger: BrokerLogger

    public init(
        bundleIdentifier: String = "com.personalflow.crm",
        minimumInterval: TimeInterval = 10,
        logger: BrokerLogger = .shared,
        launch: ((String) -> Bool)? = nil
    ) {
        self.bundleIdentifier = bundleIdentifier
        self.minimumInterval = minimumInterval
        self.logger = logger
        self.launch = launch ?? OpenApplicationWakeup.launchViaSMAppService
    }

    @discardableResult
    public func wake() -> Bool {
        lock.lock()
        if let lastAttempt, Date().timeIntervalSince(lastAttempt) < minimumInterval {
            lock.unlock()
            return false
        }
        lastAttempt = Date()
        lock.unlock()

        logger.info("Waking Electron via SMAppService/NSWorkspace for \(bundleIdentifier)")
        return launch(bundleIdentifier)
    }

    /// Registers the main app login item when needed, then opens it via
    /// `NSWorkspace` (background activation). Falls back to `/usr/bin/open -g`
    /// only if AppKit open fails.
    private static func launchViaSMAppService(bundleIdentifier: String) -> Bool {
        if #available(macOS 13.0, *) {
            let mainApp = SMAppService.mainApp
            if mainApp.status != .enabled {
                // Best-effort: registration may require user approval in
                // System Settings → Login Items. Wake still proceeds via open.
                try? mainApp.register()
            }
        }

        if launchViaNSWorkspace(bundleIdentifier: bundleIdentifier) {
            return true
        }
        return launchViaOpen(bundleIdentifier: bundleIdentifier)
    }

    private static func launchViaNSWorkspace(bundleIdentifier: String) -> Bool {
        guard let url = NSWorkspace.shared.urlForApplication(
            withBundleIdentifier: bundleIdentifier
        ) else {
            return false
        }
        let configuration = NSWorkspace.OpenConfiguration()
        configuration.activates = false
        NSWorkspace.shared.openApplication(at: url, configuration: configuration) { _, error in
            if error != nil {
                BrokerLogger.shared.warning(
                    "NSWorkspace.openApplication failed for \(bundleIdentifier): \(String(describing: error))"
                )
            }
        }
        return true
    }

    private static func launchViaOpen(bundleIdentifier: String) -> Bool {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        // `-g` keeps the app in the background: a Share Sheet capture must not
        // steal focus from the app the user is actually in.
        process.arguments = ["-g", "-b", bundleIdentifier]
        do {
            try process.run()
            process.waitUntilExit()
            return process.terminationStatus == 0
        } catch {
            return false
        }
    }
}

// MARK: - Bridge

/// What happened to one inbound intent.
public enum ForwardOutcome: Equatable {
    /// Electron processed it; response relayed verbatim (id preserved).
    case delivered(JSONRPCResponse)
    /// Electron was unreachable or too slow; intent buffered, caller told so.
    case queued(JSONRPCResponse)
    /// Could not be queued either (queue full) — caller must retry later.
    case rejected(JSONRPCResponse)

    public var response: JSONRPCResponse {
        switch self {
        case let .delivered(response), let .queued(response), let .rejected(response):
            return response
        }
    }
}

/// Forwards intents to Electron, queueing them in memory when Electron is not
/// there to take them.
public final class ElectronBridge: @unchecked Sendable {
    /// Contract deadline: an extension gets an answer within 5 seconds, either
    /// Electron's result or a "queued" acknowledgement.
    public static let defaultTimeout: TimeInterval = 5

    private let transport: ElectronTransport
    private let queue: IntentQueue
    private let wakeup: ElectronWakeup?
    private let timeout: TimeInterval
    private let logger: BrokerLogger

    public init(
        transport: ElectronTransport,
        queue: IntentQueue = IntentQueue(),
        wakeup: ElectronWakeup? = nil,
        timeout: TimeInterval = ElectronBridge.defaultTimeout,
        logger: BrokerLogger = .shared
    ) {
        self.transport = transport
        self.queue = queue
        self.wakeup = wakeup
        self.timeout = timeout
        self.logger = logger
    }

    public var queueDepth: Int { queue.count }

    /// Returns metrics snapshot for observability.
    public func queueMetrics() -> QueueMetricsSnapshot {
        queue.metricsSnapshot()
    }

    /// Forwards one request, applying the offline/timeout/overflow policy from
    /// the epic's I/O matrix.
    public func forward(_ request: JSONRPCRequest) -> ForwardOutcome {
        guard let intent = QueuedIntent(request: request) else {
            return .rejected(.failure(id: request.id, error: .invalidRequest))
        }

        guard transport.isReachable() else {
            logger.info("Electron unreachable; queueing intent \(intent.method.rawValue)")
            return enqueue(intent, reason: "electron_not_running")
        }

        do {
            let response = try transport.exchange(ElectronEnvelope.wrap(request), timeout: timeout)
            // Force the caller's id onto the relayed response: the extension
            // multiplexes on it, and a mismatched id would cross-talk.
            let relayed = normalizeID(of: response, to: request.id)
            return .delivered(relayed)
        } catch let error as ElectronTransportError {
            switch error {
            case .timedOut, .connectionLost:
                // Electron may still finish an in-flight write. Requeue only
                // when the caller supplied an idempotency key for mutating
                // methods; otherwise fail closed to avoid double-apply.
                if Self.mayRequeueAfterInFlightFailure(request) {
                    logger.warning("Forward failed (\(error)); queueing intent for retry (idempotent)")
                    return enqueue(intent, reason: reasonCode(for: error))
                }
                logger.warning(
                    "Forward failed (\(error)); rejecting — mutating intent lacks idempotency_key"
                )
                return .rejected(
                    .failure(
                        id: request.id,
                        error: JSONRPCError(
                            code: .serverError,
                            message: "Electron did not confirm the intent; retry with idempotency_key",
                            data: .object([
                                "reason": .string(reasonCode(for: error)),
                                "requires": .string("idempotency_key"),
                            ])
                        )
                    )
                )
            case .unreachable:
                logger.warning("Forward failed (\(error)); queueing intent for retry")
                return enqueue(intent, reason: reasonCode(for: error))
            case .malformedResponse:
                logger.error("Electron returned a malformed response for id \(intent.id.displayValue)")
                return .rejected(
                    .failure(
                        id: request.id,
                        error: JSONRPCError(
                            code: .internalError,
                            message: "Internal error",
                            data: .object(["reason": .string("malformed_electron_response")])
                        )
                    )
                )
            }
        } catch {
            logger.error("Unexpected forward failure: \(error)")
            return enqueue(intent, reason: "transport_error")
        }
    }

    /// Mutating intents that may have already been applied on Electron must
    /// carry `idempotency_key` before the broker will requeue after timeout /
    /// connection loss. Read-only methods and never-reached Electron can queue
    /// without one.
    static func mayRequeueAfterInFlightFailure(_ request: JSONRPCRequest) -> Bool {
        guard let method = request.brokerMethod else { return false }
        switch method {
        case .addContact, .logInteraction, .captureFromShare:
            guard let key = request.params?.objectValue?["idempotency_key"] else {
                return false
            }
            if case let .string(text) = key { return !text.isEmpty }
            return false
        case .searchNetwork, .getContacts, .ping:
            return true
        }
    }

    /// Flushes the queue when — and only when — Electron is back. Cheap
    /// no-op on the common path (empty queue), so it is safe to call before
    /// every forward.
    @discardableResult
    public func drainIfElectronAvailable() -> [JSONRPCResponse] {
        guard queue.count > 0, transport.isReachable() else { return [] }
        return processQueue()
    }

    /// Drains the queue into a live Electron in FIFO order.
    ///
    /// Stops at the first transport failure and puts the un-processed
    /// remainder back at the head, so an Electron crash mid-drain leaves the
    /// queue intact for the next wakeup instead of losing intents.
    @discardableResult
    public func processQueue() -> [JSONRPCResponse] {
        let pending = queue.drain()
        guard !pending.isEmpty else { return [] }

        logger.info("Processing \(pending.count) queued intent(s)")
        var responses: [JSONRPCResponse] = []

        for (index, intent) in pending.enumerated() {
            do {
                let response = try transport.exchange(
                    ElectronEnvelope.wrap(intent.request),
                    timeout: timeout
                )
                responses.append(normalizeID(of: response, to: intent.id))
            } catch {
                logger.warning(
                    "Queue drain interrupted at intent \(intent.id.displayValue): \(error)"
                )
                // Re-insert the failed intent and everything after it, in order.
                for remaining in pending[index...].reversed() {
                    queue.requeueAtHead(remaining)
                }
                break
            }
        }
        return responses
    }

    private func enqueue(_ intent: QueuedIntent, reason: String) -> ForwardOutcome {
        do {
            try queue.enqueue(intent)
        } catch {
            queue.recordOverflow()
            logger.error("Intent queue overflow; rejecting \(intent.method.rawValue)")
            return .rejected(
                .failure(
                    id: intent.id,
                    error: JSONRPCError(
                        code: .serverError,
                        message: "Intent queue is full; retry later",
                        data: .object([
                            "reason": .string("queue_overflow"),
                            "capacity": .number(Double(queue.capacity)),
                        ])
                    )
                )
            )
        }

        wakeup?.wake()

        return .queued(
            .success(
                id: intent.id,
                result: .object([
                    "status": .string("queued"),
                    "reason": .string(reason),
                    "queue_depth": .number(Double(queue.count)),
                ])
            )
        )
    }

    private func reasonCode(for error: ElectronTransportError) -> String {
        switch error {
        case .timedOut: return "electron_timeout"
        case .unreachable: return "electron_not_running"
        case .connectionLost: return "electron_crashed"
        case .malformedResponse: return "malformed_electron_response"
        }
    }

    private func normalizeID(of response: JSONRPCResponse, to id: JSONRPCID?) -> JSONRPCResponse {
        guard response.id != id else { return response }
        if let error = response.error {
            return .failure(id: id, error: error)
        }
        return .success(id: id, result: response.result ?? .object([:]))
    }
}

// MARK: - sockaddr_un helper

/// Copies a filesystem path into `sockaddr_un.sun_path` (a fixed 104-byte C
/// array that Swift surfaces as a 104-tuple).
enum UnixSocketAddress {
    static let pathCapacity = MemoryLayout.size(ofValue: sockaddr_un().sun_path)

    /// - Returns: `false` when the path does not fit, leaving `address` untouched.
    static func fill(_ address: inout sockaddr_un, with path: String) -> Bool {
        let bytes = Array(path.utf8)
        guard bytes.count < pathCapacity else { return false }

        withUnsafeMutablePointer(to: &address.sun_path) { tuplePointer in
            tuplePointer.withMemoryRebound(to: CChar.self, capacity: pathCapacity) { charPointer in
                for index in 0..<pathCapacity { charPointer[index] = 0 }
                for (index, byte) in bytes.enumerated() { charPointer[index] = CChar(bitPattern: byte) }
            }
        }
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        return true
    }
}
