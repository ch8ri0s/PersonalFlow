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
<<<<<<< HEAD
    case plistValidationFailed(String)
=======
>>>>>>> origin/dev

    public var description: String {
        switch self {
        case let .registrationFailed(reason):
            return "launchd agent registration failed: \(reason)"
        case let .unregistrationFailed(reason):
            return "launchd agent unregistration failed: \(reason)"
<<<<<<< HEAD
        case let .plistValidationFailed(reason):
            return "launchd plist validation failed: \(reason)"
        }
    }
}

public enum PlistValidationError: Error, CustomStringConvertible {
    case notFound(path: String)
    case unreadable(path: String, reason: String)
    case malformed
    case missingKey(String)
    case invalidValue(key: String, value: String, expected: String)

    public var description: String {
        switch self {
        case let .notFound(path):
            return "Plist not found at \(path)"
        case let .unreadable(path, reason):
            return "Cannot read plist at \(path): \(reason)"
        case .malformed:
            return "Plist is malformed (invalid XML or structure)"
        case let .missingKey(key):
            return "Required plist key '\(key)' is missing"
        case let .invalidValue(key, value, expected):
            return "Plist key '\(key)' has value '\(value)' but expected '\(expected)'"
=======
>>>>>>> origin/dev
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

<<<<<<< HEAD
    /// Validates plist structure and required keys before attempting registration.
    /// Returns the resolved absolute path if valid.
    public static func validatePlist(
        at plistPath: String? = nil
    ) throws -> String {
        // Determine plist path: use provided path or search common locations
        let path: String
        if let explicit = plistPath {
            path = explicit
        } else {
            // Search in common bundle locations
            let candidates = [
                "/Applications/PersonalFLOW.app/Contents/Library/LaunchAgents/\(plistName)",
                "/usr/local/opt/personalflow/Contents/Library/LaunchAgents/\(plistName)",
            ]
            guard let found = candidates.first(where: { FileManager.default.fileExists(atPath: $0) })
            else {
                throw PlistValidationError.notFound(path: plistName)
            }
            path = found
        }

        // Verify file exists and is readable
        guard FileManager.default.fileExists(atPath: path) else {
            throw PlistValidationError.notFound(path: path)
        }

        // Parse plist
        guard let plist = NSDictionary(contentsOfFile: path) else {
            throw PlistValidationError.malformed
        }

        // Validate required keys
        let requiredKeys = ["Label", "ProgramArguments", "RunAtLoad"]
        for key in requiredKeys {
            guard plist[key] != nil else {
                throw PlistValidationError.missingKey(key)
            }
        }

        // Validate Label matches expected value
        guard let label = plist["Label"] as? String else {
            throw PlistValidationError.invalidValue(
                key: "Label",
                value: plist["Label"] as? String ?? "nil",
                expected: LaunchAgentRegistration.label
            )
        }
        guard label == LaunchAgentRegistration.label else {
            throw PlistValidationError.invalidValue(
                key: "Label",
                value: label,
                expected: LaunchAgentRegistration.label
            )
        }

        // Validate ProgramArguments is an array
        guard let args = plist["ProgramArguments"] as? [Any], !args.isEmpty else {
            throw PlistValidationError.invalidValue(
                key: "ProgramArguments",
                value: plist["ProgramArguments"] as? String ?? "nil",
                expected: "non-empty array of strings"
            )
        }

        // Validate RunAtLoad is true (required for background agent)
        guard let runAtLoad = plist["RunAtLoad"] as? Bool, runAtLoad else {
            throw PlistValidationError.invalidValue(
                key: "RunAtLoad",
                value: (plist["RunAtLoad"] as? NSNumber)?.stringValue ?? "false",
                expected: "true"
            )
        }

        return path
    }

    /// Idempotent: registering an already-enabled agent is a no-op.
    /// Pre-validates plist before attempting registration.
    @discardableResult
    public static func register() throws -> LaunchAgentStatus {
        // Validate plist before attempting registration — fail fast with clear error
        do {
            let plistPath = try validatePlist()
            BrokerLogger.shared.debug("Validated launchd plist at \(plistPath)")
        } catch let error as PlistValidationError {
            throw LaunchAgentRegistrationError.plistValidationFailed(error.description)
        }

=======
    /// Idempotent: registering an already-enabled agent is a no-op.
    @discardableResult
    public static func register() throws -> LaunchAgentStatus {
>>>>>>> origin/dev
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
