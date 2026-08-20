// SPDX-License-Identifier: EUPL-1.2
import Foundation

/// Severity levels for broker diagnostics.
public enum BrokerLogLevel: Int, Comparable, Sendable {
    case debug = 0
    case info = 1
    case warning = 2
    case error = 3

    public static func < (lhs: BrokerLogLevel, rhs: BrokerLogLevel) -> Bool {
        lhs.rawValue < rhs.rawValue
    }

    var label: String {
        switch self {
        case .debug: return "DEBUG"
        case .info: return "INFO"
        case .warning: return "WARN"
        case .error: return "ERROR"
        }
    }
}

/// Minimal stderr logger.
///
/// The broker runs under launchd, so stdout/stderr land in the agent's log
/// files. There is deliberately no os.log dependency: the App Group container
/// path and socket lifecycle need to be greppable from a plain terminal while
/// debugging the "App Group ID mismatch fails silently" failure mode.
public final class BrokerLogger: @unchecked Sendable {
    public typealias Sink = (String) -> Void

    public static let shared = BrokerLogger()

    private let lock = NSLock()
    private var _minimumLevel: BrokerLogLevel
    private var sink: Sink

    public init(
        minimumLevel: BrokerLogLevel = .info,
        sink: @escaping Sink = { FileHandle.standardError.write(Data(($0 + "\n").utf8)) }
    ) {
        self._minimumLevel = minimumLevel
        self.sink = sink
    }

    public var minimumLevel: BrokerLogLevel {
        get {
            lock.lock()
            defer { lock.unlock() }
            return _minimumLevel
        }
        set {
            lock.lock()
            _minimumLevel = newValue
            lock.unlock()
        }
    }

    /// Redirects log output (used by tests to capture lines).
    public func setSink(_ newSink: @escaping Sink) {
        lock.lock()
        sink = newSink
        lock.unlock()
    }

    public func log(_ level: BrokerLogLevel, _ message: String) {
        lock.lock()
        let enabled = level >= _minimumLevel
        let currentSink = sink
        lock.unlock()
        guard enabled else { return }
        currentSink("[personalflow-broker][\(level.label)] \(message)")
    }

    public func debug(_ message: String) { log(.debug, message) }
    public func info(_ message: String) { log(.info, message) }
    public func warning(_ message: String) { log(.warning, message) }
    public func error(_ message: String) { log(.error, message) }
}
