// SPDX-License-Identifier: EUPL-1.2
//
// Queue semantics from the epic: FIFO, hard cap of 100, ephemeral, and
// crash-safe ordering when a drain is interrupted.
import Foundation
import Testing

@testable import BrokerCore

@Suite("IntentQueue")
struct IntentQueueTests {
    private func intent(_ index: Int, method: BrokerMethod = .addContact) -> QueuedIntent {
        QueuedIntent(
            id: .number(index),
            method: method,
            params: .object(["n": .number(Double(index))])
        )
    }

    @Test("the default capacity is the contract's 100")
    func defaultCapacityMatchesTheContract() {
        #expect(IntentQueue.defaultCapacity == 100)
        #expect(IntentQueue().capacity == 100)
    }

    @Test("dequeue returns intents in FIFO order")
    func dequeueIsFIFO() throws {
        let queue = IntentQueue(capacity: 5)
        try (1...3).forEach { try queue.enqueue(intent($0)) }

        #expect(queue.count == 3)
        #expect(queue.dequeue()?.id == .number(1))
        #expect(queue.dequeue()?.id == .number(2))
        #expect(queue.dequeue()?.id == .number(3))
        #expect(queue.dequeue() == nil)
        #expect(queue.isEmpty)
    }

    @Test("drain empties the queue and preserves order")
    func drainEmptiesAndPreservesOrder() throws {
        let queue = IntentQueue(capacity: 10)
        try (1...4).forEach { try queue.enqueue(intent($0)) }

        let drained = queue.drain()
        #expect(drained.map(\.id) == [.number(1), .number(2), .number(3), .number(4)])
        #expect(queue.isEmpty, "drain must remove what it returns")
        #expect(queue.drain().isEmpty, "second drain sees an empty queue")
    }

    /// I/O matrix: "Queue overflow (>100 pending): return error, reject new intent".
    @Test("enqueue throws overflow at capacity and keeps the existing backlog")
    func enqueueThrowsOverflowAtCapacity() throws {
        let queue = IntentQueue(capacity: 3)
        try (1...3).forEach { try queue.enqueue(intent($0)) }
        #expect(queue.isFull)

        #expect(throws: IntentQueueError.overflow(capacity: 3)) {
            try queue.enqueue(intent(99))
        }
        #expect(
            queue.snapshot().map(\.id) == [.number(1), .number(2), .number(3)],
            "an overflow must never evict an intent already acknowledged as queued"
        )
    }

    @Test("100 intents fit; the 101st is rejected")
    func hundredFitAndTheNextIsRejected() throws {
        let queue = IntentQueue()
        for index in 1...100 { try queue.enqueue(intent(index)) }
        #expect(queue.count == 100)
        #expect(throws: IntentQueueError.self) { try queue.enqueue(intent(101)) }
    }

    @Test("requeueAtHead restores FIFO after an interrupted drain")
    func requeueAtHeadRestoresFIFO() throws {
        let queue = IntentQueue(capacity: 10)
        try (1...3).forEach { try queue.enqueue(intent($0)) }
        let pending = queue.drain()

        // Simulate: intent 1 delivered, then Electron died. 2 and 3 go back.
        for remaining in pending[1...].reversed() {
            queue.requeueAtHead(remaining)
        }
        #expect(queue.snapshot().map(\.id) == [.number(2), .number(3)])
    }

    @Test("a full queue drops the newest arrival rather than the retried intent")
    func requeueAtHeadPrefersTheInFlightIntent() throws {
        let queue = IntentQueue(capacity: 2)
        try queue.enqueue(intent(10))
        try queue.enqueue(intent(11))

        queue.requeueAtHead(intent(9))

        #expect(
            queue.snapshot().map(\.id) == [.number(9), .number(10)],
            "in-flight intent takes precedence over the newest arrival"
        )
    }

    @Test("a queued intent rebuilds its original request for replay")
    func queuedIntentRebuildsRequest() throws {
        let request = makeRequest(
            .logInteraction,
            id: .string("abc"),
            params: ["contact_id": .string("c-1"), "date": .string("2026-08-17T10:00:00Z")]
        )
        let queued = try #require(QueuedIntent(request: request))

        #expect(queued.method == .logInteraction)
        #expect(queued.request.method == "log_interaction")
        #expect(queued.request.id == .string("abc"))
        #expect(queued.request.params?["contact_id"] == .string("c-1"))
    }

    @Test("requests that cannot be replayed are never queued")
    func unqueueableRequestsAreRejected() {
        #expect(
            QueuedIntent(request: JSONRPCRequest(method: "ping", params: nil, id: nil)) == nil,
            "no id ⇒ no way to route the eventual response"
        )
        #expect(
            QueuedIntent(request: JSONRPCRequest(method: "unknown", params: nil, id: .number(1)))
                == nil,
            "unknown method ⇒ nothing to replay"
        )
    }

    @Test("concurrent enqueues never exceed capacity")
    func concurrentEnqueueRespectsCapacity() {
        let queue = IntentQueue(capacity: 100)
        let accepted = ThreadSafeLog()

        DispatchQueue.concurrentPerform(iterations: 250) { index in
            do {
                try queue.enqueue(self.intent(index))
                accepted.record("\(index)")
            } catch {
                // Expected once the queue is full.
            }
        }

        #expect(queue.count == 100)
        #expect(accepted.entries.count == 100, "exactly capacity intents may be accepted")
    }

    @Test("removeAll clears the ephemeral state")
    func removeAllClearsState() throws {
        let queue = IntentQueue(capacity: 4)
        try queue.enqueue(intent(1))
        queue.removeAll()
        #expect(queue.isEmpty)
    }
}
