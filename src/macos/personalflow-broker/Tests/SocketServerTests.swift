// SPDX-License-Identifier: EUPL-1.2
//
// Unit coverage for the socket + JSON-RPC layer — the "Socket creation",
// "JSON-RPC valid request", "JSON-RPC invalid method", "Socket already
// exists" and "Concurrent requests" rows of the epic's I/O matrix.
import Darwin
import Foundation
import Testing

@testable import BrokerCore

@Suite("SocketServer")
final class SocketServerTests: @unchecked Sendable {
    private let temporary = TemporaryDirectory()
    private var server: SocketServer?

    init() {
        BrokerLogger.shared.setSink { _ in }
    }

    deinit {
        server?.stop()
    }

    private func startServer(
        router: IntentRouting,
        path: String? = nil,
        maxFrameBytes: Int = 1 << 20
    ) throws -> (SocketServer, String) {
        let socketPath = path ?? temporary.socketPath()
        let server = SocketServer(
            socketPath: socketPath,
            router: router,
            maxFrameBytes: maxFrameBytes
        )
        try server.start()
        self.server = server
        return (server, socketPath)
    }

    // MARK: Socket lifecycle

    @Test("start() creates an owner-only socket file")
    func startCreatesSocketFileThatIsOwnerOnly() throws {
        let (server, path) = try startServer(router: RecordingRouter())

        #expect(server.isRunning)
        #expect(FileManager.default.fileExists(atPath: path), "socket file must exist")

        var status = stat()
        #expect(lstat(path, &status) == 0)
        #expect(status.st_mode & S_IFMT == S_IFSOCK, "must be a socket, not a regular file")
        #expect(status.st_mode & 0o777 == 0o600, "socket must not be world-readable")
    }

    @Test("stop() unlinks the socket file")
    func stopRemovesSocketFile() throws {
        let (server, path) = try startServer(router: RecordingRouter())
        server.stop()

        #expect(server.isRunning == false)
        #expect(
            FileManager.default.fileExists(atPath: path) == false,
            "a leftover socket file would make the next boot fail to bind"
        )
    }

    /// I/O matrix: "Socket already exists — broker removes stale socket,
    /// creates new listener".
    @Test("a stale socket from a killed broker is removed on start")
    func startRemovesStaleSocketFromAPreviousRun() throws {
        let path = temporary.socketPath()
        // Simulate a killed broker: a leftover socket file at the bind path.
        let previous = SocketServer(socketPath: path, router: RecordingRouter())
        try previous.start()
        // Deliberately do NOT call stop(): leave the file behind.
        #expect(FileManager.default.fileExists(atPath: path), "precondition: stale socket present")

        let (_, newPath) = try startServer(router: RecordingRouter(), path: path)
        #expect(newPath == path)

        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }
        try client.send(makeRequest(.ping, id: .number(9)))
        #expect(try client.receive().id == .number(9))
        previous.stop()
    }

    @Test("starting twice reports alreadyRunning")
    func startTwiceReportsAlreadyRunning() throws {
        let (server, _) = try startServer(router: RecordingRouter())
        #expect(throws: SocketServerError.alreadyRunning) {
            try server.start()
        }
    }

    @Test("a path longer than sun_path is rejected before binding")
    func startRejectsPathLongerThanSunPathLimit() {
        let long = "/tmp/" + String(repeating: "p", count: 120) + ".sock"
        let server = SocketServer(socketPath: long, router: RecordingRouter())
        #expect(throws: SocketServerError.pathTooLong(path: long)) {
            try server.start()
        }
    }

    /// I/O matrix: "Log error, exit with code 1 if container inaccessible" —
    /// the broker surfaces the bind failure that `main.swift` turns into exit 1.
    @Test("binding inside a missing container fails loudly")
    func startFailsWhenContainerDirectoryDoesNotExist() {
        let path = "/tmp/pf-missing-\(UInt32.random(in: 0..<UInt32.max))/broker.sock"
        let server = SocketServer(socketPath: path, router: RecordingRouter())
        do {
            try server.start()
            Issue.record("expected a bind failure")
            server.stop()
        } catch let error as SocketServerError {
            guard case .bindFailed = error else {
                Issue.record("expected bindFailed, got \(error)")
                return
            }
        } catch {
            Issue.record("unexpected error \(error)")
        }
    }

    // MARK: JSON-RPC round trips

    @Test("a valid request is routed and answered with the same id")
    func validRequestIsRoutedAndResponseCarriesMatchingID() throws {
        let router = RecordingRouter()
        let (_, path) = try startServer(router: router)
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.send(
            makeRequest(
                .addContact,
                id: .number(42),
                params: ["source": .string("url"), "url": .string("https://example.com/x")]
            )
        )
        let response = try client.receive()

        #expect(response.id == .number(42))
        #expect(response.error == nil)
        #expect(response.resultObject?["echo"] == .string("add_contact"))
        #expect(router.handled.count == 1)
        #expect(router.handled.first?.method == "add_contact")
        #expect(
            router.handled.first?.params?["url"] == .string("https://example.com/x"),
            "params must reach the router untouched — the broker does not transform payloads"
        )
    }

    @Test("string ids round-trip")
    func stringIdentifiersRoundTrip() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.send(makeRequest(.ping, id: .string("share-ext-1")))
        #expect(try client.receive().id == .string("share-ext-1"))
    }

    /// I/O matrix: `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,…}}`.
    @Test("malformed JSON yields -32700 with an explicit null id")
    func malformedJSONYieldsParseErrorWithNullID() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw("{not json at all\n")
        let frame = try client.receiveFrame()
        let response = try #require(JSONRPCCodec.decodeResponse(frame: frame))

        #expect(response.error?.code == JSONRPCErrorCode.parseError.rawValue)
        #expect(response.error?.message == "Parse error")
        #expect(response.id == nil)
        #expect(
            String(decoding: frame, as: UTF8.self).contains("\"id\":null"),
            "the spec requires an explicit null id, not an omitted key"
        )
    }

    /// I/O matrix: "JSON-RPC invalid method → -32601, no exception".
    @Test("an unknown method yields -32601 and the connection stays usable")
    func unknownMethodYieldsMethodNotFoundAndKeepsConnectionUsable() throws {
        let router = RecordingRouter()
        let (_, path) = try startServer(router: router)
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw(#"{"jsonrpc":"2.0","method":"delete_everything","params":{},"id":7}"# + "\n")
        let response = try client.receive()

        #expect(response.error?.code == JSONRPCErrorCode.methodNotFound.rawValue)
        #expect(response.id == .number(7))
        #expect(router.handled.isEmpty, "unknown methods must never reach the router")

        // Connection survives the error — the extension can retry on it.
        try client.send(makeRequest(.ping, id: .number(8)))
        #expect(try client.receive().id == .number(8))
    }

    @Test("a wrong protocol version is an invalid request")
    func wrongProtocolVersionIsInvalidRequest() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw(#"{"jsonrpc":"1.0","method":"ping","id":3}"# + "\n")
        let response = try client.receive()
        #expect(response.error?.code == JSONRPCErrorCode.invalidRequest.rawValue)
        #expect(response.id == .number(3))
    }

    @Test("a request with no id is rejected because its answer could not be routed")
    func missingIDIsInvalidRequest() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw(#"{"jsonrpc":"2.0","method":"ping"}"# + "\n")
        let response = try client.receive()
        #expect(response.error?.code == JSONRPCErrorCode.invalidRequest.rawValue)
        #expect(response.id == nil)
    }

    @Test("blank lines are not parse errors")
    func emptyLinesAreIgnored() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw("\n\n")
        try client.send(makeRequest(.ping, id: .number(1)))
        #expect(try client.receive().id == .number(1))
    }

    @Test("a request without a trailing newline is served on EOF")
    func requestWithoutTrailingNewlineIsServedOnEOF() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        // No trailing "\n" — then half-close so the server sees EOF.
        try client.sendRaw(#"{"jsonrpc":"2.0","method":"ping","params":{},"id":"eof"}"#)
        client.shutdownWrite()

        #expect(try client.receive().id == .string("eof"))
    }

    @Test("pipelined requests in one write are answered in order")
    func pipelinedRequestsAreAnsweredInOrder() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        let batch = (1...3)
            .map { #"{"jsonrpc":"2.0","method":"ping","params":{},"id":\#($0)}"# }
            .joined(separator: "\n")
        try client.sendRaw(batch + "\n")

        for expected in 1...3 {
            #expect(try client.receive().id == .number(expected))
        }
    }

    @Test("a frame split across writes is reassembled")
    func frameSplitAcrossWritesIsReassembled() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw(#"{"jsonrpc":"2.0","method":"pi"#)
        usleep(50_000)
        try client.sendRaw(#"ng","params":{},"id":77}"# + "\n")

        #expect(try client.receive().id == .number(77))
    }

    // MARK: Frame limits

    @Test("frame buffering stops at one byte beyond the configured limit")
    func oversizedFrameDoesNotGrowTheBufferWithoutBound() throws {
        var buffer = FrameBuffer(maxFrameBytes: 8)

        // Bind mutating calls first: #expect/#require expand a bare method
        // call into a closure over an immutable copy, which won't compile.
        let acceptedUnderLimit = buffer.append(Data(repeating: UInt8(ascii: "x"), count: 4))
        #expect(acceptedUnderLimit)
        #expect(buffer.append(Data(repeating: UInt8(ascii: "y"), count: 1_000)) == false)
        #expect(buffer.isOverflowed)
        #expect(buffer.append(Data(repeating: UInt8(ascii: "z"), count: 1_000)) == false)

        let bufferedCount = buffer.flush()?.count ?? 0
        #expect(bufferedCount <= 9, "overflow detection may retain at most one marker byte")
    }

    @Test("the production frame limit is one mebibyte")
    func defaultFrameLimitRemainsBounded() {
        var buffer = FrameBuffer()

        let acceptedAtLimit = buffer.append(Data(repeating: UInt8(ascii: "x"), count: 1 << 20))
        #expect(acceptedAtLimit)
        #expect(buffer.append(Data([UInt8(ascii: "y")])) == false)
        #expect((buffer.flush()?.count ?? 0) <= (1 << 20) + 1)
    }

    @Test("complete frames remain drainable when a later frame overflows")
    func completeFrameIsPreservedBeforeOverflow() throws {
        var buffer = FrameBuffer(maxFrameBytes: 16)
        let validFrame = Data("ping\n".utf8)
        var batch = validFrame
        batch.append(Data(repeating: UInt8(ascii: "x"), count: 100))

        #expect(buffer.append(batch) == false)
        let drained = buffer.nextFrame()
        #expect(try #require(drained) == Data("ping".utf8))
        #expect((buffer.flush()?.count ?? 0) <= 16)
    }

    @Test("an oversized socket frame returns invalidRequest and closes the connection")
    func oversizedSocketFrameIsRejectedAndDisconnected() throws {
        let router = RecordingRouter()
        let (_, path) = try startServer(router: router, maxFrameBytes: 64)
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        try client.sendRaw(String(repeating: "x", count: 65))
        let response = try client.receive()

        #expect(response.error?.code == JSONRPCErrorCode.invalidRequest.rawValue)
        #expect(response.error?.message == "Request frame too large")
        #expect(response.id == nil)
        #expect(router.handled.isEmpty)
        #expect(client.waitForPeerClose(), "oversized clients must be disconnected after the error")
    }

    // MARK: Concurrency

    /// Story 64.3: the broker accepts one connection at a time.
    @Test("a second client is refused while the active connection remains usable")
    func secondConcurrentClientIsRefused() throws {
        let router = RecordingRouter()
        let (server, path) = try startServer(router: router)

        let activeClient = try TestSocketClient.connect(to: path)
        try activeClient.send(makeRequest(.ping, id: .string("active-1")))
        #expect(try activeClient.receive().id == .string("active-1"))

        let refusedClient = try TestSocketClient.connect(to: path)
        defer { refusedClient.close() }
        #expect(refusedClient.waitForPeerClose(), "the second connection must be closed, not left idle")

        #expect(router.handled.compactMap(\.id) == [.string("active-1")])

        try activeClient.send(makeRequest(.ping, id: .string("active-2")))
        #expect(try activeClient.receive().id == .string("active-2"))
        #expect(router.handled.compactMap(\.id) == [.string("active-1"), .string("active-2")])

        activeClient.close()
        let releaseDeadline = Date().addingTimeInterval(2)
        while server.activeConnectionCount != 0, Date() < releaseDeadline {
            usleep(10_000)
        }
        #expect(server.activeConnectionCount == 0)

        let replacementClient = try TestSocketClient.connect(to: path)
        defer { replacementClient.close() }
        try replacementClient.send(makeRequest(.ping, id: .string("replacement")))
        #expect(try replacementClient.receive().id == .string("replacement"))
    }

    @Test("many sequential requests on one connection are all answered")
    func manySequentialRequestsOnOneConnection() throws {
        let (_, path) = try startServer(router: RecordingRouter())
        let client = try TestSocketClient.connect(to: path)
        defer { client.close() }

        for index in 1...25 {
            try client.send(makeRequest(.getContacts, id: .number(index)))
            #expect(try client.receive().id == .number(index))
        }
    }
}
