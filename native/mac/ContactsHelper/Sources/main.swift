import Foundation
import Contacts

struct Request: Codable {
    let id: String
    let method: String
    let params: [String: String]?
}

struct Response<T: Codable>: Codable {
    let id: String
    let success: Bool
    let data: T?
    let error: String?
}

struct Status: Codable {
    let authorized: Bool
    let connected: Bool
}

struct MethodEntry: Codable {
    let method_type: String
    let subtype: String?
    let value: String
    let is_primary: Bool
}

struct ContactRecord: Codable {
    let id: String
    let first_name: String?
    let last_name: String?
    let organization: String?
    let job_title: String?
    let methods: [MethodEntry]
}

func readLineFromStdIn() -> String? {
    return readLine()
}

func writeJSON<T: Codable>(_ payload: Response<T>) {
    let encoder = JSONEncoder()
    if let data = try? encoder.encode(payload), let json = String(data: data, encoding: .utf8) {
        FileHandle.standardOutput.write((json + "\n").data(using: .utf8)!)
        fflush(stdout)
    }
}

func handleStatus(_ req: Request) {
    let authStatus = CNContactStore.authorizationStatus(for: .contacts)
    let authorized = (authStatus == .authorized)
    let response = Response(id: req.id, success: true, data: Status(authorized: authorized, connected: authorized), error: nil)
    writeJSON(response)
}

func handleAuthorize(_ req: Request) {
    let store = CNContactStore()
    let semaphore = DispatchSemaphore(value: 0)
    var grantedOut = false
    store.requestAccess(for: .contacts) { granted, _ in
        grantedOut = granted
        semaphore.signal()
    }
    _ = semaphore.wait(timeout: .now() + 30)
    let response = Response(id: req.id, success: true, data: Status(authorized: grantedOut, connected: grantedOut), error: nil)
    writeJSON(response)
}

func cnToRecord(_ c: CNContact) -> ContactRecord {
    var methods: [MethodEntry] = []
    for e in c.emailAddresses { methods.append(MethodEntry(method_type: "email", subtype: e.label, value: String(e.value), is_primary: false)) }
    for p in c.phoneNumbers { methods.append(MethodEntry(method_type: "phone", subtype: p.label, value: p.value.stringValue, is_primary: false)) }
    return ContactRecord(
        id: c.identifier,
        first_name: c.givenName,
        last_name: c.familyName,
        organization: c.organizationName,
        job_title: c.jobTitle,
        methods: methods
    )
}

func handleList(_ req: Request) {
    let store = CNContactStore()
    let keys: [CNKeyDescriptor] = [
        CNContactIdentifierKey as CNKeyDescriptor,
        CNContactGivenNameKey as CNKeyDescriptor,
        CNContactFamilyNameKey as CNKeyDescriptor,
        CNContactOrganizationNameKey as CNKeyDescriptor,
        CNContactJobTitleKey as CNKeyDescriptor,
        CNContactEmailAddressesKey as CNKeyDescriptor,
        CNContactPhoneNumbersKey as CNKeyDescriptor,
    ]
    let request = CNContactFetchRequest(keysToFetch: keys)
    var results: [ContactRecord] = []
    do {
        try store.enumerateContacts(with: request) { contact, _ in
            results.append(cnToRecord(contact))
        }
        let response = Response(id: req.id, success: true, data: results, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<[ContactRecord]>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

func handleGetById(_ req: Request) {
    guard let id = req.params?["id"] else {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: "Missing id")
        writeJSON(response)
        return
    }
    let store = CNContactStore()
    let keys: [CNKeyDescriptor] = [
        CNContactIdentifierKey as CNKeyDescriptor,
        CNContactGivenNameKey as CNKeyDescriptor,
        CNContactFamilyNameKey as CNKeyDescriptor,
        CNContactOrganizationNameKey as CNKeyDescriptor,
        CNContactJobTitleKey as CNKeyDescriptor,
        CNContactEmailAddressesKey as CNKeyDescriptor,
        CNContactPhoneNumbersKey as CNKeyDescriptor,
    ]
    do {
        let contact = try store.unifiedContact(withIdentifier: id, keysToFetch: keys)
        let record = cnToRecord(contact)
        let response = Response(id: req.id, success: true, data: record, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

// Simple loop for JSON-RPC-like stdin/stdout
while let line = readLineFromStdIn() {
    guard let data = line.data(using: .utf8) else { continue }
    let decoder = JSONDecoder()
    guard let req = try? decoder.decode(Request.self, from: data) else { continue }
    switch req.method {
    case "status": handleStatus(req)
    case "authorize": handleAuthorize(req)
    case "list": handleList(req)
    case "getById": handleGetById(req)
    default:
        let response = Response<String>(id: req.id, success: false, data: nil, error: "Unknown method")
        writeJSON(response)
    }
}


