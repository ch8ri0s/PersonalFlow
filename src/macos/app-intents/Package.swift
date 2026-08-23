// swift-tools-version:6.0
// SPDX-License-Identifier: EUPL-1.2
//
// App Intents for macOS — Epic 65.
//
// Exposes three intents (AddContact, LogInteraction, SearchNetwork) that surface
// in Spotlight, Shortcuts app, and Apple Intelligence. Each intent communicates
// with personalFlowBroker via JSON-RPC over Unix socket.

import PackageDescription

let package = Package(
    name: "app-intents",
    platforms: [
        // App Intents framework requires macOS 14.0+
        .macOS(.v14)
    ],
    products: [
        .library(name: "AppIntentsCore", targets: ["AppIntentsCore"]),
    ],
    dependencies: [],
    targets: [
        .target(
            name: "AppIntentsCore",
            path: "Sources",
            dependencies: []
        ),
        .testTarget(
            name: "AppIntentsCoreTests",
            dependencies: ["AppIntentsCore"],
            path: "Tests"
        ),
    ]
)
