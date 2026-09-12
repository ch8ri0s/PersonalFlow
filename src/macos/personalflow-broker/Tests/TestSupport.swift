// SPDX-License-Identifier: EUPL-1.2
import Darwin
import Foundation

@testable import BrokerCore

// MARK: - Temporary socket directory

/// Short-lived directory for socket files.
///
/// Sockets live under `/tmp`, not the test bundle's directory: the real App
/// Group container path is already close to the 104-byte `sun_path` limit and
/// Xcode's DerivedData paths would blow straight past it.
final class TemporaryDirectory {
    let path: String

    init(prefix: String = "pfbroker") {
        let unique = "\(prefix)-\(UInt32.random(in: 0..<UInt32.max))"
        path = (NSTemporaryDirectory() as NSString).appendingPathComponent(unique)
        try? FileManager.default.createDirectory(
            atPath: path,
            withIntermediateDirectories: true
        )
    }

    func file(_ name: String) -> String {
        (path as NSString).appendingPathComponent(name)
    }

    /// A short container root under `/tmp`.
    ///
    /// `NSTemporaryDirectory()` on macOS is a ~50-character
    /// `/var/folders/…` path; adding the team-prefixed group id and the socket
    /// name to it blows past `sun_path` (which is exactly what
    /// `AppGroupResolver` refuses to do). Tests that need a *workable*
    /// container use this instead.
    lazy var shortRoot: String = {
        let root = "/tmp/pf-root-\(UInt32.random(in: 0..<UInt32.max))"
        try? FileManager.default.createDirectory(
            atPath: root,
            withIntermediateDirectories: true
        )
        shortRoots.append(root)
        return root
    }()

    private var shortRoots: [String] = []

    /// A short socket path guaranteed to fit in `sun_path`.
    func socketPath(_ name: String = "test.sock") -> String {
        ("/tmp" as NSString).appendingPathComponent(
            "pf-\(UInt32.random(in: 0..<UInt32.max))-\(name)"
        )
    }

    deinit {
        try? FileManager.default.removeItem(atPath: path)
        for root in shortRoots {
            try? FileManager.default.removeItem(atPath: root)
        }
    }
}

// MARK: - Socket client

enum TestClientError: Error {
    case connectFailed(Int32)
    case writeFailed(Int32)
    case readTimedOut
}

/// Blocking Unix-socket client used to drive the broker exactly the way a
/// sandboxed extension (or `nc`) would.
final class TestSocketClient {
    private var descriptor: Int32 = -1
    private var buffer = FrameBuffer()

    init(path: String) throws {
        descriptor = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard descriptor >= 0 else { throw TestClientError.connectFailed(errno) }

        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        _ = UnixSocketAddress.fill(&address, with: path)
        let size = socklen_t(MemoryLayout<sockaddr_un>.size)
        let status = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockaddrPointer in
                Darwin.connect(descriptor, sockaddrPointer, size)
            }
        }
        guard status == 0 else {
            let code = errno
            Darwin.close(descriptor)
            descriptor = -1
            throw TestClientError.connectFailed(code)
        }
        var slice = timeval(tv_sec: 0, tv_usec: 100_000)
        setsockopt(
            descriptor,
            SOL_SOCKET,
            SO_RCVTIMEO,
            &slice,
            socklen_t(MemoryLayout<timeval>.size)
        )
    }

    /// Retries the connect for a moment: `start()` returns as soon as the
    /// dispatch source is resumed, and the very first client can race it.
    static func connect(to path: String, timeout: TimeInterval = 2) throws -> TestSocketClient {
        let deadline = Date().addingTimeInterval(timeout)
        var lastError: Error = TestClientError.connectFailed(ECONNREFUSED)
        while Date() < deadline {
            do {
                return try TestSocketClient(path: path)
            } catch {
                lastError = error
                usleep(20_000)
            }
        }
        throw lastError
    }

    func sendRaw(_ text: String) throws {
        let data = Data(text.utf8)
        try data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return }
            var offset = 0
            while offset < raw.count {
                let written = Darwin.send(descriptor, base + offset, raw.count - offset, 0)
                guard written > 0 else { throw TestClientError.writeFailed(errno) }
                offset += written
            }
        }
    }

    func send(_ request: JSONRPCRequest) throws {
        try sendRaw(String(decoding: try JSONRPCCodec.frame(request), as: UTF8.self))
    }

    func receive(timeout: TimeInterval = 5) throws -> JSONRPCResponse {
        let frame = try receiveFrame(timeout: timeout)
        guard let response = JSONRPCCodec.decodeResponse(frame: frame) else {
            throw TestClientError.readTimedOut
        }
        return response
    }

    func receiveFrame(timeout: TimeInterval = 5) throws -> Data {
        if let frame = buffer.nextFrame() { return frame }
        let deadline = Date().addingTimeInterval(timeout)
        var chunk = [UInt8](repeating: 0, count: 4096)
        while Date() < deadline {
            let read = chunk.withUnsafeMutableBytes { pointer in
                Darwin.recv(descriptor, pointer.baseAddress, pointer.count, 0)
            }
            if read > 0 {
                buffer.append(Data(chunk[0..<read]))
                if let frame = buffer.nextFrame() { return frame }
                continue
            }
            if read == 0 {
                if let frame = buffer.flush() { return frame }
                throw TestClientError.readTimedOut
            }
            usleep(10_000)
        }
        throw TestClientError.readTimedOut
    }

    /// Waits for the server to close its side of an otherwise idle connection.
    ///
    /// Unlike `receive`, a read timeout is not treated as a close. This lets
    /// connection-policy tests distinguish an actively refused client from a
    /// connected client that simply has not received a response.
    func waitForPeerClose(timeout: TimeInterval = 2) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        var byte: UInt8 = 0
        while Date() < deadline {
            let read = Darwin.recv(descriptor, &byte, 1, 0)
            if read == 0 { return true }
            if read > 0 { return false }
            let code = errno
            if code != EAGAIN, code != EWOULDBLOCK, code != EINTR {
                return false
            }
            usleep(10_000)
        }
        return false
    }

    /// Half-close: signals EOF to the server while still reading the answer.
    func shutdownWrite() {
        if descriptor >= 0 {
            Darwin.shutdown(descriptor, SHUT_WR)
        }
    }

    func close() {
        if descriptor >= 0 {
            Darwin.shutdown(descriptor, SHUT_RDWR)
            Darwin.close(descriptor)
            descriptor = -1
        }
    }

    deinit { close() }
}

// MARK: - Fake Electron

/// Stand-in for the Electron main process: a real Unix socket server speaking
/// the same newline-delimited JSON-RPC the TypeScript
/// `ExtensionIntentSocketServer` speaks.
///
/// Used by the integration tests so the broker talks over a *real* socket
/// rather than a mocked transport.
final class FakeElectronServer: @unchecked Sendable {
    typealias Handler = (JSONRPCRequest) -> JSONRPCResponse?

    let socketPath: String
    private let handler: Handler
    private var descriptor: Int32 = -1
    private var source: DispatchSourceRead?
    private let queue = DispatchQueue(label: "fake.electron")
    private let lock = NSLock()
    private var _receivedRequests: [JSONRPCRequest] = []
    private var connections = Set<Int32>()

    var receivedRequests: [JSONRPCRequest] {
        lock.lock()
        defer { lock.unlock() }
        return _receivedRequests
    }

    init(socketPath: String, handler: @escaping Handler) {
        self.socketPath = socketPath
        self.handler = handler
    }

    func start() throws {
        unlink(socketPath)
        descriptor = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        _ = UnixSocketAddress.fill(&address, with: socketPath)
        let size = socklen_t(MemoryLayout<sockaddr_un>.size)
        let bound = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockaddrPointer in
                Darwin.bind(descriptor, sockaddrPointer, size)
            }
        }
        guard bound == 0 else { throw TestClientError.connectFailed(errno) }
        guard Darwin.listen(descriptor, 16) == 0 else { throw TestClientError.connectFailed(errno) }

        let readSource = DispatchSource.makeReadSource(fileDescriptor: descriptor, queue: queue)
        readSource.setEventHandler { [weak self] in self?.accept() }
        let fd = descriptor
        readSource.setCancelHandler { Darwin.close(fd) }
        source = readSource
        readSource.resume()
    }

    func stop() {
        source?.cancel()
        source = nil
        lock.lock()
        let open = connections
        connections.removeAll()
        lock.unlock()
        for connection in open {
            Darwin.shutdown(connection, SHUT_RDWR)
            Darwin.close(connection)
        }
        unlink(socketPath)
        descriptor = -1
    }

    private func accept() {
        let connection = Darwin.accept(descriptor, nil, nil)
        guard connection >= 0 else { return }
        lock.lock()
        connections.insert(connection)
        lock.unlock()
        // Dedicated thread: `serve` blocks on recv, and blocking a dispatch
        // worker would starve the accept source.
        let thread = Thread { [weak self] in self?.serve(connection) }
        thread.name = "fake.electron.connection"
        thread.start()
    }

    private func serve(_ connection: Int32) {
        defer {
            lock.lock()
            connections.remove(connection)
            lock.unlock()
            Darwin.close(connection)
        }
        var slice = timeval(tv_sec: 2, tv_usec: 0)
        setsockopt(
            connection,
            SOL_SOCKET,
            SO_RCVTIMEO,
            &slice,
            socklen_t(MemoryLayout<timeval>.size)
        )
        var buffer = FrameBuffer()
        var chunk = [UInt8](repeating: 0, count: 4096)

        while true {
            let read = chunk.withUnsafeMutableBytes { pointer in
                Darwin.recv(connection, pointer.baseAddress, pointer.count, 0)
            }
            guard read > 0 else { return }
            buffer.append(Data(chunk[0..<read]))
            while let frame = buffer.nextFrame() {
                guard let request = try? JSONDecoder().decode(JSONRPCRequest.self, from: frame)
                else { continue }
                lock.lock()
                _receivedRequests.append(request)
                lock.unlock()
                guard let response = handler(request) else { return }
                var payload = JSONRPCCodec.frame(response)
                payload.withUnsafeBytes { raw in
                    guard let base = raw.baseAddress else { return }
                    var offset = 0
                    while offset < raw.count {
                        let written = Darwin.send(connection, base + offset, raw.count - offset, 0)
                        guard written > 0 else { return }
                        offset += written
                    }
                }
            }
        }
    }
}

// MARK: - Test doubles

/// Scriptable `ElectronTransport` for the pure-logic bridge tests.
final class StubElectronTransport: ElectronTransport, @unchecked Sendable {
    private let lock = NSLock()
    private var _reachable: Bool
    private var _responder: (JSONRPCRequest) throws -> JSONRPCResponse
    private var _requests: [JSONRPCRequest] = []

    init(
        reachable: Bool = true,
        responder: @escaping (JSONRPCRequest) throws -> JSONRPCResponse = { request in
            .success(id: request.id, result: .object(["ok": .bool(true)]))
        }
    ) {
        _reachable = reachable
        _responder = responder
    }

    var reachable: Bool {
        get {
            lock.lock()
            defer { lock.unlock() }
            return _reachable
        }
        set {
            lock.lock()
            _reachable = newValue
            lock.unlock()
        }
    }

    var requests: [JSONRPCRequest] {
        lock.lock()
        defer { lock.unlock() }
        return _requests
    }

    func setResponder(_ responder: @escaping (JSONRPCRequest) throws -> JSONRPCResponse) {
        lock.lock()
        _responder = responder
        lock.unlock()
    }

    func isReachable() -> Bool { reachable }

    func exchange(_ request: JSONRPCRequest, timeout: TimeInterval) throws -> JSONRPCResponse {
        lock.lock()
        _requests.append(request)
        let responder = _responder
        lock.unlock()
        return try responder(request)
    }
}

final class SpyWakeup: ElectronWakeup, @unchecked Sendable {
    private let lock = NSLock()
    private var _count = 0

    var wakeCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return _count
    }

    @discardableResult
    func wake() -> Bool {
        lock.lock()
        _count += 1
        lock.unlock()
        return true
    }
}

/// Router that records what it was asked to handle and answers deterministically.
final class RecordingRouter: IntentRouting, @unchecked Sendable {
    private let lock = NSLock()
    private var _handled: [JSONRPCRequest] = []
    private let responder: (JSONRPCRequest) -> JSONRPCResponse

    init(
        responder: @escaping (JSONRPCRequest) -> JSONRPCResponse = { request in
            .success(
                id: request.id,
                result: .object(["echo": .string(request.method)])
            )
        }
    ) {
        self.responder = responder
    }

    var handled: [JSONRPCRequest] {
        lock.lock()
        defer { lock.unlock() }
        return _handled
    }

    func handle(_ request: JSONRPCRequest) -> JSONRPCResponse {
        lock.lock()
        _handled.append(request)
        lock.unlock()
        return responder(request)
    }
}

/// Collects failure messages from concurrent test bodies (`#expect` inside a
/// `concurrentPerform` closure would report from the wrong task).
final class ThreadSafeLog: @unchecked Sendable {
    private let lock = NSLock()
    private var _entries: [String] = []

    var entries: [String] {
        lock.lock()
        defer { lock.unlock() }
        return _entries
    }

    func record(_ message: String) {
        lock.lock()
        _entries.append(message)
        lock.unlock()
    }
}

// MARK: - Helpers

extension JSONRPCResponse {
    var resultObject: [String: JSONValue]? { result?.objectValue }
}

func makeRequest(
    _ method: BrokerMethod,
    id: JSONRPCID,
    params: [String: JSONValue] = [:]
) -> JSONRPCRequest {
    JSONRPCRequest(method: method.rawValue, params: .object(params), id: id)
}
