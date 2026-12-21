// SPDX-License-Identifier: EUPL-1.2
//
// End-to-end: a real extension-side client → real Unix socket → SocketServer →
// BrokerRouter → ElectronBridge → real Unix socket → a stand-in for the
// Electron main process (`FakeElectronServer`, which speaks the same
// newline-delimited JSON-RPC as src/electron/main/ExtensionIntentSocketServer.ts).
//
// Nothing is mocked between the two sockets: this is the flow the App Intents
// and Share Extension targets will use in Phase 1.
import Darwin
import Foundation
import Testing

@testable import BrokerCore

@Suite("Broker ↔ Electron integration")
final class IntegrationTests: @unchecked Sendable {
    private let temporary = TemporaryDirectory()
    private var broker: SocketServer?
    private var electron: FakeElectronServer?

    init() {
        // Mirror main.swift's process wiring: these tests kill peers mid-write
        // on purpose, and without this the first write to a dead socket takes
        // the whole test process down with SIGPIPE.
        signal(SIGPIPE, SIG_IGN)
        BrokerLogger.shared.setSink { _ in }
    }

    deinit {
        broker?.stop()
        electron?.stop()
    }

    // MARK: Harness

    private struct Harness {
        let brokerSocketPath: String
        let electronSocketPath: String
        let queue: IntentQueue
        let bridge: ElectronBridge
        let wakeup: SpyWakeup
    }

    private func makeHarness(
        timeout: TimeInterval = 5,
        queueCapacity: Int = IntentQueue.defaultCapacity
    ) throws -> Harness {
        let brokerSocketPath = temporary.socketPath("broker.sock")
        let electronSocketPath = temporary.socketPath("electron.sock")
        let queue = IntentQueue(capacity: queueCapacity)
        let wakeup = SpyWakeup()
        let bridge = ElectronBridge(
            transport: UnixSocketElectronTransport(socketPath: electronSocketPath),
            queue: queue,
            wakeup: wakeup,
            timeout: timeout
        )
        let server = SocketServer(
            socketPath: brokerSocketPath,
            router: BrokerRouter(bridge: bridge)
        )
        try server.start()
        broker = server

        return Harness(
            brokerSocketPath: brokerSocketPath,
            electronSocketPath: electronSocketPath,
            queue: queue,
            bridge: bridge,
            wakeup: wakeup
        )
    }

    @discardableResult
    private func startElectron(
        at path: String,
        handler: @escaping FakeElectronServer.Handler
    ) throws -> FakeElectronServer {
        let server = FakeElectronServer(socketPath: path, handler: handler)
        try server.start()
        electron = server
        return server
    }

    /// Canned Electron: answers every `kg:extension-intent` by echoing the
    /// intent type back with a synthetic contact id.
    private static func defaultElectronHandler(_ request: JSONRPCRequest) -> JSONRPCResponse? {
        let intentType = request.params?["intent_type"]?.stringValue ?? "unknown"
        return .success(
            id: request.id,
            result: .object([
                "success": .bool(true),
                "intent_type": .string(intentType),
                "contact_id": .string("contact-\(request.id?.displayValue ?? "0")"),
            ])
        )
    }

    // MARK: Happy path

    @Test("an extension intent reaches Electron and the result comes back")
    func intentReachesElectronAndReturns() throws {
        let harness = try makeHarness()
        let electron = try startElectron(
            at: harness.electronSocketPath,
            handler: IntegrationTests.defaultElectronHandler
        )

        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }
        try client.send(
            makeRequest(
                .addContact,
                id: .number(1),
                params: [
                    "source": .string("url"),
                    "url": .string("https://linkedin.com/in/ada"),
                ]
            )
        )
        let response = try client.receive()

        #expect(response.error == nil)
        #expect(response.id == .number(1))
        #expect(response.resultObject?["contact_id"] == .string("contact-1"))

        // Electron saw the flat single-channel envelope, not six channels.
        let received = try #require(electron.receivedRequests.first)
        #expect(received.method == "kg:extension-intent")
        #expect(received.params?["intent_type"] == .string("add_contact"))
        #expect(received.params?["payload"]?["url"] == .string("https://linkedin.com/in/ada"))
        #expect(harness.queue.isEmpty, "a delivered intent is never queued")
    }

    @Test("ping is served over the real socket with Electron closed")
    func pingWorksWithElectronClosed() throws {
        let harness = try makeHarness()
        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }

        try client.send(makeRequest(.ping, id: .string("probe")))
        let response = try client.receive()

        #expect(response.resultObject?["status"] == .string("pong"))
        #expect(response.resultObject?["broker_version"] == .string(BrokerRouter.version))
    }

    @Test("an Electron error propagates to the extension unchanged")
    func electronErrorPropagates() throws {
        let harness = try makeHarness()
        try startElectron(at: harness.electronSocketPath) { request in
            .failure(
                id: request.id,
                error: JSONRPCError(
                    code: .serverError,
                    message: "Contact not found",
                    data: .object(["contact_id": .string("missing")])
                )
            )
        }

        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }
        try client.send(
            makeRequest(
                .logInteraction,
                id: .number(2),
                params: [
                    "contact_id": .string("missing"),
                    "date": .string("2026-08-17T09:00:00Z"),
                ]
            )
        )
        let response = try client.receive()

        #expect(response.error?.code == JSONRPCErrorCode.serverError.rawValue)
        #expect(response.error?.message == "Contact not found")
        #expect(response.id == .number(2))
    }

    // MARK: Offline / queue

    /// I/O matrix: "Electron not running → queued status + wakeup attempt",
    /// then "Electron wakes, queue processed in FIFO order".
    @Test("intents queue while Electron is down and drain FIFO when it returns")
    func intentsQueueThenDrainFIFO() throws {
        let harness = try makeHarness()

        // 1. Electron is closed: three intents come in from the Share Sheet.
        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }
        for id in 1...3 {
            try client.send(
                makeRequest(.addContact, id: .number(id), params: ["source": .string("url")])
            )
            let response = try client.receive()
            #expect(response.resultObject?["status"] == .string("queued"))
            #expect(response.resultObject?["reason"] == .string("electron_not_running"))
            #expect(response.id == .number(id))
        }
        #expect(harness.queue.count == 3)
        #expect(harness.wakeup.wakeCount >= 1, "SMAppService wakeup attempted")

        // 2. Electron launches and the broker drains the backlog.
        let electron = try startElectron(
            at: harness.electronSocketPath,
            handler: IntegrationTests.defaultElectronHandler
        )
        let responses = harness.bridge.processQueue()

        #expect(responses.count == 3)
        #expect(
            electron.receivedRequests.compactMap { $0.id }
                == [.number(1), .number(2), .number(3)],
            "queued intents replay in FIFO order"
        )
        #expect(harness.queue.isEmpty)
    }

    @Test("a new intent after wakeup flushes the backlog first")
    func newIntentFlushesBacklogFirst() throws {
        let harness = try makeHarness()
        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }

        try client.send(makeRequest(.addContact, id: .number(1), params: ["source": .string("url")]))
        _ = try client.receive()
        #expect(harness.queue.count == 1)

        let electron = try startElectron(
            at: harness.electronSocketPath,
            handler: IntegrationTests.defaultElectronHandler
        )
        try client.send(
            makeRequest(.searchNetwork, id: .number(2), params: ["query": .string("ada")])
        )
        let response = try client.receive()

        #expect(response.error == nil)
        #expect(response.id == .number(2))
        #expect(
            electron.receivedRequests.compactMap { $0.id } == [.number(1), .number(2)],
            "the queued intent is delivered before the one that triggered the drain"
        )
    }

    /// I/O matrix: "Queue overflow (>100 pending): return error, reject new intent".
    @Test("queue overflow is reported to the extension over the socket")
    func queueOverflowReachesTheExtension() throws {
        let harness = try makeHarness(queueCapacity: 2)
        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }

        for id in 1...2 {
            try client.send(
                makeRequest(.addContact, id: .number(id), params: ["source": .string("url")])
            )
            #expect(try client.receive().resultObject?["status"] == .string("queued"))
        }

        try client.send(makeRequest(.addContact, id: .number(3), params: ["source": .string("url")]))
        let response = try client.receive()

        #expect(response.error?.code == JSONRPCErrorCode.serverError.rawValue)
        #expect(response.error?.data?["reason"] == .string("queue_overflow"))
        #expect(harness.queue.count == 2, "the backlog is untouched by the rejection")
    }

    /// I/O matrix: "Timeout after 5s: return queued status, queue intent for retry".
    /// Mutating intents are only replayed when they carry an idempotency key —
    /// the keyless rejection is covered in ElectronBridgeTests.
    @Test("a stalled Electron times out and the intent is queued for retry")
    func slowElectronTimesOutAndQueues() throws {
        let harness = try makeHarness(timeout: 1)
        try startElectron(at: harness.electronSocketPath) { request in
            // Accept the frame, then stall past the deadline.
            Thread.sleep(forTimeInterval: 3)
            return .success(id: request.id, result: .object(["late": .bool(true)]))
        }

        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }
        try client.send(
            makeRequest(
                .captureFromShare,
                id: .number(5),
                params: [
                    "payload_type": .string("url"),
                    "idempotency_key": .string("share-extension-5"),
                ]
            )
        )
        let response = try client.receive(timeout: 10)

        #expect(response.resultObject?["status"] == .string("queued"))
        #expect(response.resultObject?["reason"] == .string("electron_timeout"))
        #expect(response.id == .number(5))
        #expect(harness.queue.count == 1, "the intent survives for the next attempt")
    }

    @Test("an Electron that dies mid-drain leaves the remainder queued")
    func crashMidDrainKeepsRemainder() throws {
        let harness = try makeHarness(timeout: 2)
        let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { client.close() }

        for id in 1...4 {
            try client.send(
                makeRequest(.addContact, id: .number(id), params: ["source": .string("url")])
            )
            _ = try client.receive()
        }
        #expect(harness.queue.count == 4)

        // Electron answers the first intent, then drops the connection without
        // responding — the crash-mid-processing case.
        let electronServer = FakeElectronServer(socketPath: harness.electronSocketPath) { request in
            request.id == .number(1) ? IntegrationTests.defaultElectronHandler(request) : nil
        }
        try electronServer.start()
        electron = electronServer

        _ = harness.bridge.processQueue()

        #expect(
            harness.queue.snapshot().map(\.id) == [.number(2), .number(3), .number(4)],
            "everything after the failure stays queued, in order"
        )
    }

    // MARK: Concurrency

    /// I/O matrix: "Two extensions send intents simultaneously → no cross-talk;
    /// each response matched by id".
    @Test("concurrent extensions get their own results through to Electron")
    func concurrentExtensionsNeverCrossTalk() throws {
        let harness = try makeHarness()
        try startElectron(at: harness.electronSocketPath) { request in
            let payloadTag = request.params?["payload"]?["tag"]?.stringValue ?? "none"
            return .success(id: request.id, result: .object(["tag": .string(payloadTag)]))
        }

        let problems = ThreadSafeLog()
        let deadline = Date().addingTimeInterval(20)

        // Story 64.3: the broker serves one connection at a time and closes the
        // others unanswered, so a refused extension has to retry. Refusal shows
        // up as EPIPE on the write or EOF on the read (TestSocketClient reports
        // EOF as readTimedOut). Every extension must still end up with its own
        // result.
        DispatchQueue.concurrentPerform(iterations: 6) { index in
            let tag = "ext-\(index)"
            while true {
                do {
                    let client = try TestSocketClient.connect(to: harness.brokerSocketPath)
                    defer { client.close() }
                    try client.send(
                        makeRequest(
                            .searchNetwork,
                            id: .string(tag),
                            params: ["query": .string("ada"), "tag": .string(tag)]
                        )
                    )
                    let response = try client.receive(timeout: 5)
                    if response.id != .string(tag) || response.resultObject?["tag"] != .string(tag) {
                        problems.record(
                            "extension \(index) received \(String(describing: response.result))"
                        )
                    }
                    return
                } catch {
                    guard Date() < deadline else {
                        problems.record("extension \(index) never served: \(error)")
                        return
                    }
                    usleep(UInt32.random(in: 5_000...20_000))
                }
            }
        }

        #expect(problems.entries.isEmpty, "cross-talk detected: \(problems.entries)")
    }

    // MARK: Broker restart

    @Test("a restarted broker rebinds the same socket and serves again")
    func brokerRestartRebindsSocket() throws {
        let harness = try makeHarness()
        try startElectron(
            at: harness.electronSocketPath,
            handler: IntegrationTests.defaultElectronHandler
        )

        let first = try TestSocketClient.connect(to: harness.brokerSocketPath)
        try first.send(makeRequest(.getContacts, id: .number(1)))
        #expect(try first.receive().error == nil)
        first.close()

        // launchd-style restart: the process dies (queue is lost — by design)
        // and a fresh broker binds the same path.
        broker?.stop()
        let restartedQueue = IntentQueue()
        let restarted = SocketServer(
            socketPath: harness.brokerSocketPath,
            router: BrokerRouter(
                bridge: ElectronBridge(
                    transport: UnixSocketElectronTransport(
                        socketPath: harness.electronSocketPath
                    ),
                    queue: restartedQueue
                )
            )
        )
        try restarted.start()
        broker = restarted

        let second = try TestSocketClient.connect(to: harness.brokerSocketPath)
        defer { second.close() }
        try second.send(makeRequest(.getContacts, id: .number(2)))
        let response = try second.receive()

        #expect(response.error == nil)
        #expect(response.id == .number(2))
        #expect(restartedQueue.isEmpty, "queue is ephemeral across restarts by design")
    }

    // MARK: App Group wiring

    @Test("the broker binds inside the resolved App Group container")
    func brokerBindsInsideAppGroupContainer() throws {
        let identifier = "AB12CD34EF.\(AppGroupResolver.baseGroupIdentifier)"
        // A short root so the container path stays inside the sun_path limit.
        let root = "/tmp/pf-group-\(UInt32.random(in: 0..<UInt32.max))"
        defer { try? FileManager.default.removeItem(atPath: root) }

        let configuration = try AppGroupResolver.resolve(
            identifier: identifier,
            containerRoot: root
        )
        let server = SocketServer(
            socketPath: configuration.socketPath,
            router: BrokerRouter(
                bridge: ElectronBridge(
                    transport: UnixSocketElectronTransport(
                        socketPath: configuration.electronSocketPath
                    )
                )
            )
        )
        try server.start()
        broker = server

        #expect(
            FileManager.default.fileExists(atPath: configuration.socketPath),
            "the socket must appear in the App Group container — the only place extensions look"
        )

        let client = try TestSocketClient.connect(to: configuration.socketPath)
        defer { client.close() }
        try client.send(makeRequest(.ping, id: .number(1)))
        #expect(try client.receive().resultObject?["status"] == .string("pong"))
    }
}
