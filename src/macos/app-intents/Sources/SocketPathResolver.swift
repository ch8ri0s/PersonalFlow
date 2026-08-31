// SPDX-License-Identifier: EUPL-1.2
//
// SocketPathResolver — Shared broker socket path resolution for all intents.
// Epic 65.
//
// Centralized utility to eliminate duplication across intents that need to
// connect to personalFlowBroker via the App Group container socket.

import Foundation

/// Resolves the broker socket path from the App Group container.
///
/// All intents communicate with personalFlowBroker through a Unix socket
/// in the shared App Group container. This resolver encapsulates the logic:
/// - Reads team ID from environment
/// - Constructs the App Group identifier
/// - Resolves the container path
/// - Appends the socket filename
func resolveBrokerSocketPath(
    env: [String: String] = ProcessInfo.processInfo.environment
) throws -> String {
    guard let teamID = env["PERSONALFLOW_TEAM_ID"], !teamID.isEmpty else {
        throw BrokerError.brokerNotRunning
    }
    let groupID = "\(teamID).com.personalflow.crm.group"

    let fm = FileManager.default
    guard let container = fm.containerURL(
        forSecurityApplicationGroupIdentifier: groupID
    ) else {
        throw BrokerError.brokerNotRunning
    }

    return container.appendingPathComponent("personalflow.sock").path
}
