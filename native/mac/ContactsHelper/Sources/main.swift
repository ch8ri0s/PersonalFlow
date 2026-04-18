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

func writeJSON<T: Codable>(_ payload: Response<T>) {
    let encoder = JSONEncoder()
    if let data = try? encoder.encode(payload),
       let json = String(data: data, encoding: .utf8),
       let outputData = (json + "\n").data(using: .utf8) {
        FileHandle.standardOutput.write(outputData)
        fflush(stdout)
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
    default:
        let response = Response<String>(id: req.id, success: false, data: nil, error: "Unknown method")
        writeJSON(response)
    }
}
