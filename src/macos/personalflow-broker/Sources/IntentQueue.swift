// SPDX-License-Identifier: EUPL-1.2
import Foundation

/// One intent buffered while Electron is unreachable.
///
/// Ephemeral by design: the broker holds this in memory only until Electron
/// processes it, at which point durability moves to the encrypted SQLite
/// Knowledge Graph (single-writer principle). A broker restart drops the queue
/// and extensions simply retry.
public struct QueuedIntent: Equatable, Sendable {
    public let id: JSONRPCID
    public let method: BrokerMethod
    public let params: JSONValue?
    public let enqueuedAt: Date

    public init(id: JSONRPCID, method: BrokerMethod, params: JSONValue?, enqueuedAt: Date = Date()) {
        self.id = id
        self.method = method
        self.params = params
        self.enqueuedAt = enqueuedAt
    }

    public init?(request: JSONRPCRequest, enqueuedAt: Date = Date()) {
        guard let id = request.id, let method = request.brokerMethod else { return nil }
        self.init(id: id, method: method, params: request.params, enqueuedAt: enqueuedAt)
    }

    /// Rebuilds the JSON-RPC request to replay against Electron.
    public var request: JSONRPCRequest {
        JSONRPCRequest(method: method.rawValue, params: params, id: id)
    }
}

public enum IntentQueueError: Error, Equatable, CustomStringConvertible {
    /// Queue is at capacity; the caller must reject the new intent so the
    /// extension retries rather than the broker growing without bound.
    case overflow(capacity: Int)

    public var description: String {
        switch self {
        case let .overflow(capacity):
            return "Intent queue is full (\(capacity) pending intents)"
        }
    }
}

/// Bounded, thread-safe FIFO buffer of intents awaiting an Electron wakeup.
///
/// Never persisted: no file, no database, nothing that survives the process.
<<<<<<< HEAD
///
/// Tracks metrics (enqueued count, overflows, peak depth, drains) for
/// observability into queue health and Electron responsiveness.
=======
>>>>>>> origin/dev
public final class IntentQueue: @unchecked Sendable {
    /// Contract cap from the epic plan: >100 pending intents is rejected.
    public static let defaultCapacity = 100

    public let capacity: Int
    private let lock = NSLock()
    private var storage: [QueuedIntent] = []
<<<<<<< HEAD
    private let metrics: QueueMetrics

    public init(capacity: Int = IntentQueue.defaultCapacity, metrics: QueueMetrics = QueueMetrics()) {
        precondition(capacity > 0, "IntentQueue capacity must be positive")
        self.capacity = capacity
        self.metrics = metrics
=======

    public init(capacity: Int = IntentQueue.defaultCapacity) {
        precondition(capacity > 0, "IntentQueue capacity must be positive")
        self.capacity = capacity
>>>>>>> origin/dev
    }

    public var count: Int {
        lock.lock()
        defer { lock.unlock() }
        return storage.count
    }

    public var isEmpty: Bool { count == 0 }

    public var isFull: Bool {
        lock.lock()
        defer { lock.unlock() }
        return storage.count >= capacity
    }

    /// Appends to the tail. Throws `.overflow` once `capacity` is reached —
    /// the broker never drops an already-queued intent to make room, because
    /// the older intent has already been acknowledged as "queued" to its
    /// caller.
    public func enqueue(_ intent: QueuedIntent) throws {
        lock.lock()
        defer { lock.unlock() }
        guard storage.count < capacity else {
            throw IntentQueueError.overflow(capacity: capacity)
        }
        storage.append(intent)
<<<<<<< HEAD
        metrics.recordEnqueue(depth: storage.count)
=======
>>>>>>> origin/dev
    }

    /// Pops the head (FIFO).
    public func dequeue() -> QueuedIntent? {
        lock.lock()
        defer { lock.unlock() }
        guard !storage.isEmpty else { return nil }
        return storage.removeFirst()
    }

    /// Pushes an intent back onto the *head*, preserving FIFO order when
    /// Electron dies mid-drain and the in-flight intent must survive for the
    /// next wakeup.
    public func requeueAtHead(_ intent: QueuedIntent) {
        lock.lock()
        defer { lock.unlock() }
        if storage.count >= capacity {
            // The in-flight intent outranks the newest arrival: drop the tail
            // rather than lose the intent already being retried.
            storage.removeLast()
        }
        storage.insert(intent, at: 0)
    }

    /// Removes and returns every queued intent in FIFO order.
    public func drain() -> [QueuedIntent] {
        lock.lock()
        defer { lock.unlock() }
        let drained = storage
        storage.removeAll(keepingCapacity: true)
<<<<<<< HEAD
        if !drained.isEmpty {
            metrics.recordDrain()
        }
        return drained
    }

    /// Records an overflow event (intent rejected due to capacity).
    /// Called by ElectronBridge when enqueue() throws.
    public func recordOverflow() {
        metrics.recordOverflow()
    }

    /// Returns a snapshot of queue metrics for observability.
    public func metricsSnapshot() -> QueueMetricsSnapshot {
        lock.lock()
        defer { lock.unlock() }
        return metrics.snapshot(currentDepth: storage.count)
    }

=======
        return drained
    }

>>>>>>> origin/dev
    /// Non-destructive snapshot (diagnostics / tests).
    public func snapshot() -> [QueuedIntent] {
        lock.lock()
        defer { lock.unlock() }
        return storage
    }

    public func removeAll() {
        lock.lock()
        storage.removeAll(keepingCapacity: false)
        lock.unlock()
    }
}
