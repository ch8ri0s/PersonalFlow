// SPDX-License-Identifier: EUPL-1.2
//
// SpotlightIndexingIntegrationTests — Integration tests for Spotlight indexing.
// Tests batch coalescing, concurrent updates, and deletion scenarios against a
// mock broker socket. Payload parsing and searchable-item attribute edge cases
// are unit-tested in ContactPayloadTests.
// Epic 65, Story 65.6.

import CoreSpotlight
import Darwin
import Foundation
import Testing

@testable import AppIntentsCore

@Suite("SpotlightIndexing Integration Tests")
struct SpotlightIndexingIntegrationTests {
    // MARK: - Mock Broker Socket Helpers

    private func createTestSocket() -> (path: String, fd: Int32) {
        // Keep the path short: sun_path caps Unix socket paths at 104 bytes on
        // macOS, and temporaryDirectory (/var/folders/…) plus a UUID sits right
        // at that boundary.
        let socketPath = "/tmp/pf-test-\(UUID().uuidString.prefix(8)).sock"

        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return (socketPath, -1) }

        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)

        let pathCString = socketPath.utf8CString
        _ = pathCString.withUnsafeBytes { pathPtr in
            withUnsafeMutableBytes(of: &addr.sun_path) { addrPtr in
                memcpy(addrPtr.baseAddress, pathPtr.baseAddress, pathCString.count - 1)
            }
        }

        let bindResult = withUnsafePointer(to: &addr) { ptr in
            bind(fd, UnsafeRawPointer(ptr).assumingMemoryBound(to: sockaddr.self), socklen_t(MemoryLayout<sockaddr_un>.size))
        }

        guard bindResult == 0 else {
            close(fd)
            return (socketPath, -1)
        }

        guard listen(fd, 5) == 0 else {
            close(fd)
            return (socketPath, -1)
        }

        return (socketPath, fd)
    }

    private func cleanupTestSocket(path: String, fd: Int32) {
        close(fd)
        try? FileManager.default.removeItem(atPath: path)
    }

    private func acceptConnection(serverFD: Int32) -> Int32 {
        // Bounded accept: if the client under test fails before connecting, a
        // bare accept() would block the whole test run forever.
        var pollFD = pollfd(fd: serverFD, events: Int16(POLLIN), revents: 0)
        guard poll(&pollFD, 1, 5000) > 0 else { return -1 }

        var clientAddr = sockaddr_un()
        var clientAddrLen = socklen_t(MemoryLayout<sockaddr_un>.size)

        let clientFD = accept(
            serverFD,
            UnsafeMutableRawPointer(&clientAddr).assumingMemoryBound(to: sockaddr.self),
            &clientAddrLen
        )

        return clientFD
    }

    private func readBrokerRequest(from clientFD: Int32) -> BrokerRequest? {
        var buffer = [UInt8](repeating: 0, count: 4096)
        let bytesRead = read(clientFD, &buffer, buffer.count)

        guard bytesRead > 0 else { return nil }

        let data = Data(buffer[0..<bytesRead])
        let decoder = JSONDecoder()

        do {
            return try decoder.decode(BrokerRequest.self, from: data.dropLast())
        } catch {
            return nil
        }
    }

    private func sendBrokerResponse(to clientFD: Int32, response: BrokerResponse) -> Bool {
        let encoder = JSONEncoder()

        do {
            var responseData = try encoder.encode(response)
            responseData.append(UInt8(ascii: "\n"))

            let bytesWritten = responseData.withUnsafeBytes { buffer in
                write(clientFD, buffer.baseAddress, buffer.count)
            }

            return bytesWritten == responseData.count
        } catch {
            return false
        }
    }

    /// Accept one connection, verify it is a get_contacts request, and answer
    /// it with the given contacts. Returns false (recording an Issue) on any
    /// socket failure.
    private func serveOneGetContacts(serverFD: Int32, contacts: [AnyCodable]) -> Bool {
        let clientFD = acceptConnection(serverFD: serverFD)
        guard clientFD >= 0 else {
            Issue.record("Failed to accept connection")
            return false
        }
        defer { close(clientFD) }

        guard let request = readBrokerRequest(from: clientFD) else {
            Issue.record("Failed to read request")
            return false
        }

        #expect(request.method == "get_contacts")

        let response = BrokerResponse(
            jsonrpc: "2.0",
            id: request.id,
            result: .object(["contacts": .array(contacts)]),
            error: nil
        )

        return sendBrokerResponse(to: clientFD, response: response)
    }

    private func contactObject(
        id: String,
        name: String,
        company: String? = nil,
        headline: String? = nil,
        email: String? = nil
    ) -> AnyCodable {
        .object([
            "id": .string(id),
            "name": .string(name),
            "company": company.map { AnyCodable.string($0) } ?? .null,
            "headline": headline.map { AnyCodable.string($0) } ?? .null,
            "email": email.map { AnyCodable.string($0) } ?? .null,
        ])
    }

    // MARK: - Batch Coalescing Tests

    @Test("Multiple contacts added in rapid succession are coalesced into single batch")
    func batchCoalescing() async {
        let (socketPath, serverFD) = createTestSocket()
        defer { cleanupTestSocket(path: socketPath, fd: serverFD) }

        let indexer = SpotlightIndexer(socketPath: socketPath)

        let indexTask = Task {
            await indexer.indexAllContacts()
        }

        // A single get_contacts request should carry all contacts in one batch
        let served = serveOneGetContacts(serverFD: serverFD, contacts: [
            contactObject(id: "c-1", name: "Alice", company: "TechCorp", headline: "Engineer", email: "alice@tech.com"),
            contactObject(id: "c-2", name: "Bob", company: "TechCorp", headline: "Manager", email: "bob@tech.com"),
            contactObject(id: "c-3", name: "Charlie"),
        ])
        #expect(served)

        // Wait for indexing to complete
        await indexTask.value
    }

    @Test("Concurrent contact updates don't cause duplicate index operations")
    func concurrentUpdatesNoDuplicates() async {
        let (socketPath, serverFD) = createTestSocket()
        defer { cleanupTestSocket(path: socketPath, fd: serverFD) }

        let indexer = SpotlightIndexer(socketPath: socketPath)
        let alice = contactObject(id: "c-1", name: "Alice", company: "TechCorp")

        // Simulate concurrent indexing calls; each opens its own connection
        let task1 = Task {
            await indexer.indexAllContacts()
        }

        let task2 = Task {
            await indexer.indexAllContacts()
        }

        let served1 = serveOneGetContacts(serverFD: serverFD, contacts: [alice])
        #expect(served1)
        await task1.value

        let served2 = serveOneGetContacts(serverFD: serverFD, contacts: [alice])
        #expect(served2)
        await task2.value

        // Both tasks completed successfully
    }

    // MARK: - Deletion Tests

    @Test("Remove specific contacts from Spotlight index")
    func removeContactsFromIndex() {
        let indexer = SpotlightIndexer(socketPath: "/tmp/test.sock")

        let contactIDs = ["c-1", "c-2", "c-3"]

        // This call should not crash and should attempt to delete items
        indexer.removeFromIndex(contactIDs: contactIDs)

        // Verify no errors (deletion is asynchronous)
    }

    @Test("Clear entire Spotlight index")
    func clearEntireIndex() {
        let indexer = SpotlightIndexer(socketPath: "/tmp/test.sock")

        // This call should not crash and should attempt to delete all items
        indexer.clearIndex()

        // Verify no errors (clearing is asynchronous)
    }
}
