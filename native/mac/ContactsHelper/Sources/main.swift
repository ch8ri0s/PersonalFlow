import Foundation
import Contacts

// MARK: - AnyCodableValue

enum AnyCodableValue: Decodable {
    case string(String)
    case int(Int)
    case double(Double)
    case bool(Bool)
    case array([AnyCodableValue])
    case object([String: AnyCodableValue])
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let v = try? container.decode(Bool.self) {
            self = .bool(v)
        } else if let v = try? container.decode(Int.self) {
            self = .int(v)
        } else if let v = try? container.decode(Double.self) {
            self = .double(v)
        } else if let v = try? container.decode(String.self) {
            self = .string(v)
        } else if let v = try? container.decode([AnyCodableValue].self) {
            self = .array(v)
        } else if let v = try? container.decode([String: AnyCodableValue].self) {
            self = .object(v)
        } else {
            throw DecodingError.typeMismatch(AnyCodableValue.self, .init(codingPath: decoder.codingPath, debugDescription: "Unsupported type"))
        }
    }

    var stringValue: String? {
        if case .string(let v) = self { return v }
        return nil
    }

    var objectValue: [String: AnyCodableValue]? {
        if case .object(let v) = self { return v }
        return nil
    }

    var arrayValue: [AnyCodableValue]? {
        if case .array(let v) = self { return v }
        return nil
    }

    var boolValue: Bool? {
        if case .bool(let v) = self { return v }
        return nil
    }
}

// MARK: - Request / Response

struct Request: Decodable {
    let id: String
    let method: String
    let params: [String: AnyCodableValue]?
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
    let permission: String
}

// MARK: - Contact Data Structures

struct MethodEntry: Codable {
    let method_type: String
    let subtype: String?
    let value: String
    let is_primary: Bool
}

struct AddressEntry: Codable {
    let label: String?
    let street: String?
    let city: String?
    let state: String?
    let postal_code: String?
    let country: String?
    let iso_country_code: String?
}

struct ContactRecord: Codable {
    let id: String
    let first_name: String?
    let last_name: String?
    let middle_name: String?
    let organization: String?
    let job_title: String?
    let department: String?
    let note: String?
    let birthday: String?
    let methods: [MethodEntry]
    let addresses: [AddressEntry]
}

struct DeleteResult: Codable {
    let id: String
}

struct ChangeEvent: Codable {
    let type: String  // "add", "update", "delete"
    let contact_id: String
    let contact: ContactRecord?
}

struct ChangeResult: Codable {
    let token: String?
    let full_sync: Bool
    let changes: [ChangeEvent]?
    let contacts: [ContactRecord]?
    let token_size_bytes: Int?
}

// MARK: - Shared Keys

let allContactKeys: [CNKeyDescriptor] = [
    CNContactIdentifierKey as CNKeyDescriptor,
    CNContactGivenNameKey as CNKeyDescriptor,
    CNContactFamilyNameKey as CNKeyDescriptor,
    CNContactMiddleNameKey as CNKeyDescriptor,
    CNContactOrganizationNameKey as CNKeyDescriptor,
    CNContactJobTitleKey as CNKeyDescriptor,
    CNContactDepartmentNameKey as CNKeyDescriptor,
    CNContactNoteKey as CNKeyDescriptor,
    CNContactBirthdayKey as CNKeyDescriptor,
    CNContactEmailAddressesKey as CNKeyDescriptor,
    CNContactPhoneNumbersKey as CNKeyDescriptor,
    CNContactPostalAddressesKey as CNKeyDescriptor,
    CNContactUrlAddressesKey as CNKeyDescriptor,
    CNContactDatesKey as CNKeyDescriptor,
]

// MARK: - Helpers

/// Return the iCloud container identifier, or nil if not found.
func iCloudContainerIdentifier() -> String? {
    let store = CNContactStore()
    do {
        let containers = try store.containers(matching: nil)
        // iCloud container has type .cardDAV; local is .local, Exchange is .exchange
        if let icloud = containers.first(where: { $0.type == .cardDAV }) {
            return icloud.identifier
        }
        // Fallback: default container (usually iCloud on Apple devices)
        return store.defaultContainerIdentifier()
    } catch {
        log("iCloudContainerIdentifier: error fetching containers: \(error.localizedDescription)")
        return store.defaultContainerIdentifier()
    }
}

func readLineFromStdIn() -> String? {
    return readLine()
}

/// Serializes ALL stdout writes -- RPC responses (`writeJSON`) AND the AC6
/// observer's unsolicited `writeNotification` -- through a single lock. The
/// observer callback fires on an arbitrary framework/notification-center
/// thread while the main thread may be mid-write for an RPC response;
/// without this lock the two byte streams can interleave into a single
/// corrupted line that the Node-side line-based JSON parser can't recover
/// from. NSLock (not a serial DispatchQueue) is used so this stays a plain
/// synchronous critical section callable from any thread, including the
/// notification-center thread, with no dispatch/async indirection.
let stdoutLock = NSLock()

func writeStdoutLine(_ data: Data) {
    stdoutLock.lock()
    defer { stdoutLock.unlock() }
    FileHandle.standardOutput.write(data)
    fflush(stdout)
}

func writeJSON<T: Codable>(_ payload: Response<T>) {
    let encoder = JSONEncoder()
    if let data = try? encoder.encode(payload),
       let json = String(data: data, encoding: .utf8),
       let outputData = (json + "\n").data(using: .utf8) {
        writeStdoutLine(outputData)
    }
}

func log(_ msg: String) {
    guard let data = "[ContactsHelper] \(msg)\n".data(using: .utf8) else { return }
    FileHandle.standardError.write(data)
}

func cnToRecord(_ c: CNContact) -> ContactRecord {
    var methods: [MethodEntry] = []
    for e in c.emailAddresses {
        methods.append(MethodEntry(method_type: "email", subtype: e.label, value: String(e.value), is_primary: false))
    }
    for p in c.phoneNumbers {
        methods.append(MethodEntry(method_type: "phone", subtype: p.label, value: p.value.stringValue, is_primary: false))
    }
    for u in c.urlAddresses {
        methods.append(MethodEntry(method_type: "url", subtype: u.label, value: String(u.value), is_primary: false))
    }

    var addresses: [AddressEntry] = []
    for a in c.postalAddresses {
        let addr = a.value
        addresses.append(AddressEntry(
            label: a.label,
            street: addr.street.isEmpty ? nil : addr.street,
            city: addr.city.isEmpty ? nil : addr.city,
            state: addr.state.isEmpty ? nil : addr.state,
            postal_code: addr.postalCode.isEmpty ? nil : addr.postalCode,
            country: addr.country.isEmpty ? nil : addr.country,
            iso_country_code: addr.isoCountryCode.isEmpty ? nil : addr.isoCountryCode
        ))
    }

    var birthdayStr: String? = nil
    if let bday = c.birthday {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        if let date = cal.date(from: bday) {
            let fmt = ISO8601DateFormatter()
            fmt.formatOptions = [.withFullDate]
            birthdayStr = fmt.string(from: date)
        }
    }

    return ContactRecord(
        id: c.identifier,
        first_name: c.givenName.isEmpty ? nil : c.givenName,
        last_name: c.familyName.isEmpty ? nil : c.familyName,
        middle_name: c.middleName.isEmpty ? nil : c.middleName,
        organization: c.organizationName.isEmpty ? nil : c.organizationName,
        job_title: c.jobTitle.isEmpty ? nil : c.jobTitle,
        department: c.departmentName.isEmpty ? nil : c.departmentName,
        note: c.isKeyAvailable(CNContactNoteKey) && !c.note.isEmpty ? c.note : nil,
        birthday: birthdayStr,
        methods: methods,
        addresses: addresses
    )
}

func applyFields(_ fields: [String: AnyCodableValue], to contact: CNMutableContact, guardNote: Bool = false) {
    if let v = fields["first_name"]?.stringValue { contact.givenName = v }
    if let v = fields["last_name"]?.stringValue { contact.familyName = v }
    if let v = fields["middle_name"]?.stringValue { contact.middleName = v }
    if let v = fields["organization"]?.stringValue { contact.organizationName = v }
    if let v = fields["job_title"]?.stringValue { contact.jobTitle = v }
    if let v = fields["department"]?.stringValue { contact.departmentName = v }
    if let v = fields["note"]?.stringValue {
        if guardNote {
            if contact.isKeyAvailable(CNContactNoteKey) {
                contact.note = v
            } else {
                log("applyFields: skipping note - key not available (missing entitlement?)")
            }
        } else {
            contact.note = v
        }
    }

    if let emails = fields["emails"]?.arrayValue {
        contact.emailAddresses = emails.compactMap { entry in
            guard let obj = entry.objectValue, let value = obj["value"]?.stringValue else { return nil }
            let label = obj["label"]?.stringValue ?? "other"
            return CNLabeledValue(label: label, value: value as NSString)
        }
    }

    if let phones = fields["phones"]?.arrayValue {
        contact.phoneNumbers = phones.compactMap { entry in
            guard let obj = entry.objectValue, let value = obj["value"]?.stringValue else { return nil }
            let label = obj["label"]?.stringValue ?? "other"
            return CNLabeledValue(label: label, value: CNPhoneNumber(stringValue: value))
        }
    }

    // Story 53.7 AC2: postal addresses. Mirrors the `AddressEntry` read shape
    // (`cnToRecord`) 1:1 -- same field names, so a round-tripped address that
    // was never touched by PersonalFLOW re-encodes byte-for-byte. Whole-array
    // replace, same as emails/phones above -- acceptable because it only
    // replaces the `postalAddresses` array itself, never another field.
    if let addresses = fields["addresses"]?.arrayValue {
        contact.postalAddresses = addresses.compactMap { entry in
            guard let obj = entry.objectValue else { return nil }
            let addr = CNMutablePostalAddress()
            addr.street = obj["street"]?.stringValue ?? ""
            addr.city = obj["city"]?.stringValue ?? ""
            addr.state = obj["state"]?.stringValue ?? ""
            addr.postalCode = obj["postal_code"]?.stringValue ?? ""
            addr.country = obj["country"]?.stringValue ?? ""
            if let isoCode = obj["iso_country_code"]?.stringValue {
                addr.isoCountryCode = isoCode
            }
            let label = obj["label"]?.stringValue ?? "other"
            return CNLabeledValue(label: label, value: addr)
        }
    }
}

// MARK: - Handlers

func handleStatus(_ req: Request) {
    let authStatus = CNContactStore.authorizationStatus(for: .contacts)
    let authorized = (authStatus == .authorized)
    let permissionStr: String
    switch authStatus {
    case .authorized: permissionStr = "authorized"
    case .denied: permissionStr = "denied"
    case .restricted: permissionStr = "restricted"
    default: permissionStr = "notDetermined"
    }
    let response = Response(id: req.id, success: true, data: Status(authorized: authorized, connected: authorized, permission: permissionStr), error: nil)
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
    let authStatus = CNContactStore.authorizationStatus(for: .contacts)
    let permissionStr: String
    switch authStatus {
    case .authorized: permissionStr = "authorized"
    case .denied: permissionStr = "denied"
    case .restricted: permissionStr = "restricted"
    default: permissionStr = "notDetermined"
    }
    let response = Response(id: req.id, success: true, data: Status(authorized: grantedOut, connected: grantedOut, permission: permissionStr), error: nil)
    writeJSON(response)
}

func handleList(_ req: Request) {
    let store = CNContactStore()
    let request = CNContactFetchRequest(keysToFetch: allContactKeys)
    // Filter to iCloud container only to avoid duplicates from multiple accounts
    if let containerId = iCloudContainerIdentifier() {
        request.predicate = CNContact.predicateForContactsInContainer(withIdentifier: containerId)
    }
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
    guard let id = req.params?["id"]?.stringValue else {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: "Missing id")
        writeJSON(response)
        return
    }
    let store = CNContactStore()
    do {
        let contact = try store.unifiedContact(withIdentifier: id, keysToFetch: allContactKeys)
        let record = cnToRecord(contact)
        let response = Response(id: req.id, success: true, data: record, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

func handleSearch(_ req: Request) {
    guard let query = req.params?["query"]?.stringValue, !query.isEmpty else {
        let response = Response<[ContactRecord]>(id: req.id, success: false, data: nil, error: "Missing or empty query")
        writeJSON(response)
        return
    }
    let store = CNContactStore()
    let predicate = CNContact.predicateForContacts(matchingName: query)
    do {
        let contacts = try store.unifiedContacts(matching: predicate, keysToFetch: allContactKeys)
        let results = contacts.map { cnToRecord($0) }
        let response = Response(id: req.id, success: true, data: results, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<[ContactRecord]>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

func handleCreate(_ req: Request) {
    guard let contactObj = req.params?["contact"]?.objectValue else {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: "Missing contact object")
        writeJSON(response)
        return
    }

    let mutable = CNMutableContact()
    applyFields(contactObj, to: mutable)

    let store = CNContactStore()
    let saveRequest = CNSaveRequest()
    // Story 53.5 AC3: tag PersonalFLOW's own writes so the 53.4 fetch-side
    // `excludedTransactionAuthors: ["PersonalFLOW"]` filter suppresses them
    // from re-importing as remote changes. Optional/additive: a caller that
    // doesn't pass `transactionAuthor` (the legacy write-back path predating
    // this story) keeps the exact prior (untagged) behavior.
    if let author = req.params?["transactionAuthor"]?.stringValue {
        saveRequest.transactionAuthor = author
    }
    saveRequest.add(mutable, toContainerWithIdentifier: nil)

    do {
        try store.execute(saveRequest)
        // Fetch back the created contact
        let created = try store.unifiedContact(withIdentifier: mutable.identifier, keysToFetch: allContactKeys)
        let record = cnToRecord(created)
        let response = Response(id: req.id, success: true, data: record, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

func handleUpdate(_ req: Request) {
    guard let id = req.params?["id"]?.stringValue else {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: "Missing id")
        writeJSON(response)
        return
    }
    guard let fields = req.params?["fields"]?.objectValue else {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: "Missing fields object")
        writeJSON(response)
        return
    }

    let store = CNContactStore()
    do {
        let contact = try store.unifiedContact(withIdentifier: id, keysToFetch: allContactKeys)
        guard let mutable = contact.mutableCopy() as? CNMutableContact else {
            let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: "Failed to create mutable contact copy")
            writeJSON(response)
            return
        }

        applyFields(fields, to: mutable, guardNote: true)

        let saveRequest = CNSaveRequest()
        // Story 53.5 AC3 -- see handleCreate's comment.
        if let author = req.params?["transactionAuthor"]?.stringValue {
            saveRequest.transactionAuthor = author
        }
        saveRequest.update(mutable)
        try store.execute(saveRequest)

        let updated = try store.unifiedContact(withIdentifier: id, keysToFetch: allContactKeys)
        let record = cnToRecord(updated)
        let response = Response(id: req.id, success: true, data: record, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<ContactRecord>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

func handleDelete(_ req: Request) {
    guard let id = req.params?["id"]?.stringValue else {
        let response = Response<DeleteResult>(id: req.id, success: false, data: nil, error: "Missing id")
        writeJSON(response)
        return
    }

    let store = CNContactStore()
    do {
        let keys: [CNKeyDescriptor] = [CNContactIdentifierKey as CNKeyDescriptor]
        let contact = try store.unifiedContact(withIdentifier: id, keysToFetch: keys)
        guard let mutable = contact.mutableCopy() as? CNMutableContact else {
            let response = Response<DeleteResult>(id: req.id, success: false, data: nil, error: "Failed to create mutable contact copy")
            writeJSON(response)
            return
        }

        let saveRequest = CNSaveRequest()
        // Story 53.5 AC3 -- see handleCreate's comment.
        if let author = req.params?["transactionAuthor"]?.stringValue {
            saveRequest.transactionAuthor = author
        }
        saveRequest.delete(mutable)
        try store.execute(saveRequest)

        let response = Response(id: req.id, success: true, data: DeleteResult(id: id), error: nil)
        writeJSON(response)
    } catch {
        let response = Response<DeleteResult>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

func handleGetChanges(_ req: Request) {
    let store = CNContactStore()
    let tokenStr = req.params?["token"]?.stringValue

    if tokenStr == nil || tokenStr!.isEmpty {
        // FULL SYNC: enumerate iCloud contacts, then grab the current history token
        log("getChanges: no token provided, performing full sync")
        let fetchReq = CNContactFetchRequest(keysToFetch: allContactKeys)
        // Filter to iCloud container only
        if let containerId = iCloudContainerIdentifier() {
            fetchReq.predicate = CNContact.predicateForContactsInContainer(withIdentifier: containerId)
        }
        var allContacts: [ContactRecord] = []
        do {
            try store.enumerateContacts(with: fetchReq) { contact, _ in
                allContacts.append(cnToRecord(contact))
            }
        } catch {
            let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: error.localizedDescription)
            writeJSON(response)
            return
        }

        // Read current history token (may be nil on some systems)
        let currentToken = store.currentHistoryToken
        var tokenB64: String? = nil
        var tokenSize: Int? = nil
        if let tokenData = currentToken {
            let data = try? NSKeyedArchiver.archivedData(withRootObject: tokenData, requiringSecureCoding: true)
            if let data = data {
                tokenB64 = data.base64EncodedString()
                tokenSize = data.count
                log("getChanges: full sync complete, token size = \(data.count) bytes")
            } else {
                log("getChanges: WARNING - could not archive currentHistoryToken")
            }
        } else {
            log("getChanges: WARNING - currentHistoryToken is nil after enumeration")
        }

        let result = ChangeResult(
            token: tokenB64,
            full_sync: true,
            changes: nil,
            contacts: allContacts,
            token_size_bytes: tokenSize
        )
        let response = Response(id: req.id, success: true, data: result, error: nil)
        writeJSON(response)
    } else {
        // INCREMENTAL SYNC
        log("getChanges: token provided, performing incremental sync")
        guard let tokenData = Data(base64Encoded: tokenStr!) else {
            let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: "Invalid base64 token")
            writeJSON(response)
            return
        }

        // Unarchive the token
        guard let tokenObj = try? NSKeyedUnarchiver.unarchivedObject(ofClasses: [NSData.self, NSDate.self, NSString.self, NSNumber.self, NSArray.self, NSDictionary.self], from: tokenData) else {
            let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: "Could not unarchive token - may be invalid or expired")
            writeJSON(response)
            return
        }

        let changeRequest = CNChangeHistoryFetchRequest()
        changeRequest.startingToken = tokenObj as? Data
        changeRequest.additionalContactKeyDescriptors = allContactKeys
        changeRequest.shouldUnifyResults = true

        var events: [ChangeEvent] = []

        // CNContactStore.enumerator(for:) is marked unavailable in Swift.
        // Use performSelector to call it from ObjC runtime as a workaround.
        do {
            let sel = NSSelectorFromString("enumeratorForChangeHistoryFetchRequest:error:")
            guard store.responds(to: sel) else {
                // Fallback: if the ObjC method isn't available, do a full sync instead
                log("getChanges: enumerator method not available, falling back to full sync")
                let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: "CNChangeHistoryFetchRequest enumerator not available on this OS version")
                writeJSON(response)
                return
            }

            // Use the Objective-C performSelector approach via NSObject
            var error: NSError?
            let resultPtr = withUnsafeMutablePointer(to: &error) { errPtr -> Unmanaged<AnyObject>? in
                let invocation = (store as NSObject).method(for: sel)
                typealias Function = @convention(c) (AnyObject, Selector, AnyObject, UnsafeMutablePointer<NSError?>) -> Unmanaged<AnyObject>?
                let method = unsafeBitCast(invocation, to: Function.self)
                return method(store, sel, changeRequest, errPtr)
            }

            if let err = error {
                let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: err.localizedDescription)
                writeJSON(response)
                return
            }

            guard let fetchResult = resultPtr?.takeUnretainedValue() else {
                let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: "Failed to get change history enumerator")
                writeJSON(response)
                return
            }

            // fetchResult is a CNFetchResult<NSEnumerator>; get the .value (NSEnumerator)
            let enumerator: NSEnumerator
            if let fr = fetchResult as? NSObject, fr.responds(to: NSSelectorFromString("value")),
               let val = fr.value(forKey: "value") as? NSEnumerator {
                enumerator = val
            } else if let directEnum = fetchResult as? NSEnumerator {
                enumerator = directEnum
            } else {
                let response = Response<ChangeResult>(id: req.id, success: false, data: nil, error: "Failed to extract enumerator from change history result")
                writeJSON(response)
                return
            }

            while let item = enumerator.nextObject() {
                if let addEvent = item as? CNChangeHistoryAddContactEvent {
                    let record = cnToRecord(addEvent.contact)
                    events.append(ChangeEvent(type: "add", contact_id: addEvent.contact.identifier, contact: record))
                } else if let updateEvent = item as? CNChangeHistoryUpdateContactEvent {
                    let record = cnToRecord(updateEvent.contact)
                    events.append(ChangeEvent(type: "update", contact_id: updateEvent.contact.identifier, contact: record))
                } else if let deleteEvent = item as? CNChangeHistoryDeleteContactEvent {
                    events.append(ChangeEvent(type: "delete", contact_id: deleteEvent.contactIdentifier, contact: nil))
                }
                // Ignore group/subgroup events
            }
        }

        // Get new token
        let newToken = store.currentHistoryToken
        var newTokenB64: String? = nil
        var newTokenSize: Int? = nil
        if let newTokenData = newToken {
            let data = try? NSKeyedArchiver.archivedData(withRootObject: newTokenData, requiringSecureCoding: true)
            if let data = data {
                newTokenB64 = data.base64EncodedString()
                newTokenSize = data.count
            }
        }

        log("getChanges: incremental sync found \(events.count) changes")

        let changeResult = ChangeResult(
            token: newTokenB64,
            full_sync: false,
            changes: events,
            contacts: nil,
            token_size_bytes: newTokenSize
        )
        let response = Response(id: req.id, success: true, data: changeResult, error: nil)
        writeJSON(response)
    }
}

// MARK: - Change History v2 (Story 53.4 — CNChangeHistory native capability)
//
// Story 53.4 Task 0 decision: upgrade THIS Swift subprocess rather than write
// a new ObjC++ N-API addon (full Xcode/SDK is unavailable in this build
// environment; only Command Line Tools). See the story's Dev Agent Record for
// the full rationale.
//
// This is an ADDITIVE RPC surface (method "getChangeHistory"), NOT an in-place
// rewrite of `handleGetChanges`/`getChanges` above. `handleGetChanges` is the
// live wire contract `MacContactsChangeDetector` already depends on today,
// keyed on UNIFIED contact ids (`shouldUnifyResults = true`). Flipping that in
// place to `shouldUnifyResults = false` would silently change contact
// identity for that production consumer and break it — out of scope for this
// story (project-context: "no MacContactsChangeDetector removal here — 53.6").
// So the new, per-container/typed-event/echo-suppressed behavior required by
// AC2–AC7 lives side-by-side as its own method; Story 53.5 decides how the two
// paths converge (or whether the legacy one is retired).

/// Typed change-history event (AC2). `type` is one of "add" | "update" |
/// "delete" | "dropEverything" | "group". Contact-bearing events carry the
/// per-container `container_id` (AC3); delete/dropEverything/group carry
/// none (`container_id: nil` there is legitimate -- N/A, not a miss).
///
/// P4: for "add"/"update" events, `container_id` is NEVER a silent `nil` on
/// a resolution miss -- a `nil` here would be indistinguishable from the
/// legitimate delete/dropEverything/group "not applicable" case and could
/// silently ship as if the container were simply absent, breaking 53.5's
/// per-container identity (FR-AR24) without any visible signal. When
/// resolution genuinely misses, `container_id` carries
/// `unresolvedContainerId` instead -- an explicit, documented sentinel the
/// bridge/tests can assert on.
struct ChangeHistoryEvent: Codable {
    let type: String
    let contactId: String?
    let contact: ContactRecord?
    let containerId: String?

    // Wire keys stay snake_case (JSON-RPC contract shared with the Node
    // bridge / 53.3 fixtures); Swift properties are camelCase (S115).
    private enum CodingKeys: String, CodingKey {
        case type
        case contactId = "contact_id"
        case contact
        case containerId = "container_id"
    }
}

/// P4 sentinel: marks an add/update event whose container id could not be
/// resolved (neither `CNChangeHistoryAddContactEvent.containerIdentifier`
/// nor the `ContainerLookup` fallback produced one). Distinct from `nil`,
/// which for this event type would otherwise read as "resolved to no
/// container" -- a silently-wrong, indistinguishable success case.
let unresolvedContainerId = "__container_unresolved__"

struct ChangeHistoryResult: Codable {
    let events: [ChangeHistoryEvent]
    let newToken: String?

    // Wire key stays snake_case (JSON-RPC contract with the Node bridge).
    private enum CodingKeys: String, CodingKey {
        case events
        case newToken = "new_token"
    }
}

struct Ack: Codable {
    let ok: Bool
}

/// Stable, parseable error codes (AC7) — never `CNError.localizedDescription`
/// free text for these known cases, so the Node bridge can pattern-match a
/// known code instead of string-sniffing a human-readable message.
enum ChangeHistoryErrorCode: String {
    case expired = "change-history-expired"
    case invalidAnchor = "invalid-anchor"
    case unavailable = "unavailable"
}

func writeChangeHistoryError(_ req: Request, _ code: ChangeHistoryErrorCode) {
    writeJSON(Response<ChangeHistoryResult>(id: req.id, success: false, data: nil, error: code.rawValue))
}

func currentHistoryTokenB64(_ store: CNContactStore) -> String? {
    guard let tokenData = store.currentHistoryToken,
          let data = try? NSKeyedArchiver.archivedData(withRootObject: tokenData, requiringSecureCoding: true)
    else { return nil }
    return data.base64EncodedString()
}

/// P2: reads the anchor from the FETCH RESULT's own `currentHistoryToken`
/// (`CNFetchResult<NSEnumerator>.currentHistoryToken`, confirmed non-optional
/// in the installed Contacts.framework header), NOT `store.currentHistoryToken`
/// read after the enumeration loop. Apple's documented contract is that a
/// change-history fetch result carries the anchor for THAT exact batch;
/// reading the live store token afterwards instead can race a concurrent
/// write landing between the fetch call and this read, silently advancing
/// past a change this batch never actually reported (used only by the NEW
/// `getChangeHistory` path -- the legacy `handleGetChanges` above is
/// untouched and keeps reading `store.currentHistoryToken`).
func fetchResultHistoryTokenB64(_ fetchResult: AnyObject) -> String? {
    guard let fr = fetchResult as? NSObject,
          fr.responds(to: NSSelectorFromString("currentHistoryToken")),
          let tokenData = fr.value(forKey: "currentHistoryToken") as? Data,
          let data = try? NSKeyedArchiver.archivedData(withRootObject: tokenData, requiringSecureCoding: true)
    else { return nil }
    return data.base64EncodedString()
}

/// `CNChangeHistoryAddContactEvent.containerIdentifier` is the only
/// change-history event that carries a container id directly (Update/Delete
/// contact events do not — confirmed against the installed Contacts.framework
/// headers, Open Question 2). This cache-backed lookup covers the rest via
/// `CNContainer.predicateForContainerOfContact(withIdentifier:)`, keyed by
/// contact identifier so repeated contacts in the same container cost one
/// query.
final class ContainerLookup {
    private let store: CNContactStore
    private var cache: [String: String] = [:]

    init(store: CNContactStore) {
        self.store = store
    }

    func containerId(forContactIdentifier id: String) -> String? {
        if let cached = cache[id] { return cached }
        let predicate = CNContainer.predicateForContainerOfContact(withIdentifier: id)
        guard let containers = try? store.containers(matching: predicate),
              let container = containers.first
        else { return nil }
        cache[id] = container.identifier
        return container.identifier
    }
}

/// Handles RPC method "getChangeHistory" — the Story 53.4 capability.
///
/// - AC3: `shouldUnifyResults = false` (per-container source records).
/// - AC5: `excludedTransactionAuthors = ["PersonalFLOW"]` (fetch-side echo
///   suppression only — no write/transactionAuthor path here, that's 53.5).
/// - AC4: an empty/nil `token` sets `startingToken = nil`. Per Apple's own
///   documented contract (`CNChangeHistoryFetchRequest.startingToken`: "If
///   nil, a CNChangeHistoryDropEverythingEvent will be returned, followed by
///   an add event for every contact and group currently in the database"),
///   this naturally emits the SAME `dropEverything` + full-enumeration shape
///   as an in-band DropEverything mid-stream — genuinely one code path, not a
///   separate initial-import routine.
/// - AC7: `changeHistoryExpired` / `changeHistoryInvalidAnchor` (and
///   unarchive/base64 failures) surface as typed error codes, never a thrown
///   crash or an opaque localized string.
func handleGetChangeHistory(_ req: Request) {
    let store = CNContactStore()
    let containerLookup = ContainerLookup(store: store)
    let tokenStr = req.params?["token"]?.stringValue

    var startingToken: Data?
    if let tokenStr = tokenStr, !tokenStr.isEmpty {
        guard let tokenData = Data(base64Encoded: tokenStr) else {
            log("getChangeHistory: invalid base64 token")
            writeChangeHistoryError(req, .invalidAnchor)
            return
        }
        guard
            let unarchived = try? NSKeyedUnarchiver.unarchivedObject(
                ofClasses: [NSData.self, NSDate.self, NSString.self, NSNumber.self, NSArray.self, NSDictionary.self],
                from: tokenData
            ),
            let asData = unarchived as? Data
        else {
            log("getChangeHistory: could not unarchive token")
            writeChangeHistoryError(req, .invalidAnchor)
            return
        }
        startingToken = asData
    }
    // else: nil startingToken -- see doc comment above (AC4).

    let changeRequest = CNChangeHistoryFetchRequest()
    changeRequest.startingToken = startingToken
    changeRequest.additionalContactKeyDescriptors = allContactKeys
    changeRequest.shouldUnifyResults = false
    changeRequest.excludedTransactionAuthors = ["PersonalFLOW"]
    changeRequest.includeGroupChanges = true

    let sel = NSSelectorFromString("enumeratorForChangeHistoryFetchRequest:error:")
    guard store.responds(to: sel) else {
        log("getChangeHistory: enumerator method not available on this OS version")
        writeChangeHistoryError(req, .unavailable)
        return
    }

    var nsError: NSError?
    let resultPtr = withUnsafeMutablePointer(to: &nsError) { errPtr -> Unmanaged<AnyObject>? in
        let invocation = (store as NSObject).method(for: sel)
        typealias Function = @convention(c) (AnyObject, Selector, AnyObject, UnsafeMutablePointer<NSError?>) -> Unmanaged<AnyObject>?
        let method = unsafeBitCast(invocation, to: Function.self)
        return method(store, sel, changeRequest, errPtr)
    }

    if let err = nsError {
        if let cnError = err as? CNError {
            switch cnError.code {
            case .changeHistoryExpired:
                log("getChangeHistory: token expired")
                writeChangeHistoryError(req, .expired)
                return
            case .changeHistoryInvalidAnchor:
                log("getChangeHistory: invalid anchor")
                writeChangeHistoryError(req, .invalidAnchor)
                return
            default:
                break
            }
        }
        log("getChangeHistory: fetch error: \(err.localizedDescription)")
        writeChangeHistoryError(req, .unavailable)
        return
    }

    guard let fetchResult = resultPtr?.takeUnretainedValue() else {
        writeChangeHistoryError(req, .unavailable)
        return
    }

    let enumerator: NSEnumerator
    if let fr = fetchResult as? NSObject, fr.responds(to: NSSelectorFromString("value")),
       let val = fr.value(forKey: "value") as? NSEnumerator {
        enumerator = val
    } else if let directEnum = fetchResult as? NSEnumerator {
        enumerator = directEnum
    } else {
        writeChangeHistoryError(req, .unavailable)
        return
    }

    var events: [ChangeHistoryEvent] = []
    while let item = enumerator.nextObject() {
        if let addEvent = item as? CNChangeHistoryAddContactEvent {
            let contact = addEvent.contact
            // P4: never let a resolution miss ship as a silent `nil` -- that
            // would read the same as "genuinely no container" instead of
            // "we don't actually know", which 53.5's per-container identity
            // (FR-AR24) cannot afford to trust blindly.
            let containerId = addEvent.containerIdentifier
                ?? containerLookup.containerId(forContactIdentifier: contact.identifier)
                ?? unresolvedContainerId
            events.append(ChangeHistoryEvent(type: "add", contactId: contact.identifier, contact: cnToRecord(contact), containerId: containerId))
        } else if let updateEvent = item as? CNChangeHistoryUpdateContactEvent {
            let contact = updateEvent.contact
            let containerId = containerLookup.containerId(forContactIdentifier: contact.identifier) ?? unresolvedContainerId
            events.append(ChangeHistoryEvent(type: "update", contactId: contact.identifier, contact: cnToRecord(contact), containerId: containerId))
        } else if let deleteEvent = item as? CNChangeHistoryDeleteContactEvent {
            events.append(ChangeHistoryEvent(type: "delete", contactId: deleteEvent.contactIdentifier, contact: nil, containerId: nil))
        } else if item is CNChangeHistoryDropEverythingEvent {
            events.append(ChangeHistoryEvent(type: "dropEverything", contactId: nil, contact: nil, containerId: nil))
        } else {
            // Group/subgroup change-history events (add/update/delete group,
            // member add/remove, subgroup add/remove) -- surfaced as a single
            // "group" type per AC2; downstream (53.5) may ignore them.
            events.append(ChangeHistoryEvent(type: "group", contactId: nil, contact: nil, containerId: nil))
        }
    }

    // P2/P3: the anchor comes from the FETCH RESULT itself, not
    // `store.currentHistoryToken` read after the loop (see
    // `fetchResultHistoryTokenB64` doc comment for the race this avoids).
    // The installed Contacts.framework header declares
    // `CNFetchResult.currentHistoryToken` NON-optional -- so a successful
    // (no `nsError`) change-history fetch is contractually guaranteed to
    // carry one. If it's missing anyway, that is itself the observable
    // signal of a faulted/incomplete fetch (P3): report a TYPED error
    // instead of `success: true` with a batch that may have been truncated
    // mid-stream, rather than silently claiming completeness.
    guard let newTokenB64 = fetchResultHistoryTokenB64(fetchResult) else {
        log("getChangeHistory: fetch result carried no history token after enumerating \(events.count) events -- treating as a faulted/incomplete fetch, not a partial success")
        writeChangeHistoryError(req, .unavailable)
        return
    }

    log("getChangeHistory: fetch returned \(events.count) events (token \(startingToken == nil ? "empty" : "present"))")
    let result = ChangeHistoryResult(events: events, newToken: newTokenB64)
    writeJSON(Response(id: req.id, success: true, data: result, error: nil))
}

// MARK: - Change Notification (AC6, Story 53.4)
//
// node-mac-contacts pattern: a CNContactStoreDidChange observer surfaces as a
// bare wake-up ping over the RPC channel -- never carries state. The token
// chain in handleGetChangeHistory is the only source of truth for "what
// changed"; this is purely "something changed, go check".

struct HelperNotification: Codable {
    let notification: String
}

func writeNotification(_ name: String) {
    let payload = HelperNotification(notification: name)
    let encoder = JSONEncoder()
    if let data = try? encoder.encode(payload),
       let json = String(data: data, encoding: .utf8),
       let outputData = (json + "\n").data(using: .utf8) {
        // P1: goes through the SAME stdoutLock as writeJSON -- this can fire
        // on the notification-center's delivery thread, concurrently with an
        // RPC response write on the main thread.
        writeStdoutLine(outputData)
    }
}

/// Holds the registered observer token so it can be torn down cleanly
/// (Task 2.2) instead of leaking across enable/disable cycles.
var contactStoreChangeObserver: NSObjectProtocol?

/// P5 (AC6 delivery): the main thread spends its entire life blocked inside
/// `readLineFromStdIn()` -- a plain synchronous `read()` on stdin, not a run
/// loop -- in the SHARED RPC read loop (`while let line = readLineFromStdIn()`
/// at the bottom of this file). That loop is also the live path for the
/// legacy `handleGetChanges`/`MacContactsChangeDetector` consumer, so
/// restructuring it (e.g. pumping `RunLoop.main` between reads) is explicitly
/// out of scope/risky here (guardrail: do not endanger the shared loop).
///
/// Instead, this starts a SEPARATE, dedicated background thread whose only
/// job is to keep its own run loop alive for the process's lifetime. Cocoa's
/// `CNContactStoreDidChange` delivery relies on framework/XPC plumbing that
/// needs an active run loop somewhere in the process to be pumped; giving it
/// one on an otherwise-idle thread is the lowest-risk way to give the
/// observer a chance to fire without touching the main RPC loop at all.
/// A long-interval repeating `Timer` is registered on the run loop purely so
/// `RunLoop.run()` doesn't return immediately for having no scheduled
/// sources -- it is never expected to actually fire.
///
/// HONESTY NOTE (Dev Agent Record): whether `CNContactStoreDidChange` is
/// actually delivered through this run loop has NOT been verified against a
/// real, live Contacts mutation in this sandboxed build environment (no
/// granted Contacts TCC access / no way to trigger and observe a real
/// change here). This follows the standard, commonly-documented fix for
/// "Cocoa notification never fires in a CLI tool with no run loop", but AC6
/// observer *delivery* (as opposed to registration/teardown, which IS
/// exercised by the darwin harness test) remains macOS-CI/real-hardware
/// gated and unverified here.
var notificationRunLoopThread: Thread?

func ensureNotificationRunLoopIsRunning() {
    guard notificationRunLoopThread == nil else { return } // idempotent
    let thread = Thread {
        let keepAlive = Timer(timeInterval: 3600, repeats: true) { _ in
            // Intentionally empty: this timer never does work — it exists only
            // to give RunLoop.run() a persistent input source so the thread's
            // run loop stays alive to service the CNContactStoreDidChange observer.
        }
        RunLoop.current.add(keepAlive, forMode: .default)
        RunLoop.current.run()
    }
    thread.name = "ContactsHelper.notificationRunLoop"
    thread.qualityOfService = .utility
    thread.start()
    notificationRunLoopThread = thread
    log("ensureNotificationRunLoopIsRunning: dedicated run-loop thread started (AC6 delivery aid; see doc comment)")
}

func startWatchingContactStoreChanges() {
    guard contactStoreChangeObserver == nil else { return } // idempotent
    ensureNotificationRunLoopIsRunning()
    contactStoreChangeObserver = NotificationCenter.default.addObserver(
        forName: .CNContactStoreDidChange,
        object: nil,
        queue: nil
    ) { _ in
        writeNotification("changed")
    }
    log("startWatchingContactStoreChanges: observer registered")
}

func stopWatchingContactStoreChanges() {
    guard let token = contactStoreChangeObserver else { return }
    NotificationCenter.default.removeObserver(token)
    contactStoreChangeObserver = nil
    log("stopWatchingContactStoreChanges: observer removed")
}

func handleWatchChanges(_ req: Request) {
    startWatchingContactStoreChanges()
    writeJSON(Response(id: req.id, success: true, data: Ack(ok: true), error: nil))
}

func handleUnwatchChanges(_ req: Request) {
    stopWatchingContactStoreChanges()
    writeJSON(Response(id: req.id, success: true, data: Ack(ok: true), error: nil))
}

func intParam(_ val: AnyCodableValue?) -> Int? {
    guard let v = val else { return nil }
    if case .int(let n) = v { return n }
    if case .double(let d) = v, d.isFinite { return Int(d) }
    return nil
}

func handleBulkImport(_ req: Request) {
    let store = CNContactStore()
    let rawLimit = intParam(req.params?["limit"])
    let rawOffset = intParam(req.params?["offset"]) ?? 0

    // Clamp to non-negative values to prevent range crashes
    let offset = max(rawOffset, 0)
    let limit: Int? = rawLimit.map { max($0, 1) } // treat <= 0 as 1

    // groupId filtering not yet supported — fetches all contacts
    // TODO: skip cnToRecord() for contacts before offset to reduce memory
    let request = CNContactFetchRequest(keysToFetch: allContactKeys)
    var all: [ContactRecord] = []
    do {
        try store.enumerateContacts(with: request) { contact, _ in
            all.append(cnToRecord(contact))
        }
    } catch {
        let response = Response<[ContactRecord]>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
        return
    }
    let total = all.count
    let sliced: [ContactRecord]
    if let lim = limit {
        let end = min(offset + lim, total)
        sliced = offset < total ? Array(all[offset..<end]) : []
    } else {
        sliced = offset < total ? Array(all[offset...]) : all
    }
    struct BulkResult: Codable {
        let contacts: [ContactRecord]
        let total: Int
        let hasMore: Bool
    }
    let hasMore = (limit != nil) && (offset + (limit ?? 0) < total)
    let result = BulkResult(contacts: sliced, total: total, hasMore: hasMore)
    let response = Response(id: req.id, success: true, data: result, error: nil)
    writeJSON(response)
}

func handleGetGroups(_ req: Request) {
    let store = CNContactStore()
    struct GroupRecord: Codable {
        let id: String
        let name: String
        let count: Int
    }
    do {
        let groups = try store.groups(matching: nil)
        // Count members per group using a predicate fetch
        var records: [GroupRecord] = []
        for group in groups {
            let predicate = CNContact.predicateForContactsInGroup(withIdentifier: group.identifier)
            let members = (try? store.unifiedContacts(matching: predicate, keysToFetch: [CNContactIdentifierKey as CNKeyDescriptor])) ?? []
            records.append(GroupRecord(id: group.identifier, name: group.name, count: members.count))
        }
        let response = Response(id: req.id, success: true, data: records, error: nil)
        writeJSON(response)
    } catch {
        let response = Response<[GroupRecord]>(id: req.id, success: false, data: nil, error: error.localizedDescription)
        writeJSON(response)
    }
}

// MARK: - Main Loop

while let line = readLineFromStdIn() {
    guard let data = line.data(using: .utf8) else { continue }
    let decoder = JSONDecoder()
    guard let req = try? decoder.decode(Request.self, from: data) else { continue }
    switch req.method {
    case "status": handleStatus(req)
    case "authorize": handleAuthorize(req)
    case "list": handleList(req)
    case "getById": handleGetById(req)
    case "search": handleSearch(req)
    case "create": handleCreate(req)
    case "update": handleUpdate(req)
    case "delete": handleDelete(req)
    case "getChanges": handleGetChanges(req)
    case "bulkImport": handleBulkImport(req)
    case "getGroups": handleGetGroups(req)
    case "getChangeHistory": handleGetChangeHistory(req)
    case "watchChanges": handleWatchChanges(req)
    case "unwatchChanges": handleUnwatchChanges(req)
    default:
        let response = Response<String>(id: req.id, success: false, data: nil, error: "Unknown method")
        writeJSON(response)
    }
}
