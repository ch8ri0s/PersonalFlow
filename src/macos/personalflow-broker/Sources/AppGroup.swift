// SPDX-License-Identifier: EUPL-1.2
import Foundation

/// Failures that make the broker unable to expose a socket the extensions can
/// actually reach. Every one of these is fatal at startup: the whole point of
/// validating here is that a mismatched App Group fails *silently* at runtime
/// (app and extension resolve different containers and neither sees the other's
/// socket), which is otherwise only discovered late in manual testing.
public enum AppGroupError: Error, Equatable, CustomStringConvertible {
    /// Group identifier is not `TEAMID.<base group id>`.
    case missingTeamPrefix(identifier: String, expectedSuffix: String)
    /// Team prefix is present but is not a plausible 10-character Apple Team ID.
    case malformedTeamPrefix(prefix: String)
    /// Group identifier does not end in the PersonalFLOW base group id.
    case unexpectedGroupSuffix(identifier: String, expectedSuffix: String)
    /// The Group Containers directory could not be created or is not writable.
    case containerUnavailable(path: String, reason: String)
    /// Resulting socket path exceeds the `sockaddr_un.sun_path` limit.
    case socketPathTooLong(path: String, limit: Int)

    public var description: String {
        switch self {
        case let .missingTeamPrefix(identifier, expectedSuffix):
            return """
            App Group '\(identifier)' has no team prefix. A non-sandboxed \
            Electron app MUST use a team-prefixed group id \
            (TEAMID.\(expectedSuffix)) or it resolves a different container \
            than the sandboxed extensions and the socket silently never \
            appears.
            """
        case let .malformedTeamPrefix(prefix):
            return """
            App Group team prefix '\(prefix)' is not a valid Apple Team ID \
            (expected 10 uppercase alphanumeric characters).
            """
        case let .unexpectedGroupSuffix(identifier, expectedSuffix):
            return """
            App Group '\(identifier)' does not end with the PersonalFLOW base \
            group id '\(expectedSuffix)'.
            """
        case let .containerUnavailable(path, reason):
            return "App Group container '\(path)' is unavailable: \(reason)"
        case let .socketPathTooLong(path, limit):
            return """
            Unix socket path '\(path)' is \(path.utf8.count) bytes, over the \
            \(limit)-byte sun_path limit.
            """
        }
    }
}

/// Resolved, validated App Group container plus the socket endpoints inside it.
public struct AppGroupConfiguration: Equatable, Sendable {
    /// Full team-prefixed group identifier, e.g. `AB12CD34EF.com.personalflow.crm.group`.
    public let identifier: String
    /// The 10-character Apple Team ID carved off the front of `identifier`.
    public let teamIdentifier: String
    /// Absolute path of the Group Containers directory.
    public let containerPath: String

    public init(identifier: String, teamIdentifier: String, containerPath: String) {
        self.identifier = identifier
        self.teamIdentifier = teamIdentifier
        self.containerPath = containerPath
    }

    /// Socket the sandboxed extensions connect to (broker listens here).
    public var socketPath: String {
        (containerPath as NSString).appendingPathComponent(AppGroupResolver.socketName)
    }

    /// Socket the Electron main process listens on (broker connects here).
    public var electronSocketPath: String {
        (containerPath as NSString).appendingPathComponent(AppGroupResolver.electronSocketName)
    }
}

/// Resolves and validates the App Group container the broker lives in.
public enum AppGroupResolver {
    /// Base (un-prefixed) group identifier shared with the Electron app.
    public static let baseGroupIdentifier = "com.personalflow.crm.group"
    /// Socket file the extensions connect to.
    public static let socketName = "personalflow.sock"
    /// Socket file the Electron main process listens on.
    public static let electronSocketName = "personalflow-electron.sock"
    /// Environment variable used to override the group id (dev / CI / tests).
    public static let groupIdentifierEnvKey = "PERSONALFLOW_APP_GROUP_ID"
    /// Environment variable carrying just the team id (dev convenience).
    public static let teamIdentifierEnvKey = "PERSONALFLOW_TEAM_ID"

    /// `sockaddr_un.sun_path` is 104 bytes on Darwin, one of which is the
    /// terminating NUL. Paths at or beyond the limit bind to a truncated path
    /// (another silent-failure mode), so reject them up front.
    public static let socketPathByteLimit = 103

    /// Validates that `identifier` is `TEAMID.<baseGroupIdentifier>` and
    /// returns the team prefix.
    ///
    /// Deliberately strict: a bare `com.personalflow.crm.group` is the exact
    /// mistake this whole check exists to catch, so it is rejected rather than
    /// defaulted.
    public static func validate(
        identifier: String,
        baseGroupIdentifier: String = AppGroupResolver.baseGroupIdentifier
    ) -> Result<String, AppGroupError> {
        let suffix = "." + baseGroupIdentifier

        guard identifier != baseGroupIdentifier else {
            return .failure(
                .missingTeamPrefix(identifier: identifier, expectedSuffix: baseGroupIdentifier)
            )
        }
        guard identifier.hasSuffix(suffix) else {
            return .failure(
                .unexpectedGroupSuffix(identifier: identifier, expectedSuffix: baseGroupIdentifier)
            )
        }

        let prefix = String(identifier.dropLast(suffix.count))
        guard !prefix.isEmpty else {
            return .failure(
                .missingTeamPrefix(identifier: identifier, expectedSuffix: baseGroupIdentifier)
            )
        }
        guard isPlausibleTeamIdentifier(prefix) else {
            return .failure(.malformedTeamPrefix(prefix: prefix))
        }
        return .success(prefix)
    }

    /// Apple Team IDs are 10 uppercase alphanumeric characters.
    public static func isPlausibleTeamIdentifier(_ candidate: String) -> Bool {
        guard candidate.count == 10 else { return false }
        return candidate.allSatisfy { character in
            character.isNumber || (character.isLetter && character.isUppercase && character.isASCII)
        }
    }

    /// Reads the group identifier from the environment, composing it from a
    /// bare team id when only `PERSONALFLOW_TEAM_ID` is provided.
    public static func identifierFromEnvironment(
        _ environment: [String: String],
        baseGroupIdentifier: String = AppGroupResolver.baseGroupIdentifier
    ) -> String? {
        if let explicit = environment[groupIdentifierEnvKey]?.trimmingCharacters(in: .whitespaces),
            !explicit.isEmpty
        {
            return explicit
        }
        if let team = environment[teamIdentifierEnvKey]?.trimmingCharacters(in: .whitespaces),
            !team.isEmpty
        {
            return "\(team).\(baseGroupIdentifier)"
        }
        return nil
    }

    /// Validates the identifier, resolves (creating if needed) the container
    /// directory, and confirms the socket path fits in `sun_path`.
    ///
    /// - Parameters:
    ///   - identifier: team-prefixed App Group id.
    ///   - containerRoot: overrides `~/Library/Group Containers` (tests).
    ///   - fileManager: injected for testability.
    public static func resolve(
        identifier: String,
        containerRoot: String? = nil,
        fileManager: FileManager = .default,
        baseGroupIdentifier: String = AppGroupResolver.baseGroupIdentifier
    ) throws -> AppGroupConfiguration {
        let teamIdentifier: String
        switch validate(identifier: identifier, baseGroupIdentifier: baseGroupIdentifier) {
        case let .success(prefix): teamIdentifier = prefix
        case let .failure(error): throw error
        }

        let containerPath = try containerDirectory(
            identifier: identifier,
            containerRoot: containerRoot,
            fileManager: fileManager
        )

        let configuration = AppGroupConfiguration(
            identifier: identifier,
            teamIdentifier: teamIdentifier,
            containerPath: containerPath
        )

        for path in [configuration.socketPath, configuration.electronSocketPath] {
            guard path.utf8.count <= socketPathByteLimit else {
                throw AppGroupError.socketPathTooLong(path: path, limit: socketPathByteLimit)
            }
        }
        return configuration
    }

    private static func containerDirectory(
        identifier: String,
        containerRoot: String?,
        fileManager: FileManager
    ) throws -> String {
        let path: String
        if let containerRoot {
            path = (containerRoot as NSString).appendingPathComponent(identifier)
        } else if let url = fileManager.containerURL(
            forSecurityApplicationGroupIdentifier: identifier
        ) {
            // Available when the broker binary carries the App Group
            // entitlement. Preferred: this is exactly what the sandboxed
            // extensions resolve.
            path = url.path
        } else {
            // Non-entitled dev builds: fall back to the conventional location.
            // Logged by the caller so a mismatch is visible immediately.
            let groupContainers = (NSHomeDirectory() as NSString)
                .appendingPathComponent("Library/Group Containers")
            path = (groupContainers as NSString).appendingPathComponent(identifier)
        }

        var isDirectory: ObjCBool = false
        if fileManager.fileExists(atPath: path, isDirectory: &isDirectory) {
            guard isDirectory.boolValue else {
                throw AppGroupError.containerUnavailable(
                    path: path,
                    reason: "path exists but is not a directory"
                )
            }
        } else {
            do {
                try fileManager.createDirectory(
                    atPath: path,
                    withIntermediateDirectories: true,
                    attributes: [.posixPermissions: 0o700]
                )
            } catch {
                throw AppGroupError.containerUnavailable(
                    path: path,
                    reason: error.localizedDescription
                )
            }
        }

        guard fileManager.isWritableFile(atPath: path) else {
            throw AppGroupError.containerUnavailable(path: path, reason: "directory is not writable")
        }
        return path
    }
}
