// SPDX-License-Identifier: EUPL-1.2
//
// Routing rules: `ping` never leaves the broker, every other method needs
// Electron, and required params are checked against the RPC contract before an
// intent is worth waking Electron for.
import Foundation
import Testing

@testable import BrokerCore

@Suite("BrokerRouter")
struct BrokerRouterTests {
    init() {
        BrokerLogger.shared.setSink { _ in }
    }

    private func makeRouter(
        transport: StubElectronTransport,
        queue: IntentQueue = IntentQueue()
    ) -> BrokerRouter {
        BrokerRouter(bridge: ElectronBridge(transport: transport, queue: queue), version: "9.9.9")
    }

    @Test("ping is answered by the broker without touching Electron")
    func pingIsAnsweredLocally() {
        let transport = StubElectronTransport(reachable: false)
        let router = makeRouter(transport: transport)

        let response = router.handle(makeRequest(.ping, id: .number(1)))

        #expect(response.resultObject?["status"] == .string("pong"))
        #expect(response.resultObject?["broker_version"] == .string("9.9.9"))
        #expect(response.resultObject?["queue_depth"] == .number(0))
        #expect(transport.requests.isEmpty, "ping must work while the app is closed")
    }

    @Test("ping reports the current queue depth as a debugging aid")
    func pingReportsQueueDepth() {
        let transport = StubElectronTransport(reachable: false)
        let queue = IntentQueue()
        let router = makeRouter(transport: transport, queue: queue)

        _ = router.handle(
            makeRequest(.addContact, id: .number(1), params: ["source": .string("url")])
        )
        let response = router.handle(makeRequest(.ping, id: .number(2)))

        #expect(response.resultObject?["queue_depth"] == .number(1))
    }

    @Test("an unknown method is -32601")
    func unknownMethodIsMethodNotFound() {
        let router = makeRouter(transport: StubElectronTransport())
        let response = router.handle(
            JSONRPCRequest(method: "drop_database", params: .object([:]), id: .number(1))
        )

        #expect(response.error?.code == JSONRPCErrorCode.methodNotFound.rawValue)
        #expect(response.error?.data?["method"] == .string("drop_database"))
    }

    @Test("missing required params are rejected before Electron is involved")
    func missingRequiredParamsAreRejected() {
        let transport = StubElectronTransport()
        let router = makeRouter(transport: transport)

        let response = router.handle(
            makeRequest(.logInteraction, id: .number(1), params: ["contact_id": .string("c-1")])
        )

        #expect(response.error?.code == JSONRPCErrorCode.invalidParams.rawValue)
        #expect(response.error?.data?["missing"] == .array([.string("date")]))
        #expect(transport.requests.isEmpty)
    }

    @Test("an empty required string counts as missing")
    func emptyRequiredStringIsMissing() {
        let router = makeRouter(transport: StubElectronTransport())
        let response = router.handle(
            makeRequest(.searchNetwork, id: .number(1), params: ["query": .string("")])
        )
        #expect(response.error?.data?["missing"] == .array([.string("query")]))
    }

    @Test("non-object params are -32602")
    func nonObjectParamsAreInvalid() {
        let router = makeRouter(transport: StubElectronTransport())
        let response = router.handle(
            JSONRPCRequest(method: "add_contact", params: .string("url"), id: .number(1))
        )
        #expect(response.error?.code == JSONRPCErrorCode.invalidParams.rawValue)
        #expect(response.error?.data?["reason"] == .string("params must be an object"))
    }

    @Test("methods without required params accept an empty payload")
    func methodsWithoutRequiredParamsAcceptEmptyPayloads() {
        #expect(BrokerRouter.validateParams(method: .getContacts, params: nil) == nil)
        #expect(BrokerRouter.validateParams(method: .ping, params: nil) == nil)
        #expect(
            BrokerRouter.validateParams(
                method: .captureFromShare,
                params: .object(["payload_type": .string("url"), "url": .string("https://x.test")])
            ) == nil
        )
    }

    @Test("the routable method set is exactly the RPC contract")
    func methodSetMatchesTheContract() {
        #expect(
            Set(BrokerMethod.allCases.map(\.rawValue)) == [
                "add_contact", "log_interaction", "search_network",
                "capture_from_share", "get_contacts", "ping",
            ],
            "the method set is specs/001-macos-extensions-phase1/contracts/rpc-schema.json"
        )
        #expect(BrokerMethod.ping.requiresElectron == false)
        for method in BrokerMethod.allCases where method != .ping {
            #expect(method.requiresElectron, "\(method.rawValue) must reach the single writer")
        }
    }

    @Test("the backlog is flushed before a new intent is forwarded")
    func backlogIsFlushedFirst() {
        let transport = StubElectronTransport(reachable: false)
        let queue = IntentQueue()
        let router = makeRouter(transport: transport, queue: queue)

        // Two intents pile up while Electron is closed.
        _ = router.handle(
            makeRequest(.addContact, id: .number(1), params: ["source": .string("url")])
        )
        _ = router.handle(
            makeRequest(.addContact, id: .number(2), params: ["source": .string("url")])
        )
        #expect(queue.count == 2)

        // Electron comes back; the next intent triggers the drain first.
        transport.reachable = true
        let response = router.handle(
            makeRequest(.searchNetwork, id: .number(3), params: ["query": .string("ada")])
        )

        #expect(
            transport.requests.compactMap { $0.id } == [.number(1), .number(2), .number(3)],
            "queued intents are delivered before the intent that woke the drain"
        )
        #expect(response.error == nil)
        #expect(queue.isEmpty)
    }
}
