// SPDX-License-Identifier: EUPL-1.2
//
// AddContactIntent — Expose "Add contact to PersonalFlow" in Spotlight/Shortcuts.
// Epic 65, Story 65.2.

import AppIntents
import Foundation

/// Intent to add a contact to PersonalFlow from a URL or vCard.
public struct AddContactIntent: AppIntent {
    public static let title: LocalizedStringResource = "Add contact to PersonalFlow"
    public static let description: LocalizedStringResource =
        "Add a contact from a URL (LinkedIn profile, website) or vCard to your PersonalFlow network."
    public static let openAppWhenRun: Bool = false
    public static let isDiscoverable: Bool = true

    @Parameter(title: "URL or vCard")
    public var source: String

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog {
        // Validate input
        guard !source.isEmpty else {
            return .result(dialog: "Please provide a URL or vCard.")
        }

        // Validate URL format locally
        guard isValidURLOrVCard(source) else {
            return .result(dialog: "Please provide a valid URL or vCard.")
        }

        do {
            // Get broker socket path from app group
            let socketPath = try getSocketPath()
            let brokerClient = BrokerClient(socketPath: socketPath)

            // Call broker add_contact method with source parameter (required by broker)
            let params: [String: AnyCodable] = ["source": .string(source)]

            let result = try await brokerClient.call(method: "add_contact", params: params)

            // Parse response
            if let resultObj = result?.objectValue {
                if let status = resultObj["status"]?.stringValue, status == "queued" {
                    let queueDepth = resultObj["queue_depth"]?.intValue ?? 0
                    return .result(
                        dialog: "Contact queued. PersonalFlow will process it when it launches. (Queue: \(queueDepth))"
                    )
                }
            }

            return .result(
                dialog: "✓ Contact added. It will appear in PersonalFlow."
            )
        } catch let error as BrokerError {
            return .result(dialog: "Error: \(error.errorDescription ?? "Unknown error")")
        } catch {
            return .result(dialog: "An unexpected error occurred. Please try again.")
        }
    }

    // MARK: - Validation

    /// Basic URL or vCard validation.
    private func isValidURLOrVCard(_ input: String) -> Bool {
        let trimmed = input.trimmingCharacters(in: .whitespaces)

        // Check for http/https URL
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            return URL(string: trimmed) != nil
        }

        // Check for vCard format (basic)
        if trimmed.contains("BEGIN:VCARD") {
            return true
        }

        // Allow file:// URLs for vCard files
        if trimmed.hasPrefix("file://") {
            return URL(string: trimmed) != nil
        }

        return false
    }

    /// Get socket path from app group container.
    private func getSocketPath() throws -> String {
        // TODO: Read team ID from environment or Electron configuration
        // For now, use placeholder that will be set at runtime
        let teamID = ProcessInfo.processInfo.environment["PERSONALFLOW_TEAM_ID"] ?? "TEAMID"
        let groupID = "\(teamID).com.personalflow.crm.group"

        let fm = FileManager.default
        guard let container = fm.containerURL(
            forSecurityApplicationGroupIdentifier: groupID
        ) else {
            throw BrokerError.brokerNotRunning
        }

        return container.appendingPathComponent("personalflow.sock").path
    }
}
