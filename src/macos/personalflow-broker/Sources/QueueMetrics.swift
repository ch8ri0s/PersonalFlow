// SPDX-License-Identifier: EUPL-1.2
import Foundation

/// Tracks queue health metrics for observability and debugging.
///
/// Metrics are thread-safe and captured at the time of each operation.
/// Exposed via the `ping` response for monitoring the broker's ability to
/// handle intent load and Electron responsiveness.
public struct QueueMetricsSnapshot: Equatable, Sendable, Codable {
    /// Total intents enqueued since broker startup.
    public let totalEnqueued: Int
    /// Total times queue reached capacity and rejected new intents.
    public let totalOverflows: Int
    /// Peak queue depth observed (high-water mark).
    public let peakDepth: Int
    /// Number of times queue was fully drained.
    public let totalDrains: Int
    /// Current queue depth (intents awaiting Electron).
    public let currentDepth: Int

    public init(
        totalEnqueued: Int,
        totalOverflows: Int,
        peakDepth: Int,
        totalDrains: Int,
        currentDepth: Int
    ) {
        self.totalEnqueued = totalEnqueued
        self.totalOverflows = totalOverflows
        self.peakDepth = peakDepth
        self.totalDrains = totalDrains
        self.currentDepth = currentDepth
    }
}

/// Thread-safe collector of queue metrics.
public final class QueueMetrics: @unchecked Sendable {
    private let lock = NSLock()

    private var totalEnqueued: Int = 0
    private var totalOverflows: Int = 0
    private var peakDepth: Int = 0
    private var totalDrains: Int = 0

    public init() {}

    /// Records an intent addition to the queue.
    /// Called by IntentQueue.enqueue().
    func recordEnqueue(depth: Int) {
        lock.lock()
        defer { lock.unlock() }
        totalEnqueued += 1
        peakDepth = max(peakDepth, depth)
    }

    /// Records queue overflow (intent rejected due to capacity).
    /// Called by ElectronBridge.enqueue() when IntentQueue.enqueue() throws.
    func recordOverflow() {
        lock.lock()
        defer { lock.unlock() }
        totalOverflows += 1
    }

    /// Records queue drain (all intents processed and removed).
    /// Called by IntentQueue.drain().
    func recordDrain() {
        lock.lock()
        defer { lock.unlock() }
        totalDrains += 1
    }

    /// Captures a snapshot of current metrics.
    /// Safe to call from any thread; returns consistent point-in-time view.
    public func snapshot(currentDepth: Int) -> QueueMetricsSnapshot {
        lock.lock()
        defer { lock.unlock() }
        return QueueMetricsSnapshot(
            totalEnqueued: totalEnqueued,
            totalOverflows: totalOverflows,
            peakDepth: peakDepth,
            totalDrains: totalDrains,
            currentDepth: currentDepth
        )
    }
}
