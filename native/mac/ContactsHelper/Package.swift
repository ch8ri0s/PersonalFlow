// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "ContactsHelper",
    platforms: [
        .macOS(.v12)
    ],
    products: [
        .executable(name: "ContactsHelper", targets: ["ContactsHelper"]),
    ],
    targets: [
        .executableTarget(
            name: "ContactsHelper",
            dependencies: [],
            path: "Sources"
        )
    ]
)


