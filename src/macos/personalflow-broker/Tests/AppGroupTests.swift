// SPDX-License-Identifier: EUPL-1.2
//
// The App Group gotcha: a non team-prefixed group id resolves a *different*
// container than the sandboxed extensions see, and the failure is silent at
// runtime. These tests pin the startup validation that turns it loud.
import Foundation
import Testing

@testable import BrokerCore

@Suite("App Group resolution")
struct AppGroupTests {
    private let base = AppGroupResolver.baseGroupIdentifier
    private let temporary = TemporaryDirectory()

    // MARK: Identifier validation

    @Test("a team-prefixed identifier is accepted and yields the team id")
    func teamPrefixedIdentifierIsAccepted() throws {
        let result = AppGroupResolver.validate(identifier: "AB12CD34EF.\(base)")
        #expect(try result.get() == "AB12CD34EF")
    }

    @Test("the bare group id is rejected — this is the silent-failure case")
    func bareGroupIdentifierIsRejected() throws {
        guard case let .failure(error) = AppGroupResolver.validate(identifier: base) else {
            Issue.record("bare group id must not be accepted")
            return
        }
        #expect(error == .missingTeamPrefix(identifier: base, expectedSuffix: base))
        #expect(
            error.description.contains("silently"),
            "the error text is the debugging aid the spec asks for"
        )
    }

    @Test("a foreign group suffix is rejected")
    func wrongSuffixIsRejected() {
        let identifier = "AB12CD34EF.com.someone.else.group"
        guard case let .failure(error) = AppGroupResolver.validate(identifier: identifier) else {
            Issue.record("expected failure")
            return
        }
        #expect(error == .unexpectedGroupSuffix(identifier: identifier, expectedSuffix: base))
    }

    @Test(
        "malformed team prefixes are rejected",
        arguments: ["SHORT", "ab12cd34ef", "AB12CD34EF12", "AB12-CD34E"]
    )
    func malformedTeamPrefixesAreRejected(prefix: String) {
        guard case let .failure(error) = AppGroupResolver.validate(identifier: "\(prefix).\(base)")
        else {
            Issue.record("prefix '\(prefix)' must be rejected")
            return
        }
        #expect(error == .malformedTeamPrefix(prefix: prefix))
    }

    @Test("team id shape check")
    func teamIdentifierShapeCheck() {
        #expect(AppGroupResolver.isPlausibleTeamIdentifier("A1B2C3D4E5"))
        #expect(AppGroupResolver.isPlausibleTeamIdentifier("1234567890"))
        #expect(AppGroupResolver.isPlausibleTeamIdentifier("a1b2c3d4e5") == false)
        #expect(AppGroupResolver.isPlausibleTeamIdentifier("") == false)
    }

    // MARK: Environment

    @Test("an explicit group id wins over a bare team id")
    func environmentPrefersExplicitGroupIdentifier() {
        let environment = [
            AppGroupResolver.groupIdentifierEnvKey: "AB12CD34EF.\(base)",
            AppGroupResolver.teamIdentifierEnvKey: "ZZZZZZZZZZ",
        ]
        #expect(
            AppGroupResolver.identifierFromEnvironment(environment) == "AB12CD34EF.\(base)"
        )
    }

    @Test("a bare team id composes the full group id")
    func environmentComposesIdentifierFromTeamID() {
        #expect(
            AppGroupResolver.identifierFromEnvironment([
                AppGroupResolver.teamIdentifierEnvKey: "AB12CD34EF"
            ]) == "AB12CD34EF.\(base)"
        )
    }

    @Test("an empty environment yields no identifier")
    func emptyEnvironmentYieldsNoIdentifier() {
        #expect(AppGroupResolver.identifierFromEnvironment([:]) == nil)
        #expect(
            AppGroupResolver.identifierFromEnvironment([
                AppGroupResolver.groupIdentifierEnvKey: "   "
            ]) == nil
        )
    }

    // MARK: Container resolution

    @Test("resolve creates the container and derives both socket paths")
    func resolveCreatesContainerAndSocketPaths() throws {
        let identifier = "AB12CD34EF.\(base)"
        let root = temporary.shortRoot
        let configuration = try AppGroupResolver.resolve(
            identifier: identifier,
            containerRoot: root
        )

        #expect(configuration.teamIdentifier == "AB12CD34EF")
        #expect(
            configuration.containerPath == (root as NSString).appendingPathComponent(identifier)
        )
        #expect(FileManager.default.fileExists(atPath: configuration.containerPath))
        #expect(configuration.socketPath.hasSuffix("/personalflow.sock"))
        #expect(
            configuration.electronSocketPath.hasSuffix("/\(AppGroupResolver.electronSocketName)"),
            "broker and Electron must not share one socket path"
        )
        #expect(configuration.socketPath != configuration.electronSocketPath)
    }

    @Test("resolve is idempotent for an existing container")
    func resolveIsIdempotent() throws {
        let identifier = "AB12CD34EF.\(base)"
        let root = temporary.shortRoot
        let first = try AppGroupResolver.resolve(identifier: identifier, containerRoot: root)
        let second = try AppGroupResolver.resolve(identifier: identifier, containerRoot: root)
        #expect(first == second)
    }

    @Test("a file where the container should be is a startup failure")
    func resolveFailsWhenContainerPathIsAFile() throws {
        let identifier = "AB12CD34EF.\(base)"
        let blocked = (temporary.path as NSString).appendingPathComponent(identifier)
        FileManager.default.createFile(atPath: blocked, contents: Data("not a dir".utf8))

        do {
            _ = try AppGroupResolver.resolve(identifier: identifier, containerRoot: temporary.path)
            Issue.record("expected containerUnavailable")
        } catch let error as AppGroupError {
            guard case let .containerUnavailable(path, _) = error else {
                Issue.record("expected containerUnavailable, got \(error)")
                return
            }
            #expect(path == blocked)
        }
    }

    @Test("a container whose socket path exceeds sun_path is rejected")
    func resolveRejectsOverlongSocketPath() {
        let deep = (temporary.path as NSString)
            .appendingPathComponent(String(repeating: "d", count: 90))
        do {
            _ = try AppGroupResolver.resolve(
                identifier: "AB12CD34EF.\(base)",
                containerRoot: deep
            )
            Issue.record("expected socketPathTooLong")
        } catch let error as AppGroupError {
            guard case .socketPathTooLong = error else {
                Issue.record("expected socketPathTooLong, got \(error)")
                return
            }
        } catch {
            Issue.record("unexpected error \(error)")
        }
    }

    @Test("resolve propagates identifier validation failures")
    func resolvePropagatesValidationFailure() {
        do {
            _ = try AppGroupResolver.resolve(identifier: base, containerRoot: temporary.path)
            Issue.record("expected missingTeamPrefix")
        } catch let error as AppGroupError {
            guard case .missingTeamPrefix = error else {
                Issue.record("expected missingTeamPrefix, got \(error)")
                return
            }
        } catch {
            Issue.record("unexpected error \(error)")
        }
    }
}
