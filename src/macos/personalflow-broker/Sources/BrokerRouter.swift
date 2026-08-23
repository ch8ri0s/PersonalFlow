// SPDX-License-Identifier: EUPL-1.2
import Foundation

/// Routes validated JSON-RPC requests: answers `ping` itself, hands every
/// other method to Electron through `ElectronBridge`.
///
/// The broker stays stateless here on purpose — it knows the *shape* of the
/// contract (required params per method) but nothing about contacts,
/// observations, or the database. All semantics live in Electron.
public final class BrokerRouter: IntentRouting {
    /// Reported by `ping`; bump alongside the packaged agent.
    public static let version = "1.0.0"

    private let bridge: ElectronBridge
    private let logger: BrokerLogger
    private let version: String

    public init(
        bridge: ElectronBridge,
        version: String = BrokerRouter.version,
        logger: BrokerLogger = .shared
    ) {
        self.bridge = bridge
        self.version = version
        self.logger = logger
    }

    public func handle(_ request: JSONRPCRequest) -> JSONRPCResponse {
        guard let method = request.brokerMethod else {
            return .failure(id: request.id, error: .methodNotFound(request.method))
        }

        if let invalid = BrokerRouter.validateParams(method: method, params: request.params) {
            return .failure(id: request.id, error: invalid)
        }

        guard method.requiresElectron else {
<<<<<<< HEAD
            let metrics = bridge.queueMetrics()
=======
>>>>>>> origin/dev
            return .success(
                id: request.id,
                result: .object([
                    "status": .string("pong"),
                    "broker_version": .string(version),
<<<<<<< HEAD
                    "queue_depth": .number(Double(metrics.currentDepth)),
                    "queue_metrics": .object([
                        "total_enqueued": .number(Double(metrics.totalEnqueued)),
                        "total_overflows": .number(Double(metrics.totalOverflows)),
                        "peak_depth": .number(Double(metrics.peakDepth)),
                        "total_drains": .number(Double(metrics.totalDrains)),
                    ]),
=======
                    "queue_depth": .number(Double(bridge.queueDepth)),
>>>>>>> origin/dev
                ])
            )
        }

        // An intent arriving while older ones are still buffered means Electron
        // may have just come back; flush FIFO first so ordering is preserved.
        bridge.drainIfElectronAvailable()

        let outcome = bridge.forward(request)
        logger.debug("Routed \(method.rawValue) → \(BrokerRouter.label(for: outcome))")
        return outcome.response
    }

    private static func label(for outcome: ForwardOutcome) -> String {
        switch outcome {
        case .delivered: return "delivered"
        case .queued: return "queued"
        case .rejected: return "rejected"
        }
    }

    /// Required-parameter check mirroring
    /// `specs/001-macos-extensions-phase1/contracts/rpc-schema.json`.
    ///
    /// Presence only: value semantics (does this contact exist? is this URL
    /// fetchable?) belong to Electron, which owns the Knowledge Graph.
    static func validateParams(method: BrokerMethod, params: JSONValue?) -> JSONRPCError? {
        let required: [String]
        switch method {
        case .addContact: required = ["source"]
        case .logInteraction: required = ["contact_id", "date"]
        case .searchNetwork: required = ["query"]
        case .captureFromShare: required = ["payload_type"]
        case .getContacts, .ping: required = []
        }
        guard !required.isEmpty else { return nil }

        guard let members = params?.objectValue else {
            return JSONRPCError(
                code: .invalidParams,
                message: "Invalid params",
                data: .object([
                    "reason": .string("params must be an object"),
                    "required": .array(required.map { .string($0) }),
                ])
            )
        }

        let missing = required.filter { key in
            guard let value = members[key] else { return true }
            if case .null = value { return true }
            if case let .string(text) = value { return text.isEmpty }
            return false
        }
        guard missing.isEmpty else {
            return JSONRPCError(
                code: .invalidParams,
                message: "Invalid params",
                data: .object([
                    "reason": .string("missing required params"),
                    "missing": .array(missing.map { .string($0) }),
                ])
            )
        }
        return nil
    }
}
