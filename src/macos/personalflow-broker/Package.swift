// swift-tools-version:6.0
// SPDX-License-Identifier: EUPL-1.2
//
// personalFlowBroker — launchd agent that bridges sandboxed macOS extensions
// (App Intents, Share Extension, Spotlight) to the PersonalFLOW Electron main
// process over a single JSON-RPC 2.0 Unix domain socket.
//
// Layout note: the plan pins the source paths at `Sources/*.swift` (flat, no
// per-target subdirectory). SwiftPM allows that when both targets share
// `path: "Sources"` and the entry point is carved out with an explicit
// `sources:`/`exclude:` pair — `BrokerCore` owns every file except
// `main.swift`, the executable owns only `main.swift`. Keeping the logic in a
// library target is what makes the broker unit-testable: an executable target
// cannot be `@testable import`ed reliably.
import PackageDescription

let brokerCoreSources = [
    "AppGroup.swift",
    "BrokerLogger.swift",
    "BrokerRouter.swift",
    "ElectronBridge.swift",
    "IntentQueue.swift",
    "JSONRPC.swift",
    "LaunchAgentRegistration.swift",
    "QueueMetrics.swift",
    "SocketServer.swift",
]

let package = Package(
    name: "personalflow-broker",
    platforms: [
        // SMAppService (launchd agent registration) requires macOS 13.
        // Swift Testing framework requires macOS 14.0.
        .macOS(.v14)
    ],
    products: [
        .executable(name: "personalflowbroker", targets: ["personalflowbroker"]),
        .library(name: "BrokerCore", targets: ["BrokerCore"]),
    ],
    dependencies: [
        .package(url: "https://github.com/apple/swift-testing.git", from: "0.12.0"),
    ],
    targets: [
        .target(
            name: "BrokerCore",
            path: "Sources",
            exclude: ["main.swift"]
        ),
        .executableTarget(
            name: "personalflowbroker",
            dependencies: ["BrokerCore"],
            path: "Sources",
            exclude: brokerCoreSources,
            sources: ["main.swift"]
        ),
        .testTarget(
            name: "BrokerCoreTests",
            dependencies: [
                "BrokerCore",
                .product(name: "Testing", package: "swift-testing"),
            ],
            path: "Tests"
        ),
    ]
)

