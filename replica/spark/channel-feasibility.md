# Channel feasibility check: Teams, Slack, WhatsApp

Verification of every fact marked `[?]` in [architecture.md](architecture.md), in the table "How each channel can feed it" and in build-order step 5 and open question 9. Researched on 2026-10-19 from public vendor docs and terms only: no sign-ins and no scraping. Pages were read as they stood on that date. Where the vendor doesn't document something, this file says so and names any secondary source it used.

Verdict key: **confirmed** (the draft was right), **corrected** (the draft was wrong or incomplete), **could not verify** (no official source found).

## Summary

| `[?]` in architecture.md                                                            | verdict                      | one line                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teams: delegated `Chat.Read` on `/me/chats` and their messages                      | confirmed, with one addition | `Chat.Read` is the least-privileged delegated scope for messages. `Chat.ReadBasic` is enough to list chats and members. Neither needs admin consent. Work or school accounts only. |
| Teams: channel messages need admin-consented scopes                                 | confirmed                    | `ChannelMessage.Read.All` (delegated) needs admin consent.                                                                                                                         |
| Slack: `im:history` / `mpim:history` (+ `channels:history`)                         | confirmed, with additions    | Also `groups:history` for private channels, plus `users:read` + `users:read.email` for emails.                                                                                     |
| Slack: history rate limits cut in 2025 for non-Marketplace apps                     | confirmed, now exact         | 1 request per minute, max 15 objects per call, for commercially distributed non-Marketplace apps created or newly installed from 2025-05-29.                                       |
| Step 5: Teams via Graph reuses the Outlook OAuth and is the cheapest live connector | corrected (partly true)      | Same identity platform and `/common` endpoint, but it needs new scopes (incremental consent), and personal Microsoft accounts can't use chat APIs at all.                          |
| Q9: Slack API terms restrict automated access                                       | corrected                    | The Slack terms don't forbid storing metadata. They require the installing org's explicit authorization, minimum-necessary retention, no LLM training and no bulk export.          |
| Q9: WhatsApp terms restrict automated access                                        | confirmed                    | Automated or unauthorized access and reverse engineering are prohibited. The terms say nothing either way about users processing their own export.                                 |

## 1. Microsoft Teams via Microsoft Graph

### Findings

**Listing chats.** `GET /me/chats` accepts delegated `Chat.ReadBasic`, `Chat.Read` or `Chat.ReadWrite`, from least to most privileged. Personal Microsoft accounts are "Not supported". `$expand=members` returns each member's `userId`, `displayName` and `email` (`aadUserConversationMember`), but **only up to 25 members per chat**, whatever `$top` says. `$top` is at most 50. The only sort is `$orderby=lastMessagePreview/createdDateTime desc`. Chats come in `oneOnOne`, `group` and `meeting` types.

**Listing messages.** `GET /me/chats/{chat-id}/messages` needs delegated **`Chat.Read`** at least (`Chat.ReadWrite` is the higher one). Personal accounts are not supported. `$top` is at most 50. `$orderby` works on `lastModifiedDateTime` (default) or `createdDateTime`, descending only. `$filter` takes `lastModifiedDateTime gt/lt` or `createdDateTime lt`, and only together with the matching `$orderby`. "The other OData query parameters are not currently supported", which **includes `$select`**. Delegated change notifications on `/chats/{id}/messages` and `/users/{id}/chats/getAllMessages` also use `Chat.Read`.

**Admin consent.** Both `Chat.Read` and `Chat.ReadBasic` show delegated "AdminConsentRequired: No". Entra's default lets users consent to any permission that doesn't need admin consent. Tenants can tighten this, though. Microsoft recommends allowing user consent only for apps from **verified publishers**, through the built-in policy `microsoft-user-default-low`. Apps that require user assignment always need admin consent.

**Channel messages.** `GET /teams/{id}/channels/{id}/messages` needs delegated **`ChannelMessage.Read.All`**, and that permission shows "AdminConsentRequired: Yes" for both delegated and application use. The application alternative, `ChannelMessage.Read.Group`, is granted per team through resource-specific consent.

**Metadata without the body.** This is **not possible server-side**: the message endpoints don't support `$select`, and every `chatMessage` carries `body`. Here is what the metadata gives:

- `id`, `chatId`, `createdDateTime`, `lastModifiedDateTime`, `deletedDateTime` and `messageType`. System events have `from: null` and a `systemEventMessage` type.
- `from.user` carries **`id` and `displayName`, but no email**. To get the email, join the user id to the chat's member list.
- `mentions` (ids of the people mentioned).
- **`replyToId` only applies to messages in channels, not chats**, so 1:1 and group chats are flat, with no thread parent.

The connector must drop `body` as soon as it receives a message, which matches the design.

**Protected APIs.** Microsoft deprecated the Teams protected-API approval process on **2023-05-18**. That process only ever applied to **application** permissions, never to delegated calls.

**Metering and licensing.** "Starting August 25, 2025, the Teams APIs are no longer metered, and no billing configuration is required." The old metered APIs (model A/B, export and `getAllMessages`) were application-permission APIs anyway. Delegated `Chat.Read` calls were never metered.

**Repo check.** The Outlook plugin's OAuth (`src/plugins/outlook/services/oauth/outlookOAuthHelpers.ts`, `src/plugins/oauth-core/providers.ts`) uses `login.microsoftonline.com/common` as a public PKCE client, with `Contacts.Read offline_access openid profile`. A Teams connector can reuse that client and token plumbing, but it must request `Chat.Read` (incremental consent), and it only works for **work or school** sign-ins.

### Sources

| fact                                                                              | source                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List chats: permissions, 25-member `$expand` cap, `$top` 50, member `email`       | [Graph v1.0: List chats](https://learn.microsoft.com/en-us/graph/api/chat-list)                                                                                                                                            |
| List chat messages: `Chat.Read`, query options, no other OData params             | [Graph v1.0: List messages in a chat](https://learn.microsoft.com/en-us/graph/api/chat-list-messages)                                                                                                                      |
| `replyToId` only applies to channel messages; `body`, `from` and other properties | [chatMessage resource](https://learn.microsoft.com/en-us/graph/api/resources/chatmessage) ([source](https://github.com/microsoftgraph/microsoft-graph-docs-contrib/blob/main/api-reference/v1.0/resources/chatmessage.md)) |
| Member `email` and `userId`                                                       | [aadUserConversationMember](https://learn.microsoft.com/en-us/graph/api/resources/aaduserconversationmember)                                                                                                               |
| Channel messages: `ChannelMessage.Read.All`                                       | [Graph v1.0: List channel messages](https://learn.microsoft.com/en-us/graph/api/channel-list-messages)                                                                                                                     |
| Admin consent flags for `Chat.Read`, `Chat.ReadBasic`, `ChannelMessage.Read.All`  | [Graph permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference)                                                                                                                               |
| User consent default, verified-publisher recommendation                           | [Entra: Configure how users consent to applications](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-user-consent)                                                                              |
| Delegated change notifications use `Chat.Read`                                    | [Get change notifications for chat messages](https://learn.microsoft.com/en-us/graph/teams-changenotifications-chatmessage)                                                                                                |
| Protected-API process deprecated 2023-05-18, application permissions only         | last version of the removed page `concepts/teams-protected-apis.md` in [microsoft-graph-docs-contrib](https://github.com/microsoftgraph/microsoft-graph-docs-contrib) (deleted 2023-06-26)                                 |
| Teams APIs not metered since 2025-08-25                                           | [Metered APIs and services in Microsoft Graph](https://learn.microsoft.com/en-us/graph/metered-api-list)                                                                                                                   |

### Not verified

- What the tenant-default "Microsoft-managed" consent policy allows today for an **unverified** multi-tenant publisher, and whether Microsoft classes `Chat.Read` as "low impact". In practice, plan for **publisher verification** (Microsoft Partner Network) or an admin-consent fallback.
- Which permission the separate `GET /chats/{id}/members` paging call needs for chats with more than 25 members. That page wasn't checked.

### Corrected row

| channel     | realistic access                                                                                                                                                                                                                                                                                   | what it yields                                                                                                                                                                                                                        | catches                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Teams chats | Graph delegated `Chat.Read` (user-consentable, no admin consent by default) on `/me/chats?$expand=members` and `/me/chats/{id}/messages`, optionally delegated change notifications; same `/common` public client as the Outlook plugin plus incremental consent; **work or school accounts only** | 1:1, group and meeting chats; members' Entra `userId`, name and **email** (25 per chat via `$expand`); per message: sender `id` and name (no email, so join to members), `createdDateTime`, `chatId`; chats are flat (no `replyToId`) | `body` always comes back (no `$select`), so drop it at the connector; channel messages need admin-consented `ChannelMessage.Read.All`; tenants may limit user consent to verified publishers, so PersonalFLOW needs publisher verification or admin consent; `$top` ≤ 50, descending order only; protected-API approval (gone 2023-05-18) and metering (gone 2025-08-25) no longer apply, and never applied to delegated calls |

## 2. Slack

### Findings

**Scopes.** `conversations.history` and `conversations.replies` need the same scope for user and bot tokens:

- `channels:history` for public channels
- `groups:history` for private channels (missing from the draft)
- `im:history` for DMs
- `mpim:history` for group DMs

Each message has `user`, `ts` (its unique id), `thread_ts` (the parent's ts), `parent_user_id` on replies, `reply_count` on parents, and `text`.

**Emails.** `users:read.email` "must be requested at the same time as `users:read`". It is required to get the `email` field from `users.info` and `users.list`, because `users:read` alone no longer returns it.

**2025 rate limits.** From the changelog of 2025-05-29:

- Commercially distributed apps that are **not approved for the Slack Marketplace** are "limited to 1 request per minute" on `conversations.history` and `conversations.replies`. The maximum and default `limit` drops to **15 objects** per call.
- New apps, and new installs of existing non-Marketplace apps, got this **immediately on 2025-05-29**.
- Existing installations of unlisted distributed apps are **not** affected.
- **Exempt:** Marketplace apps, and "internal customer-built applications", which keep Tier 3 ("50+ per minute", `limit` up to 1,000).
- The updated **API Terms** took effect immediately for apps created on or after 2025-05-29, and on **2025-06-30** for older apps. The June 30 date belongs to the terms, not to the rate limits.
- Slack doesn't define "internal customer-built" beyond contrasting it with "commercially distributed".

**Admins.** By default members can install apps without approval. Workspace Owners can switch on app approval, then pre-approve or restrict individual apps. Enterprise org owners can limit members to Marketplace apps only.

**API Terms of Service** (effective 2025-10-10):

- "API Data" explicitly "includes messages, files, metadata and other data obtained from Slack APIs".
- If the app is offered to others outside the developer's own organization, the developer "must obtain explicit authorization from the organization installing your Application for the use, processing, and storage of API Data". They must also limit "use, processing, and retention … to the minimum necessary", and may not "(A) use API Data to train a large language model; (B) bulk export Slack message and file data … or (C) use data collected from one organization to directly benefit a different organization".
- The ban on "persistent copies, archives, indexes, or long-term data stores" covers only the **Data Access API and Real-Time Search API**, not `conversations.history`.
- The app must keep a user agreement and privacy policy covering collection, use, storage and sharing.

**What this means for the design.** Storing envelope metadata locally is **not prohibited**. It counts as API Data, so it falls under the authorization and minimum-retention clauses. The no-body design fits those clauses well.

### Sources

| fact                                                 | source                                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2025 limits, dates, exemptions, API terms dates      | [Slack changelog 2025-05-29: rate limit changes for non-Marketplace apps](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps)                                                                          |
| Same limits as stated on the general rate-limit page | [Slack: Rate limits](https://docs.slack.dev/apis/web-api/rate-limits)                                                                                                                                                                       |
| History scopes and limit note                        | [conversations.history](https://docs.slack.dev/reference/methods/conversations.history)                                                                                                                                                     |
| Thread fields, same scopes                           | [conversations.replies](https://docs.slack.dev/reference/methods/conversations.replies)                                                                                                                                                     |
| Email scope                                          | [users:read.email](https://docs.slack.dev/reference/scopes/users.read.email)                                                                                                                                                                |
| API terms clauses                                    | [Slack API Terms of Service](https://slack.com/terms-of-service/api)                                                                                                                                                                        |
| Admin app approval                                   | [Manage app approval for your workspace](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace), [org-level app policies](https://slack.com/help/articles/360038559694-Set-organization-level-policies-for-apps) |

### Not verified

- Whether a **"bring your own app"** setup counts as "internal customer-built" and so keeps Tier 3 limits. In that setup each user creates a Slack app in their own workspace from a manifest PersonalFLOW ships, and pastes in its token. Slack doesn't define the term, and the API Terms' third-party clauses apply only when an app is "offered for use by others outside your organization". Ask Slack, or avoid relying on it.
- Whether `users:read.email` returns emails of **Slack Connect** (external-organization) members. Not checked.

### Corrected row

| channel | realistic access                                                                                                                                                                                         | what it yields                                                                                                                   | catches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slack   | user-token OAuth with `im:history`, `mpim:history`, `users:read` + `users:read.email` (and `channels:history` / `groups:history` only if asked), via `conversations.history` and `conversations.replies` | DMs, group DMs, threads (`ts`, `thread_ts`, `parent_user_id`, `reply_count`), sender user id, member emails through `users.info` | a commercially distributed app **not approved for the Marketplace**, created or newly installed from 2025-05-29, gets **1 request/min and ≤ 15 messages per call** on history and replies (Marketplace and internal customer-built apps keep Tier 3, 50+/min); per-workspace install, and owners can require app approval; the API Terms (2025-10-10) count metadata as API Data, so the installing org must authorize storage, retention is limited to the minimum necessary, and LLM training and bulk export are banned |

## 3. WhatsApp (personal accounts)

### Findings

**No API for personal accounts.** The Business Platform says "You must have a business portfolio to use the platform". A number registered on the Cloud API "cannot be used with WhatsApp Messenger", and a number already in use on WhatsApp must be deleted before it can be registered. So no official API reads a person's existing WhatsApp chats. **Confirmed.**

**Export, from the official Help Center as of 2026-10-19:**

| platform     | steps                                      | media                                                                  | output                                                   | notes                                                   |
| ------------ | ------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| Android      | chat > ⋮ > More > Export chat              | "Without media" or "Include media" (the most recent media is attached) | sent through the share sheet (Quick Share, Gmail, Chat…) | "can't be re-imported because it's a text file"         |
| iOS          | chat > contact or group name > Export chat | "With all media", "With selected media…" or "Without media"            | "exported as a ZIP file"                                 | "View once messages will not be exported"               |
| Mac Desktop  | chat > contact or group name > Export chat | same three choices as iOS                                              | ZIP file                                                 | view once messages not exported                         |
| Windows, Web | chat > menu > Export chat                  | "Media isn't included, unlike exporting chats on your mobile device"   | ZIP file, with "All messages" or a "Custom date range"   | "View once and disappearing messages won't be exported" |

Desktop is the only client with a **date-range** export, which makes it useful for incremental imports.

**Line format. WhatsApp doesn't document it.** The best public reference is the parsing rules of [whatsapp-chat-parser](https://github.com/Pustur/whatsapp-chat-parser) (MIT, about 216 stars, last push 2024-09). They show:

- Optional U+200E or U+200F direction marks at the start of a line.
- Optional square brackets around date and time: iOS writes `[06/03/2017, 00:45:12] Name: text`, while Android writes `06/03/2017, 00:45 - Name: text`.
- Date separators `/`, `-` or `.`, with day-first or month-first order depending on the phone's locale. The parser needs a `daysFirst` hint or a heuristic, and falls back to day-first.
- 24-hour or 12-hour time, including localized `a. m.` and `p. m.`, with seconds sometimes present.
- System lines with no author, such as `You created group "…"`.
- Multi-line messages continue on the next line without a header.
- Attachments appear as `<attached: 00000042-PHOTO-2020-06-07-15-13-20.jpg>` on iOS, or `file.ext (file attached)` on Android.
- Messages are sometimes out of chronological order.

**Senders.** The sender field is the name saved in the **exporting phone's** address book, or the phone number when the contact isn't saved. That is common knowledge, but **WhatsApp doesn't document it**, so it is marked could not verify. Either way the design's caveat ("names instead of numbers in some exports") holds.

**WhatsApp Terms.** Swiss users fall under the **European Region** terms (WhatsApp Ireland Limited, effective 2026-08-17). The FAQ "Who is providing your WhatsApp services" lists Switzerland. The non-EU terms (WhatsApp LLC, effective 2021-01-04) contain the same clauses. Under "Acceptable Use", "Harm To WhatsApp Or Our Users", the terms forbid:

- accessing or using the Services "directly, indirectly, through automated or other means" in impermissible or unauthorized ways
- creating accounts "through unauthorized or automated means"
- collecting user information "in any impermissible or unauthorized manner"
- reverse engineering, decompiling or extracting code

Under "Your Rights", "WhatsApp does not claim ownership of the information that you submit". **The terms say nothing about exporting chats or processing your own export.** Importing a file the user exported on purpose touches none of the prohibited conduct. Reading WhatsApp's local database or driving WhatsApp Web automatically would be "automated or other means" and risks a ban, so the decision to keep both off the table holds.

### Sources

| fact                                                             | source                                                                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Business Platform needs a business portfolio                     | [WhatsApp Business Platform overview](https://developers.facebook.com/docs/whatsapp/overview)                                   |
| Cloud API number can't be used with WhatsApp Messenger           | [Cloud API: phone numbers](https://developers.facebook.com/docs/whatsapp/cloud-api/phone-numbers)                               |
| Export steps per platform (Android, iOS, Web, Windows, Mac tabs) | [How to export your chat history](https://faq.whatsapp.com/1180414079177245/) (read in a browser; the page renders client-side) |
| Line format, attachment markers, date ambiguity (secondary)      | [Pustur/whatsapp-chat-parser](https://github.com/Pustur/whatsapp-chat-parser) README and `src/parser.ts`                        |
| Terms (non-EU)                                                   | [WhatsApp Terms of Service](https://www.whatsapp.com/legal/terms-of-service)                                                    |
| Terms (European Region)                                          | [WhatsApp Terms of Service, EEA](https://www.whatsapp.com/legal/terms-of-service-eea)                                           |
| Switzerland is in the European Region                            | [Who is providing your WhatsApp services](https://faq.whatsapp.com/general/26000121)                                            |

### Not verified

- **Message-count limits.** Older Help Center text, still quoted by search results, said "up to 10,000 latest messages" with media and 40,000 without. The current page no longer gives any limit, so assume a cap may exist and detect truncation by the first message's date.
- The **exact line format** per platform and locale, as noted above. Build the importer against real sample exports from each platform, and keep a locale hint as user input.
- Whether exports show **phone numbers or names**, as noted above.

### Corrected row

| channel  | realistic access                                                                                                                                                                                                                                                                         | what it yields                                                                                                                                                                            | catches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WhatsApp | **no official API for personal accounts** (the Business Platform needs a business portfolio, and its numbers can't run WhatsApp Messenger). Realistic: the user's own **Export chat** file (ZIP on iOS, Mac, Windows and Web; text through the share sheet on Android), imported locally | chat name (from the file name), sender **as saved in the exporter's contacts, or a phone number**, timestamps to the minute (seconds on some platforms), system lines, attachment markers | no message ids or reply links (derive `message_ref` from a hash of chat, time, sender and line index); date order and 12/24-hour format follow the exporting phone's locale and are **undocumented**; view-once and disappearing messages are left out, and desktop exports have no media; possible message cap; batch only, never live. The terms forbid automated or unauthorized access and reverse engineering, so reading WhatsApp's local database or automating WhatsApp Web stays off the table. Importing a user's own export is not addressed by the terms and not prohibited |

## Corrections for the prose in architecture.md

- **Build-order step 5** ("Teams chats via Graph reuses the Outlook plugin's OAuth and is the cheapest live connector"): it reuses the OAuth client and `/common` plumbing, but it needs `Chat.Read` through incremental consent. It also works **only for work or school accounts**: personal Outlook.com and Microsoft accounts have no chat API. "Cheapest" holds for engineering effort. Publisher verification may still be needed for tenants that restrict user consent.
- **Open question 9** ("Slack's API terms and WhatsApp's terms both restrict automated access to some degree"):
  - **Slack** doesn't restrict automated access as such. The real costs are the **1 request/min** history limit for non-Marketplace distributed apps, and the authorization, minimum-retention and no-LLM-training clauses.
  - **WhatsApp** does prohibit automated or unauthorized access, which is why the design is export-only. The export path itself raises no terms problem.
