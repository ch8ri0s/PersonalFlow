// SPDX-License-Identifier: EUPL-1.2
//
// Forwarding policy: relay when Electron is up, queue when it is not, reject
// when the queue is full, and never lose ordering when a drain is interrupted.
import Foundation
import Testing

@testable import BrokerCore

@Suite("ElectronBridge")
struct ElectronBridgeTests {
    init() {
        BrokerLogger.shared.setSink { _ in }
    }

    private func makeBridge(
        transport: StubElectronTransport,
        queue: IntentQueue = IntentQueue(),
        wakeup: ElectronWakeup? = nil,
        timeout: TimeInterval = 5
    ) -> ElectronBridge {
        ElectronBridge(transport: transport, queue: queue, wakeup: wakeup, timeout: timeout)
    }

    // MARK: Delivery

    @Test("a reachable Electron receives the flat kg:extension-intent envelope")
    func intentIsWrappedInTheExtensionIntentEnvelope() throws {
        let transport = StubElectronTransport()
        let bridge = makeBridge(transport: transport)

        let outcome = bridge.forward(
            makeRequest(.addContact, id: .number(1), params: ["source": .string("url")])
        )

        guard case .delivered = outcome else {
            Issue.record("expected delivery, got \(outcome)")
            return
        }
        let sent = try #require(transport.requests.first)
        #expect(sent.method == "kg:extension-intent")
        #expect(sent.params?["intent_type"] == .string("add_contact"))
        #expect(sent.params?["payload"]?["source"] == .string("url"))
        #expect(sent.id == .number(1), "Electron must see the caller's id")
    }

    @Test("the relayed response always carries the caller's id")
    func responseIDIsNormalizedToTheCallers() {
        let transport = StubElectronTransport(responder: { _ in
            .success(id: .number(999), result: .object(["contact_id": .string("c-1")]))
        })
        let bridge = makeBridge(transport: transport)

        let outcome = bridge.forward(
            makeRequest(.addContact, id: .number(7), params: ["source": .string("url")])
        )

        #expect(
            outcome.response.id == .number(7),
            "id is the multiplexing key; never trust the peer's"
        )
        #expect(outcome.response.resultObject?["contact_id"] == .string("c-1"))
    }

    @Test("an Electron error is relayed, not swallowed")
    func electronErrorsAreRelayed() {
        let transport = StubElectronTransport(responder: { request in
            .failure(
                id: request.id,
                error: JSONRPCError(code: .serverError, message: "Contact not found")
            )
        })
        let bridge = makeBridge(transport: transport)

        let outcome = bridge.forward(
            makeRequest(.logInteraction, id: .number(2), params: ["contact_id": .string("nope")])
        )

        guard case .delivered = outcome else {
            Issue.record("an error response is still a delivery")
            return
        }
        #expect(outcome.response.error?.code == JSONRPCErrorCode.serverError.rawValue)
        #expect(outcome.response.error?.message == "Contact not found")
    }

    // MARK: Queueing

    /// I/O matrix: "Electron not running — store in memory queue, return
    /// 'queued' status, SMAppService attempts wakeup".
    @Test("an unreachable Electron means queue + wakeup, not failure")
    func unreachableElectronQueuesAndWakes() {
        let transport = StubElectronTransport(reachable: false)
        let wakeup = SpyWakeup()
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue, wakeup: wakeup)

        let outcome = bridge.forward(
            makeRequest(.addContact, id: .number(3), params: ["source": .string("url")])
        )

        guard case .queued = outcome else {
            Issue.record("expected queued, got \(outcome)")
            return
        }
        #expect(outcome.response.id == .number(3))
        #expect(outcome.response.resultObject?["status"] == .string("queued"))
        #expect(outcome.response.resultObject?["reason"] == .string("electron_not_running"))
        #expect(outcome.response.resultObject?["queue_depth"] == .number(1))
        #expect(queue.count == 1)
        #expect(wakeup.wakeCount == 1)
        #expect(transport.requests.isEmpty, "no point sending to a socket nobody is on")
    }

    /// I/O matrix: "Timeout after 5s: return queued status, queue intent for retry".
    @Test("a timeout queues for retry rather than failing the caller")
    func timeoutQueuesForRetry() {
        let transport = StubElectronTransport(responder: { _ in
            throw ElectronTransportError.timedOut(seconds: 5)
        })
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)

        let outcome = bridge.forward(
            makeRequest(.searchNetwork, id: .number(4), params: ["query": .string("ada")])
        )

        guard case .queued = outcome else {
            Issue.record("expected queued, got \(outcome)")
            return
        }
        #expect(outcome.response.resultObject?["reason"] == .string("electron_timeout"))
        #expect(queue.count == 1)
    }

    @Test("a timed-out mutation without an idempotency key is not replayed")
    func timeoutRejectsAmbiguousMutationWithoutIdempotencyKey() {
        let transport = StubElectronTransport(responder: { _ in
            throw ElectronTransportError.timedOut(seconds: 5)
        })
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)

        let outcome = bridge.forward(
            makeRequest(
                .logInteraction,
                id: .number(5),
                params: ["contact_id": .string("contact-5")]
            )
        )

        guard case .rejected = outcome else {
            Issue.record("expected rejection, got \(outcome)")
            return
        }
        #expect(outcome.response.error?.data?["reason"] == .string("electron_timeout"))
        #expect(outcome.response.error?.data?["requires"] == .string("idempotency_key"))
        #expect(queue.isEmpty)
    }

    @Test("a connection lost after a mutation without an idempotency key is rejected")
    func connectionLossRejectsAmbiguousMutationWithoutIdempotencyKey() {
        let transport = StubElectronTransport(responder: { _ in
            throw ElectronTransportError.connectionLost(reason: "closed before responding")
        })
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)

        let outcome = bridge.forward(
            makeRequest(.addContact, id: .number(5), params: ["source": .string("vcard")])
        )

        guard case .rejected = outcome else {
            Issue.record("expected rejection, got \(outcome)")
            return
        }
        #expect(outcome.response.error?.code == JSONRPCErrorCode.serverError.rawValue)
        #expect(outcome.response.error?.data?["reason"] == .string("electron_crashed"))
        #expect(outcome.response.error?.data?["requires"] == .string("idempotency_key"))
        #expect(queue.isEmpty, "an ambiguous mutation must not be replayed and applied twice")
    }

    @Test("a connection lost after an idempotent mutation queues it for retry")
    func connectionLossQueuesMutationWithIdempotencyKey() {
        let transport = StubElectronTransport(responder: { _ in
            throw ElectronTransportError.connectionLost(reason: "closed before responding")
        })
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)

        let outcome = bridge.forward(
            makeRequest(
                .addContact,
                id: .number(6),
                params: [
                    "source": .string("vcard"),
                    "idempotency_key": .string("share-extension-6"),
                ]
            )
        )

        guard case .queued = outcome else {
            Issue.record("expected queued, got \(outcome)")
            return
        }
        #expect(outcome.response.resultObject?["reason"] == .string("electron_crashed"))
        #expect(queue.snapshot().map(\.id) == [.number(6)])
        #expect(
            queue.snapshot().first?.params?["idempotency_key"] == .string("share-extension-6"),
            "the key must survive queueing so Electron can deduplicate the replay"
        )

        transport.setResponder { request in
            .success(id: request.id, result: .object(["ok": .bool(true)]))
        }
        #expect(bridge.processQueue().map(\.id) == [.number(6)])
        #expect(
            transport.requests.last?.params?["payload"]?["idempotency_key"]
                == .string("share-extension-6"),
            "the replayed Electron envelope must carry the original key"
        )
    }

    @Test("every mutating method requires a non-empty string idempotency key")
    func mutationRetryClassificationRejectsMissingOrInvalidKeys() {
        let mutatingMethods: [BrokerMethod] = [.addContact, .logInteraction, .captureFromShare]

        for method in mutatingMethods {
            #expect(
                ElectronBridge.mayRequeueAfterInFlightFailure(
                    makeRequest(method, id: .number(1))
                ) == false
            )
            #expect(
                ElectronBridge.mayRequeueAfterInFlightFailure(
                    makeRequest(
                        method,
                        id: .number(2),
                        params: ["idempotency_key": .string("")]
                    )
                ) == false
            )
            #expect(
                ElectronBridge.mayRequeueAfterInFlightFailure(
                    makeRequest(
                        method,
                        id: .number(3),
                        params: ["idempotency_key": .number(3)]
                    )
                ) == false
            )
            #expect(
                ElectronBridge.mayRequeueAfterInFlightFailure(
                    makeRequest(
                        method,
                        id: .number(4),
                        params: ["idempotency_key": .string("retry-\(method.rawValue)")]
                    )
                )
            )
        }
    }

    @Test("a malformed Electron response is an internal error, not a retry")
    func malformedResponseIsNotQueued() {
        let transport = StubElectronTransport(responder: { _ in
            throw ElectronTransportError.malformedResponse
        })
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)

        let outcome = bridge.forward(makeRequest(.getContacts, id: .number(6)))

        guard case .rejected = outcome else {
            Issue.record("expected rejection, got \(outcome)")
            return
        }
        #expect(outcome.response.error?.code == JSONRPCErrorCode.internalError.rawValue)
        #expect(queue.count == 0, "replaying a request Electron mangled would just repeat it")
    }

    /// I/O matrix: "Queue overflow (>100 pending): return error, reject new intent".
    @Test("queue overflow is a server error and leaves the backlog intact")
    func queueOverflowIsRejected() {
        let transport = StubElectronTransport(reachable: false)
        let queue = IntentQueue(capacity: 2)
        let bridge = makeBridge(transport: transport, queue: queue)

        for id in 1...2 {
            guard
                case .queued = bridge.forward(
                    makeRequest(.addContact, id: .number(id), params: ["source": .string("url")])
                )
            else {
                Issue.record("intent \(id) should have queued")
                return
            }
        }

        let outcome = bridge.forward(
            makeRequest(.addContact, id: .number(3), params: ["source": .string("url")])
        )

        guard case .rejected = outcome else {
            Issue.record("expected rejection, got \(outcome)")
            return
        }
        #expect(outcome.response.error?.code == JSONRPCErrorCode.serverError.rawValue)
        #expect(outcome.response.error?.data?["reason"] == .string("queue_overflow"))
        #expect(outcome.response.id == .number(3))
        #expect(queue.count == 2)
    }

    // MARK: Draining

    /// I/O matrix: "Electron wakes, queue has 10 intents → processed FIFO".
    @Test("processQueue forwards the whole backlog in FIFO order")
    func processQueueIsFIFO() {
        let transport = StubElectronTransport(reachable: false)
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)

        for id in 1...10 {
            _ = bridge.forward(
                makeRequest(.addContact, id: .number(id), params: ["source": .string("url")])
            )
        }
        #expect(queue.count == 10)

        transport.reachable = true
        let responses = bridge.processQueue()

        #expect(responses.map(\.id) == (1...10).map { JSONRPCID.number($0) })
        #expect(
            transport.requests.compactMap { $0.id } == (1...10).map { JSONRPCID.number($0) },
            "FIFO order must survive the wakeup"
        )
        #expect(queue.isEmpty)
    }

    /// I/O matrix: "Electron crashes mid-processing: remaining intents stay
    /// queued for next wakeup".
    @Test("a crash mid-drain leaves the remainder queued, in order")
    func crashMidDrainPreservesTheRemainder() {
        let transport = StubElectronTransport(reachable: false)
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)
        for id in 1...5 {
            _ = bridge.forward(
                makeRequest(.addContact, id: .number(id), params: ["source": .string("url")])
            )
        }

        transport.reachable = true
        transport.setResponder { request in
            if request.id == .number(3) {
                throw ElectronTransportError.connectionLost(reason: "electron crashed")
            }
            return .success(id: request.id, result: .object(["ok": .bool(true)]))
        }

        let responses = bridge.processQueue()

        #expect(responses.map(\.id) == [.number(1), .number(2)])
        #expect(
            queue.snapshot().map(\.id) == [.number(3), .number(4), .number(5)],
            "the failed intent and everything after it survive, in order"
        )
    }

    @Test("drainIfElectronAvailable is a no-op on an empty queue")
    func drainNoOpOnEmptyQueue() {
        let transport = StubElectronTransport()
        let bridge = makeBridge(transport: transport)

        #expect(bridge.drainIfElectronAvailable().isEmpty)
        #expect(transport.requests.isEmpty)
    }

    @Test("drainIfElectronAvailable skips while Electron is still down")
    func drainSkipsWhileElectronIsDown() {
        let transport = StubElectronTransport(reachable: false)
        let queue = IntentQueue()
        let bridge = makeBridge(transport: transport, queue: queue)
        _ = bridge.forward(
            makeRequest(.addContact, id: .number(1), params: ["source": .string("url")])
        )

        #expect(bridge.drainIfElectronAvailable().isEmpty)
        #expect(queue.count == 1)
    }

    @Test("a request that cannot be replayed is rejected outright")
    func unreplayableRequestIsRejected() {
        let bridge = makeBridge(transport: StubElectronTransport(reachable: false))
        let outcome = bridge.forward(JSONRPCRequest(method: "add_contact", params: nil, id: nil))

        guard case .rejected = outcome else {
            Issue.record("expected rejection")
            return
        }
        #expect(outcome.response.error?.code == JSONRPCErrorCode.invalidRequest.rawValue)
    }

    // MARK: Wakeup throttling

    @Test("wakeups are throttled so a burst does not spawn a launch per intent")
    func wakeupIsThrottled() {
        let launches = ThreadSafeLog()
        let wakeup = OpenApplicationWakeup(
            bundleIdentifier: "com.personalflow.crm.test",
            minimumInterval: 60,
            launch: { bundle in
                launches.record(bundle)
                return true
            }
        )

        #expect(wakeup.wake())
        #expect(wakeup.wake() == false)
        #expect(wakeup.wake() == false)
        #expect(launches.entries.count == 1)
    }
}
