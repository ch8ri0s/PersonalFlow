// SPDX-License-Identifier: EUPL-1.2
import Foundation
import ServiceManagement

/// Registration state of the broker's launchd agent.
public enum LaunchAgentStatus: String, Sendable {
    case notRegistered = "not_registered"
    case enabled
    case requiresApproval = "requires_approval"
    case notFound = "not_found"
    case unknown

    public var isActive: Bool { self == .enabled }
}

public enum LaunchAgentRegistrationError: Error, CustomStringConvertible {
    case registrationFailed(String)
    case unregistrationFailed(String)

    public var description: String {
        switch self {
        case let .registrationFailed(reason):
            return "launchd agent registration failed: \(reason)"
        case let .unregistrationFailed(reason):
            return "launchd agent unregistration failed: \(reason)"
        }
    }
}

/// Registers the broker with launchd through `SMAppService`.
///
/// `SMAppService` (macOS 13+) is used instead of the legacy
/// `SMJobBless`/`launchctl load` path: the plist ships inside the app bundle at
/// `Contents/Library/LaunchAgents/com.personalflow.broker.plist`, the user can
/// see and revoke the agent in System Settings → Login Items, and launchd
/// restarts the broker automatically when it dies.
///
/// Called from Electron via the broker binary's `--register` / `--unregister`
/// flags (see `src/electron/main/SMAppServiceRegistration.ts`) — Node cannot
/// call `SMAppService` directly, and shelling out to the Swift binary keeps a
/// single implementation of the registration policy.
public enum LaunchAgentRegistration {
    /// Must match the `Label` inside the bundled plist.
    public static let label = "com.personalflow.broker"
    /// Filename of the plist inside `Contents/Library/LaunchAgents/`.
    public static let plistName = "com.personalflow.broker.plist"

    private static var service: SMAppService {
        SMAppService.agent(plistName: plistName)
    }

    public static func status() -> LaunchAgentStatus {
        translate(service.status)
    }

    /// Idempotent: registering an already-enabled agent is a no-op.
    @discardableResult
    public static func register() throws -> LaunchAgentStatus {
        let service = service
        if service.status == .enabled { return .enabled }
        do {
            try service.register()
        } catch {
            throw LaunchAgentRegistrationError.registrationFailed(error.localizedDescription)
        }
        return translate(service.status)
    }

    @discardableResult
    public static func unregister() throws -> LaunchAgentStatus {
        let service = service
        if service.status == .notRegistered || service.status == .notFound {
            return translate(service.status)
        }
        do {
            try service.unregister()
        } catch {
            throw LaunchAgentRegistrationError.unregistrationFailed(error.localizedDescription)
        }
        return translate(service.status)
    }

    static func translate(_ status: SMAppService.Status) -> LaunchAgentStatus {
        switch status {
        case .notRegistered: return .notRegistered
        case .enabled: return .enabled
        case .requiresApproval: return .requiresApproval
        case .notFound: return .notFound
        @unknown default: return .unknown
        }
    }
}
