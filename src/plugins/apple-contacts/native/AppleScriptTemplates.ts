// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleScript Templates for macOS Contacts integration
 * Separated from MacContactsBridge to maintain file size limits
 */

/**
 * Script to check permission status by trying to access contacts
 */
export const PERMISSION_CHECK_SCRIPT = `
  tell application "Contacts"
    try
      set contactCount to count of people
      return "authorized"
    on error errMsg
      if errMsg contains "not allowed" or errMsg contains "permission" then
        return "denied"
      else if errMsg contains "not running" then
        return "notDetermined"
      else
        return "notDetermined"
      end if
    end try
  end tell
`;

/**
 * Script to request permission by accessing contacts
 */
export const PERMISSION_REQUEST_SCRIPT = `
  tell application "Contacts"
    try
      set contactCount to count of people
      return "authorized:" & contactCount
    on error errMsg number errNum
      return "error:" & errMsg & ":" & errNum
    end try
  end tell
`;

/**
 * Script to fetch all contacts with their details
 */
export const GET_ALL_CONTACTS_SCRIPT = `
  tell application "Contacts"
    set allPeople to every person
    set output to ""

    repeat with aPerson in allPeople
      set contactLine to ""

      -- Add ID (required)
      set contactLine to contactLine & id of aPerson & "|"

      -- Add names (handle missing values)
      if first name of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & first name of aPerson & "|"
      end if

      if last name of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & last name of aPerson & "|"
      end if

      if middle name of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & middle name of aPerson & "|"
      end if

      -- Add organization details
      if organization of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & organization of aPerson & "|"
      end if

      if job title of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & job title of aPerson & "|"
      end if

      if department of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & department of aPerson & "|"
      end if

      -- Add note
      if note of aPerson is missing value then
        set contactLine to contactLine & "|"
      else
        set contactLine to contactLine & note of aPerson & "|"
      end if

      -- Add emails (comma-separated)
      set emailStr to ""
      repeat with anEmail in emails of aPerson
        if emailStr is not "" then set emailStr to emailStr & ","
        set emailStr to emailStr & (label of anEmail & ":" & value of anEmail)
      end repeat
      set contactLine to contactLine & emailStr & "|"

      -- Add phones (comma-separated)
      set phoneStr to ""
      repeat with aPhone in phones of aPerson
        if phoneStr is not "" then set phoneStr to phoneStr & ","
        set phoneStr to phoneStr & (label of aPhone & ":" & value of aPhone)
      end repeat
      set contactLine to contactLine & phoneStr

      -- Add to output with newline
      if output is not "" then set output to output & "\\n"
      set output to output & contactLine
    end repeat

    return output
  end tell
`;

/**
 * Build script to get a single contact by ID
 */
export function buildGetContactByIdScript(escapedId: string): string {
  return `
    tell application "Contacts"
      try
        set thePerson to person id "${escapedId}"
        set contactLine to ""

        -- Add ID (required)
        set contactLine to contactLine & id of thePerson & "|"

        -- Add names (handle missing values)
        if first name of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & first name of thePerson & "|"
        end if

        if last name of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & last name of thePerson & "|"
        end if

        if middle name of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & middle name of thePerson & "|"
        end if

        -- Add organization details
        if organization of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & organization of thePerson & "|"
        end if

        if job title of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & job title of thePerson & "|"
        end if

        if department of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & department of thePerson & "|"
        end if

        -- Add note
        if note of thePerson is missing value then
          set contactLine to contactLine & "|"
        else
          set contactLine to contactLine & note of thePerson & "|"
        end if

        -- Add emails (comma-separated)
        set emailStr to ""
        repeat with anEmail in emails of thePerson
          if emailStr is not "" then set emailStr to emailStr & ","
          set emailStr to emailStr & (label of anEmail & ":" & value of anEmail)
        end repeat
        set contactLine to contactLine & emailStr & "|"

        -- Add phones (comma-separated)
        set phoneStr to ""
        repeat with aPhone in phones of thePerson
          if phoneStr is not "" then set phoneStr to phoneStr & ","
          set phoneStr to phoneStr & (label of aPhone & ":" & value of aPhone)
        end repeat
        set contactLine to contactLine & phoneStr

        return contactLine
      on error errMsg
        return "ERROR:" & errMsg
      end try
    end tell
  `;
}

/**
 * Build script to create a new contact
 */
export function buildCreateContactScript(
  properties: string,
  emailScript: string,
  phoneScript: string
): string {
  return `
    tell application "Contacts"
      set newPerson to make new person ${properties}
${emailScript}
${phoneScript}
      save
      return id of newPerson
    end tell
  `;
}

/**
 * Build script to update a contact
 */
export function buildUpdateContactScript(
  escapedId: string,
  updateCommands: string[]
): string {
  return `
    tell application "Contacts"
      set thePerson to person id "${escapedId}"
      ${updateCommands.join('\n          ')}
      save
      return id of thePerson
    end tell
  `;
}

/**
 * Build script to delete a contact
 */
export function buildDeleteContactScript(escapedId: string): string {
  return `
    tell application "Contacts"
      try
        delete person id "${escapedId}"
        save
        return "success"
      on error errMsg
        return "ERROR:" & errMsg
      end try
    end tell
  `;
}
