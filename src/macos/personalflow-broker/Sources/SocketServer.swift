// SPDX-License-Identifier: EUPL-1.2
import Darwin
import Foundation

/// Anything that can answer a well-formed broker request.
///
/// `SocketServer` owns transport + framing + JSON-RPC validation; routing and
/// Electron coordination live behind this protocol (see `BrokerRouter`), which
/// is what lets the socket layer be tested without an Electron process.
public protocol IntentRouting: AnyObject {
    func handle(_ request: JSONRPCRequest) -> JSONRPCResponse
}

public enum SocketServerError: Error, Equatable, CustomStringConvertible {
    case alreadyRunning
    case pathTooLong(path: String)
    case socketCreationFailed(errno: Int32)
    case staleSocketRemovalFailed(path: String, errno: Int32)
    case bindFailed(path: String, errno: Int32)
    case listenFailed(errno: Int32)

    public var description: String {
        switch self {
        case .alreadyRunning:
            return "Socket server is already running"
        case let .pathTooLong(path):
            return "Socket path '\(path)' exceeds the sun_path limit"
        case let .socketCreationFailed(code):
            return "socket() failed: \(String(cString: strerror(code)))"
        case let .staleSocketRemovalFailed(path, code):
            return "Could not remove stale socket '\(path)': \(String(cString: strerror(code)))"
        case let .bindFailed(path, code):
            return "bind('\(path)') failed: \(String(cString: strerror(code)))"
        case let .listenFailed(code):
            return "listen() failed: \(String(cString: strerror(code)))"
        }
    }
}

/// Unix domain socket listener speaking newline-delimited JSON-RPC 2.0.
///
/// One socket serves every extension. Story 64.3 requires **one connection at a
/// time**: additional accepts are closed immediately while a client is served.
/// Multiple requests on that single connection are still multiplexed by
/// JSON-RPC id.
public final class SocketServer: @unchecked Sendable {
    public let socketPath: String

    private let router: IntentRouting
    private let logger: BrokerLogger
    /// listen(2) backlog. Kept at 1 so the kernel does not park a queue of
    /// waiting clients while we enforce single-connection semantics.
    private let backlog: Int32
    private let maxFrameBytes: Int
    private let acceptQueue = DispatchQueue(label: "com.personalflow.broker.accept")
    private let stateLock = NSLock()

    private var listeningDescriptor: Int32 = -1
    private var acceptSource: DispatchSourceRead?
    private var openConnections = Set<Int32>()
    private var running = false

    public init(
        socketPath: String,
        router: IntentRouting,
        backlog: Int32 = 1,
        maxFrameBytes: Int = 1 << 20,
        logger: BrokerLogger = .shared
    ) {
        self.socketPath = socketPath
        self.router = router
        self.backlog = backlog
        self.maxFrameBytes = maxFrameBytes
        self.logger = logger
    }

    deinit {
        stop()
    }

    public var isRunning: Bool {
        stateLock.lock()
        defer { stateLock.unlock() }
        return running
    }

    /// Number of connections currently being served (diagnostics / tests).
    public var activeConnectionCount: Int {
        stateLock.lock()
        defer { stateLock.unlock() }
        return openConnections.count
    }

    // MARK: Lifecycle

    /// Creates the listener: removes a stale socket file, binds, listens, and
    /// starts accepting.
    public func start() throws {
        stateLock.lock()
        guard !running else {
            stateLock.unlock()
            throw SocketServerError.alreadyRunning
        }
        stateLock.unlock()

        guard socketPath.utf8.count < UnixSocketAddress.pathCapacity else {
            throw SocketServerError.pathTooLong(path: socketPath)
        }

        try removeStaleSocket()

        let descriptor = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard descriptor >= 0 else {
            throw SocketServerError.socketCreationFailed(errno: errno)
        }

        var reuse: Int32 = 1
        setsockopt(descriptor, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))

        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        guard UnixSocketAddress.fill(&address, with: socketPath) else {
            Darwin.close(descriptor)
            throw SocketServerError.pathTooLong(path: socketPath)
        }

        let size = socklen_t(MemoryLayout<sockaddr_un>.size)
        let bindStatus = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockaddrPointer in
                Darwin.bind(descriptor, sockaddrPointer, size)
            }
        }
        guard bindStatus == 0 else {
            let code = errno
            Darwin.close(descriptor)
            throw SocketServerError.bindFailed(path: socketPath, errno: code)
        }

        guard Darwin.listen(descriptor, backlog) == 0 else {
            let code = errno
            Darwin.close(descriptor)
            unlink(socketPath)
            throw SocketServerError.listenFailed(errno: code)
        }

        // Owner-only: the App Group container is per-user, and nothing outside
        // this user's extensions has any business sending intents. A failed
        // chmod must not leave a world-readable socket listening.
        if chmod(socketPath, 0o600) != 0 {
            let code = errno
            Darwin.close(descriptor)
            unlink(socketPath)
            throw SocketServerError.bindFailed(path: socketPath, errno: code)
        }

        let source = DispatchSource.makeReadSource(fileDescriptor: descriptor, queue: acceptQueue)
        source.setEventHandler { [weak self] in self?.acceptPendingConnections() }
        source.setCancelHandler { Darwin.close(descriptor) }

        stateLock.lock()
        listeningDescriptor = descriptor
        acceptSource = source
        running = true
        stateLock.unlock()

        source.resume()
        logger.info("Listening on \(socketPath)")
    }

    /// Closes the listener and every open connection, and unlinks the socket
    /// file so the next boot binds cleanly.
    public func stop() {
        stateLock.lock()
        guard running else {
            stateLock.unlock()
            return
        }
        running = false
        let source = acceptSource
        let connections = openConnections
        openConnections.removeAll()
        acceptSource = nil
        listeningDescriptor = -1
        stateLock.unlock()

        source?.cancel()
        for descriptor in connections {
            Darwin.shutdown(descriptor, SHUT_RDWR)
            Darwin.close(descriptor)
        }
        unlink(socketPath)
        logger.info("Socket listener stopped; \(socketPath) removed")
    }

    /// A leftover socket file from a killed broker would make `bind` fail with
    /// EADDRINUSE, so it is removed before binding. A removal failure is
    /// logged rather than swallowed — bind will then fail loudly and the
    /// process exits, which is the documented behaviour.
    private func removeStaleSocket() throws {
        var status = stat()
        guard lstat(socketPath, &status) == 0 else { return }

        logger.warning("Removing stale socket at \(socketPath)")
        guard unlink(socketPath) == 0 else {
            let code = errno
            logger.warning(
                "Stale socket removal failed (\(String(cString: strerror(code)))); bind will likely fail"
            )
            throw SocketServerError.staleSocketRemovalFailed(path: socketPath, errno: code)
        }
    }

    // MARK: Accept / serve

    private func acceptPendingConnections() {
        while true {
            stateLock.lock()
            let listener = listeningDescriptor
            let isRunning = running
            stateLock.unlock()
            guard isRunning, listener >= 0 else { return }

            let descriptor = Darwin.accept(listener, nil, nil)
            guard descriptor >= 0 else {
                let code = errno
                if code == EAGAIN || code == EWOULDBLOCK || code == EINTR { return }
                if isRunning {
                    logger.warning("accept() failed: \(String(cString: strerror(code)))")
                }
                return
            }

            stateLock.lock()
            let busy = !openConnections.isEmpty
            if !busy {
                openConnections.insert(descriptor)
            }
            stateLock.unlock()

            // Story 64.3: one connection at a time. Refuse extras so two
            // extensions cannot interleave on the listener.
            if busy {
                logger.info("Rejecting additional connection; broker is single-connection")
                Darwin.close(descriptor)
                continue
            }

            // A dedicated thread per connection, not a dispatch queue: reads
            // here block, and blocking a libdispatch worker starves the pool
            // that the accept source itself runs on.
            let thread = Thread { [weak self] in
                self?.serve(descriptor: descriptor)
            }
            thread.name = "com.personalflow.broker.connection.\(descriptor)"
            thread.stackSize = 512 * 1024
            thread.start()
        }
    }

    private func serve(descriptor: Int32) {
        defer {
            stateLock.lock()
            openConnections.remove(descriptor)
            stateLock.unlock()
            Darwin.close(descriptor)
        }

        // Bounded read slices so a client that connects and goes quiet cannot
        // pin a queue thread forever.
        var slice = timeval(tv_sec: 1, tv_usec: 0)
        setsockopt(descriptor, SOL_SOCKET, SO_RCVTIMEO, &slice, socklen_t(MemoryLayout<timeval>.size))

        var buffer = FrameBuffer(maxFrameBytes: maxFrameBytes)
        var chunk = [UInt8](repeating: 0, count: 4096)
        var idleSlices = 0

        while isRunning {
            let read = chunk.withUnsafeMutableBytes { pointer in
                Darwin.recv(descriptor, pointer.baseAddress, pointer.count, 0)
            }

            if read > 0 {
                idleSlices = 0
                let accepted = buffer.append(Data(chunk[0..<read]))
                // Drain any complete frames that arrived before the overflow
                // so a valid prior request is not discarded with the tail.
                while let frame = buffer.nextFrame() {
                    dispatch(frame: frame, on: descriptor)
                }
                if !accepted || buffer.isOverflowed {
                    respond(
                        on: descriptor,
                        with: .failure(
                            id: nil,
                            error: JSONRPCError(
                                code: .invalidRequest,
                                message: "Request frame too large"
                            )
                        )
                    )
                    return
                }
                continue
            }

            if read == 0 {
                // Peer closed: serve any unterminated trailing frame so a
                // client that forgets the newline still gets an answer.
                if let frame = buffer.flush() {
                    dispatch(frame: frame, on: descriptor)
                }
                return
            }

            let code = errno
            if code == EAGAIN || code == EWOULDBLOCK || code == EINTR {
                idleSlices += 1
                // 120 idle seconds without a byte: the extension is gone.
                if idleSlices > 120 { return }
                continue
            }
            logger.debug("Connection read failed: \(String(cString: strerror(code)))")
            return
        }
    }

    private func dispatch(frame: Data, on descriptor: Int32) {
        switch JSONRPCCodec.decode(frame: frame) {
        case let .rejected(response):
            logger.debug("Rejected frame: code \(response.error?.code ?? 0)")
            respond(on: descriptor, with: response)
        case let .request(request):
            let response = router.handle(request)
            respond(on: descriptor, with: response)
        }
    }

    private func respond(on descriptor: Int32, with response: JSONRPCResponse) {
        let data = JSONRPCCodec.frame(response)
        data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return }
            var offset = 0
            while offset < raw.count {
                let written = Darwin.send(descriptor, base + offset, raw.count - offset, 0)
                if written > 0 {
                    offset += written
                    continue
                }
                let code = errno
                if code == EINTR { continue }
                logger.debug("Response write failed: \(String(cString: strerror(code)))")
                return
            }
        }
    }
}
