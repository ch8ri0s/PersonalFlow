import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enLocale from '../../src/renderer/src/i18n/locales/en.json';

// Initialize i18n for tests
// Exported for backward compatibility with tests that call setupI18n() directly
export function setupI18n(): void {
  // i18n.init is idempotent when already initialized
}

i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  debug: false,
  interpolation: {
    escapeValue: false,
  },
  resources: {
    en: {
      translation: {
        // Tasks (M9): the real catalog, so component tests assert real copy
        tasks: enLocale.tasks,
        // Story 72.1: "Keep private from AI assistants" — the real catalog
        aiPrivacy: enLocale.aiPrivacy,
        // Saved paths (bookmarks): the real catalog, incl. the delete confirmation
        savedPaths: enLocale.savedPaths,
        // (A duplicate `errors: enLocale.errors` stood here; the DW-234
        // assignment below is the one that applies.)
        // Story 91.4: local AI status sentences — the real catalog
        localAiStatus: enLocale.localAiStatus,
        // Story 90.3: the contacts search "more results" hint — the real catalog
        contactSearch: enLocale.contactSearch,
        // Story 90.8: the empty contacts list / graph choices and the data
        // table's translated defaults — the real catalogs
        emptyChoices: enLocale.emptyChoices,
        dataTable: enLocale.dataTable,
        // Story 90.2: the import page's export steps — the real catalog
        import: enLocale.import,
        // Story 95.1: person-to-person relation wording — the real catalog
        relationTypes: enLocale.relationTypes,
        // Story 95.4: "How can I reach {name}?" — the real catalog
        introPaths: enLocale.introPaths,
        alternatePaths: enLocale.alternatePaths,
        connectionPath: enLocale.connectionPath,
        // Import essential translations for tests
        common: {
          save: 'Save',
          cancel: 'Cancel',
          delete: 'Delete',
          edit: 'Edit',
          create: 'Create',
          loading: 'Loading...',
          previous: 'Previous',
          next: 'Next',
          error: 'Error',
          success: 'Success',
          progress: 'progress',
          refresh: 'Refresh',
          notes: 'Notes',
          dismiss: 'Dismiss',
          status: 'Status',
          close: 'Close',
        },
        updates: {
          availableTitle: 'Update Available',
          readyTitle: 'Update Ready',
          versionAvailable: 'Version {{version}} is now available.',
          downloading: 'Downloading...',
          downloadNow: 'Update Now',
          download: 'Download',
          installAndRestart: 'Install & Restart',
          readyToInstall: 'Update downloaded successfully. Ready to install.',
          installing: 'Installing...',
          viewRelease: 'View Release',
          downloadingMessage:
            "Downloading update... Please don't close the app.",
          errorOccurred: 'Update error: {{error}}',
          retry: 'Retry',
        },
        contacts: {
          title: 'Contacts',
          // Story 95.2: the profile's Relationships card — the real catalog
          relationships: enLocale.contacts.relationships,
          // Story 95.3: "I know them" and the "People I know" filter
          knowPersonally: enLocale.contacts.knowPersonally,
          filters: enLocale.contacts.filters,
          activity: {
            tabLabel: 'Activity',
            filterLabel: 'Activity types',
            kinds: {
              interaction: 'Emails & calendar',
              meeting: 'Meetings',
              note: 'Notes',
              field_update: 'Field changes',
              merge: 'Merges',
            },
            loading: 'Loading activity…',
            loadError: 'Could not load activity.',
            empty: 'No activity yet.',
            noKindsSelected: 'Select at least one activity type.',
            loadMore: 'Load more',
            loadingMore: 'Loading…',
            interaction: {
              email: 'Email',
              meeting: 'Calendar event',
              other: 'Interaction ({{type}})',
            },
            meeting: 'Meeting: {{title}}',
            meetingUntitled: 'Meeting',
            cancelled: 'Cancelled',
            note: 'Note: {{title}}',
            noteUntitled: 'Note',
            noteUnavailable: 'This note is no longer available.',
            fieldUpdate: '{{field}} changed from {{from}} to {{to}}',
            unknownField: 'A field',
            emptyValue: '—',
            merge: 'Merged {{count}} records: {{names}}',
            mergeUnnamed: 'Merged {{count}} records',
            undone: 'Undone',
          },
          tagCenterUnavailable:
            'Could not centre the graph on this tag — showing all tagged contacts instead.',
          firstName: 'First Name',
          lastName: 'Last Name',
          email: 'Email',
          phone: 'Phone',
          company: 'Company',
          jobTitle: 'Job Title',
          notes: 'Notes',
          tags: 'Tags',
          addContact: 'Add Contact',
          editContact: 'Edit Contact',
          deleteContact: 'Delete Contact',
          newContact: 'New Contact',
          // DeduplicationStep translations
          checkingDuplicates: 'Checking for duplicates...',
          searchingContacts: 'Searching contacts...',
          duplicateCheckProgress: 'Checking for duplicates...',
          duplicateCheckingProgress: 'Checking for duplicates...',
          noDuplicatesFound: 'No duplicates found',
          contactIsUnique: 'This contact is unique',
          aiVerified: 'AI verified',
          potentialDuplicatesFound: 'Potential duplicates found',
          advanced: 'Advanced',
          aiPoweredDetection: 'AI-powered detection',
          aiReasoning: 'AI Reasoning',
          emailMatches: 'Email matches',
          nameMatches: 'Name matches',
          phoneMatches: 'Phone matches',
          overallScore: 'Overall score',
          modifyDeduplicationPrompt: 'Modify Deduplication Prompt',
          customizeAiAnalysis: 'Customize AI analysis behavior',
          enterDeduplicationPrompt: 'Enter deduplication prompt...',
          updateAndReanalyze: 'Update and Reanalyze',
          resetToDefault: 'Reset to Default',
          mergeContacts: 'Merge Contacts',
          createAsNewContact: 'Create as New Contact',
          chooseDataToKeep: 'Choose which data to keep',
          selectFieldValues: 'Select the field values you want to keep',
          currentContact: 'Current Contact',
          newData: 'New Data',
          unableToCheckDuplicates: 'Unable to check for duplicates',
          retry: 'Retry',
          skipDuplicateCheck: 'Skip Duplicate Check',
          confirmMerge: 'Confirm Merge',
        },
        suggestions: {
          inbox: 'Suggestions Inbox',
          pending: 'Pending',
          deferred: 'Deferred',
          snoozed: 'Snoozed',
          approved: 'Approved',
          dismissed: 'Dismissed',
          approve: 'Approve',
          dismiss: 'Dismiss',
          defer: 'Snooze',
          contact: 'Contact',
          company: 'Company',
          email: 'Email',
          phone: 'Phone',
          relationship: 'Relationship',
          allTypes: 'All Types',
          allConfidence: 'All Confidence',
          highConfidence: 'High Confidence',
          lowConfidence: 'Low Confidence',
          sortByRelevance: 'Relevance',
          sortByConfidence: 'Confidence',
          sortByDate: 'Date',
          status: 'Status',
          type: 'Type',
          sortBy: 'Sort By',
          source: 'Source',
          filterByConfidence: 'Filter by Confidence',
          filterToolbar: 'Filter suggestions',
          selectAll: 'Select All',
          deselectAll: 'Deselect All',
          selected: '{{count}} selected',
          approveSelected: 'Approve Selected',
          dismissSelected: 'Dismiss Selected',
          tryAgain: 'Try again',
          classificationBusiness: 'Business',
          classificationPersonal: 'Personal',
          unknownContact: 'Unknown Contact',
          unknownCompany: 'Unknown Company',
          unknownEmail: 'Unknown Email',
          unknownPhone: 'Unknown Phone',
          newRelationship: 'New Relationship',
          jobChange: 'Job change',
          jobChangeTitle: 'Possible job change — verify on LinkedIn',
          jobChangeLinkedInEvidence:
            'LinkedIn: {{oldCompany}} → {{newCompany}}',
          jobChangeLinkedInEvidencePosition:
            'LinkedIn: {{oldPosition}} → {{newPosition}}',
          present: 'Present',
          employmentConflictEvidence:
            '{{extractedCompany}} ({{extractedPeriod}}) ↔ {{existingCompany}} ({{existingPeriod}})',
          unknown: 'Unknown',
          emptyPendingTitle: 'No pending suggestions',
          emptyPendingDescription:
            'AI suggestions will appear here when you import data or extract entities.',
          // Story 89.3: the tag-scan button and the pending tab's copy while
          // Gmail is hidden — the real catalog.
          scanForTags: enLocale.suggestions.scanForTags,
          scanningForTags: enLocale.suggestions.scanningForTags,
          emptyPendingAssistantTitle:
            enLocale.suggestions.emptyPendingAssistantTitle,
          emptyPendingAssistantDescription:
            enLocale.suggestions.emptyPendingAssistantDescription,
          emptyDeferredTitle: 'No snoozed suggestions',
          emptyDeferredDescription:
            'Suggestions you snooze for later review will appear here.',
          emptyApprovedTitle: 'No approved suggestions',
          emptyApprovedDescription: 'Approved suggestions will appear here.',
          emptyDismissedTitle: 'No dismissed suggestions',
          emptyDismissedDescription: 'Dismissed suggestions will appear here.',
          // Story 77.1: the agent provenance line and the From agents filter.
          agentSource: enLocale.suggestions.agentSource,
          // Story 77.2: the possible-duplicate flag and the merge review.
          duplicate: enLocale.suggestions.duplicate,
          // Story 77.4: an add-contact proposal's phones, job title, note.
          proposalFields: enLocale.suggestions.proposalFields,
          // Story 95.7: a relation an assistant proposed.
          relation: enLocale.suggestions.relation,
        },
        intelligence: {
          confidence: 'confidence',
          analysisDetails: 'Analysis Details',
          scanProgressLabel: 'Duplicate scan progress',
          scanProgressStatus: '{{percent}}% complete',
          scanProgressStatusWithStage: '{{stage}} — {{percent}}% complete',
          // Story 91.5: the palette's plain-language question sentences.
          nlQuery: enLocale.intelligence.nlQuery,
        },
        linkedinTab: {
          column: {
            open: 'Enrich',
            openLabel: 'Enrich from LinkedIn',
            title: 'LinkedIn',
            close: 'Close LinkedIn column',
            offline: 'LinkedIn needs a connection. Saved data is unchanged.',
            profileStop: 'LinkedIn profile',
          },
          review: {
            found_one: '{{count}} suggested update from LinkedIn',
            found_other: '{{count}} suggested updates from LinkedIn',
          },
          connect: {
            headline: 'Connect your LinkedIn account',
            explanation:
              "View this contact's LinkedIn profile inline. You stay signed in across app restarts.",
            cta: 'Connect LinkedIn',
            privacyNote:
              'PersonalFLOW never sees your LinkedIn credentials. You sign in directly with LinkedIn in the embedded window.',
          },
          connected: {
            placeholder:
              'Connected. Profile loading will be added in the next story.',
            signOut: 'Sign out of LinkedIn',
          },
          errors: {
            attachFailed: "Couldn't open the LinkedIn tab. Please try again.",
            signOutFailed: "Couldn't sign out. Please try again.",
          },
          chrome: {
            currentUrlLabel: 'Current page',
            saveUrl: {
              cta: 'Save this URL to contact',
              disabled: {
                notProfile: 'Open a LinkedIn profile to enable saving',
                alreadySaved: 'This URL is already saved on the contact',
              },
              confirmOverwrite: {
                title: 'Replace saved LinkedIn URL?',
                currentLabel: 'Currently saved',
                newLabel: 'About to save',
                confirm: 'Replace URL',
              },
              toast: {
                success: 'LinkedIn URL saved to contact',
                error: "Couldn't save the LinkedIn URL. Please try again.",
              },
            },
            searchInstead: {
              cta: 'Search instead',
            },
          },
          checkUpdates: {
            cta: 'Check for updates',
            disabled: {
              notProfile: 'Open a LinkedIn profile to enable updates check',
            },
            preview: {
              title: 'LinkedIn profile updates',
              currentLabel: 'Currently saved',
              linkedinLabel: 'From LinkedIn profile loaded just now',
              fieldCompany: 'Company',
              fieldJobTitle: 'Job title',
              fieldHeadline: 'Headline',
              fieldLocation: 'Location',
              upToDate: 'Contact is up to date with LinkedIn',
              applyCta: 'Apply selected updates',
              applyDisabled: 'Toggle at least one field to apply',
              dismissCta: 'Dismiss',
            },
            errors: {
              selectorFailure:
                "Couldn't read profile fields — LinkedIn may have updated their layout. Update manually instead.",
              noEmployment:
                'No active employment recorded for this contact yet — open it for editing to add company and job title.',
              checkFailed: "Couldn't check for updates. Please try again.",
              applyFailed: "Couldn't apply the update. Please try again.",
            },
            toast: {
              success: 'Contact updated from LinkedIn profile',
            },
          },
        },
        companies: {
          title: 'Companies',
          name: 'Company Name',
          domain: 'Domain',
          industry: 'Industry',
          addCompany: 'Add Company',
          deleteCompany: enLocale.companies.deleteCompany,
          deleteConfirmation: enLocale.companies.deleteConfirmation,
          deleteError: enLocale.companies.deleteError,
          deleteSelected: enLocale.companies.deleteSelected,
          deleteImpactLoading: enLocale.companies.deleteImpactLoading,
          deleteImpactUnavailable: enLocale.companies.deleteImpactUnavailable,
          deleteNoLinks: enLocale.companies.deleteNoLinks,
          deleteLinks_one: enLocale.companies.deleteLinks_one,
          deleteLinks_other: enLocale.companies.deleteLinks_other,
          deleteLinksBulk_one: enLocale.companies.deleteLinksBulk_one,
          deleteLinksBulk_other: enLocale.companies.deleteLinksBulk_other,
          deleteBulkPartial_one: enLocale.companies.deleteBulkPartial_one,
          deleteBulkPartial_other: enLocale.companies.deleteBulkPartial_other,
          selectCompany: enLocale.companies.selectCompany,
          deleteCompaniesTitle: enLocale.companies.deleteCompaniesTitle,
          deleteBulkConfirmation_one:
            enLocale.companies.deleteBulkConfirmation_one,
          deleteBulkConfirmation_other:
            enLocale.companies.deleteBulkConfirmation_other,
          companiesDeleted_one: enLocale.companies.companiesDeleted_one,
          companiesDeleted_other: enLocale.companies.companiesDeleted_other,
          actionsMenuLabel: enLocale.companies.actionsMenuLabel,
          actionsFor: enLocale.companies.actionsFor,
          openMenu: enLocale.companies.openMenu,
          viewContactsCount: enLocale.companies.viewContactsCount,
          viewDetails: enLocale.companies.viewDetails,
        },
        duplicates: {
          mergeHistory: enLocale.duplicates.mergeHistory,
          scanProgressLabel: 'Duplicate scan progress',
          scanProgressStatus: '{{percent}}% complete',
          scanProgressStatusWithStage: '{{stage}} — {{percent}}% complete',
          historicalSweep: {
            description:
              'Scan your whole existing contact list for duplicates created before deduplication was enabled.',
            run: 'Scan existing contacts',
            running: 'Scanning…',
            complete: 'Historical scan complete',
            cancelled: 'Historical scan cancelled',
            cancel: 'Cancel scan',
            summary:
              'Scanned {{scanned}} contacts — {{autoMerged}} auto-merged, {{queued}} queued for review.',
            failed:
              'The historical scan could not be completed. Please try again.',
          },
          warning: {
            title: 'Potential Duplicates Found',
            overallConfidence: 'Overall confidence: {{percent}}%',
            matchTypeExact: 'Exact',
            matchTypeSimilar: 'Similar',
            matchTypePossible: 'Possible',
            foundOneSimilar:
              'We found an existing contact that appears to be the same person.',
            foundManySimilar:
              'We found {{count}} existing contacts that may be the same person.',
            recommendMerge:
              'We recommend merging with the existing contact to avoid duplicates.',
            reviewMatches:
              'Please review the matches below and decide how to proceed.',
            similarContacts: 'Similar Contacts ({{count}})',
            selected: 'Selected: {{name}}',
            mergeHint: 'Click "Merge with Existing" to combine these contacts.',
            createAnyway: 'Create Anyway',
            merging: 'Merging...',
            mergeWithExisting: 'Merge with Existing',
          },
          review: {
            title: 'Duplicate Detection Review',
            noDuplicates: 'No Duplicates Detected',
            contactIsUnique:
              'This contact appears to be unique in your database.',
            potentialDuplicates: '{{count}} potential duplicate',
            potentialDuplicates_one: '{{count}} potential duplicate',
            potentialDuplicates_other: '{{count}} potential duplicates',
            reviewProgress: 'Review Progress',
            reviewedCount: '{{reviewed}} of {{total}} reviewed',
            newContactBeingAdded: 'New Contact Being Added',
            fieldName: 'Name',
            fieldEmail: 'Email',
            fieldPhone: 'Phone',
            fieldCompany: 'Company',
            fieldTitle: 'Title',
            fieldCreated: 'Created',
            fieldInteractions: 'Interactions',
            matchPercent: '{{percent}}% match',
            willMerge: 'Will Merge',
            skipped: 'Skipped',
            manualReview: 'Manual Review',
            fieldComparison: 'Field Comparison',
            existing: 'Existing',
            new: 'New',
            aiAnalysis: 'AI Analysis',
            embeddingSimilarity: 'Embedding Similarity',
            semanticCloseness: 'Semantic Closeness',
            contextMatch: 'Context Match',
            mergeConflicts: 'Merge Conflicts',
            recommends: 'Recommends:',
            hideDetails: 'Hide Details',
            viewDetails: 'View Details',
            viewContact: 'View Contact',
            merge: 'Merge',
            allReviewed: 'All Duplicates Reviewed',
            summary: '{{merges}} merges, {{skipped}} skipped',
            empty: '(empty)',
            mergePanel: {
              title: 'Review Match',
              whyFlagged:
                "Here's why this pair was flagged as a potential duplicate",
              tableCaption:
                "Field-by-field breakdown of why this pair was flagged, with both records' values",
              fieldColumn: 'Field',
              matchColumn: 'Match',
              agrees: 'Agrees',
              differs: 'Differs',
              missing: 'Missing',
              matchStrength: '{{percent}}% match',
              setPrimary: 'Mark "{{value}}" as primary',
              primary: 'Primary',
              confirm: 'Confirm & Merge',
              dismiss: 'Not a Duplicate',
              actionsLabel: 'Merge review actions',
              insufficientEntities:
                'This duplicate group does not have enough entities to review.',
              unsupportedGroupSize:
                'This group has more than two records. Merge is disabled here — resolve it from the full duplicate view so no records are dropped.',
              errors: {
                mergeFailed: 'Failed to merge these records',
                pinFailed:
                  'The records were merged, but one or more primary picks failed to save',
                pinPartial:
                  'The records were merged, but one or more primary picks could not be saved',
                dismissFailed: 'Failed to dismiss this duplicate pair',
              },
            },
          },
          mergeDialog: {
            title: 'Potential Duplicate Contact Detected',
            description:
              "We found {{count}} existing contact(s) that might be the same person you're trying to add.",
            newContact: 'New Contact (To Be Created)',
            existingSimilarContacts: 'Existing Similar Contacts:',
            existingContact: 'Existing Contact #{{number}}',
            match: 'Match',
            matches: 'Matches',
            mergeWithThis: 'Merge with This Contact',
            confidenceVeryHigh: 'Very High',
            confidenceHigh: 'High',
            confidenceMedium: 'Medium',
            confidenceLow: 'Low',
            veryHighSimilarity: 'Very high similarity detected ({{percent}}%)',
            reviewCarefully: 'Review carefully to avoid duplicate contacts',
            cannotProceed: 'Cannot Proceed (Too Similar)',
            createAnyway: 'Create Anyway',
          },
          preview: {
            title: 'Merge Preview',
            description: 'Review the merged contact before confirming',
            cannotMerge: 'Cannot Merge',
            warnings: 'Warnings',
            mergedContactIncludes: 'Merged contact will include:',
            fieldsFromPrimary: '{{count}} field from Entity A (Primary)',
            fieldsFromSecondary: '{{count}} field from Entity B',
            snapshotNote:
              'Entity B will be deleted after merge. A snapshot will be created for undo.',
            mergedPreview: 'Merged Contact Preview',
            empty: '(empty)',
            cancel: 'Cancel',
            confirmMerge: 'Confirm Merge',
          },
          actions: {
            merging: 'Merging...',
            refreshAria: 'Refresh duplicate detection',
            scanningAria: 'Refreshing duplicate groups...',
          },
          undo: enLocale.duplicates.undo,
        },
        merge: {
          success: {
            message: 'Successfully merged {{count}} contact(s)',
            undo: 'Undo',
            description: 'You can undo this action within 30 seconds',
          },
          error: {
            message: 'Merge failed',
            undo: 'Failed to undo merge',
          },
          undo: {
            success: 'Merge undone successfully',
            error: 'Failed to undo merge',
            warningTitle: 'Undo Merge - Post-Merge Changes Detected',
            warningDescription:
              'The merged contact has been modified since the merge. {{count}} field(s) were changed after {{lastModified}}.',
            warningProceed: 'Undo Anyway',
            warningCancel: 'Keep Merged',
            warningNote:
              'Undoing this merge will discard the post-merge changes and restore the original contacts.',
          },
          history: {
            title: 'Merge History',
            recentTitle: 'Recent Merges',
            empty: 'No merge history found',
            loadError: 'Failed to load merge history',
            restoredContacts: 'Restored {{count}} contact(s)',
          },
        },
        settings: {
          title: 'Settings',
          // Shipped strings, not a hand copy — a copy drifts (Story 69.9).
          consentDialog: enLocale.settings.consentDialog,
          // Story 6-3 AC4: database backup — the real catalog
          databaseBackup: enLocale.settings.databaseBackup,
          exportDatabaseBackup: enLocale.settings.exportDatabaseBackup,
          databaseBackupNote: enLocale.settings.databaseBackupNote,
          databaseBackupNoteEncrypted:
            enLocale.settings.databaseBackupNoteEncrypted,
          databaseBackupNoteUnencrypted:
            enLocale.settings.databaseBackupNoteUnencrypted,
          databaseBackupSaved: enLocale.settings.databaseBackupSaved,
          databaseBackupFailed: enLocale.settings.databaseBackupFailed,
          general: 'General',
          privacy: 'Privacy',
          integrations: {
            macContacts: {
              title: 'Apple Contacts',
              description:
                'Import and sync contacts from your macOS Contacts app',
              statusError: 'Failed to load Apple Contacts status',
              permissionFailed: 'Failed to request Apple Contacts permission',
              importFailed: 'Failed to import contacts from Apple Contacts',
              permissionRequired: 'Permission Required',
              permissionExplainer:
                'PersonalFLOW needs access to your Contacts to import and sync them. No data leaves your device.',
              requestPermission: 'Grant Access',
              permissionDenied: 'Access Denied',
              permissionDeniedInstructions:
                'PersonalFLOW was denied access to Contacts. Please enable it in System Settings → Privacy & Security → Contacts.',
              openSystemSettings: 'Open System Settings',
              importSection: 'Import Contacts',
              importing: 'Importing…',
              importButton: 'Import from Apple Contacts',
              importingProgress: 'Reading contacts from Apple Contacts…',
              importComplete: 'Import Complete',
              created: 'Created',
              updated: 'Updated',
              duplicatesFlagged: 'Duplicates Flagged',
              errors: 'Errors',
              reviewDuplicates: 'Review Duplicates',
              connectionStatus: 'Connection Status',
              connected: 'Connected',
              lastSync: 'Last Sync',
              recentSyncs: 'Recent Syncs ({{count}})',
              syncStatus: {
                pending: 'Pending',
                synced: 'Synced',
                conflict: 'Conflict',
                error: 'Error',
              },
              changes: {
                detected: '{{count}} contacts updated in Mac Contacts',
                notification: '{{count}} contacts updated in Mac Contacts',
                accept: 'Accept',
                ignore: 'Ignore',
                acceptAll: 'Accept All',
                ignoreAll: 'Ignore All',
                fieldChanged: 'Field Changed',
                companyChanged: 'Company Changed',
                oldValue: 'Old',
                newValue: 'New',
                noChanges: 'No pending changes detected',
                reviewTitle: 'Mac Contacts Changes',
                applied: 'Change applied successfully',
                companyTransition: 'Company transition',
                detectChanges: 'Check for Changes',
                detecting: 'Checking…',
                loading: 'Loading changes…',
                type: {
                  field_update: 'Field Update',
                  company_change: 'Company Change',
                  new_fields: 'New Data',
                  deleted: 'Deleted',
                },
                fields: {
                  given_name: 'First Name',
                  family_name: 'Last Name',
                  organization_name: 'Company',
                  job_title: 'Job Title',
                  emails: 'Email',
                  phones: 'Phone',
                },
              },
              writeBack: {
                title: 'Bidirectional Sync',
                enableLabel: 'Enable bidirectional sync (write-back)',
                enableDescription:
                  'Sync PersonalFLOW changes back to Apple Contacts',
                conflictPolicyLabel: 'Default conflict resolution',
                policyPreferLocal: 'Prefer PersonalFLOW',
                policyPreferApple: 'Prefer Apple Contacts',
                policyNewest: 'Prefer Newest',
                policyAlwaysAsk: 'Always ask',
                queueStatus: 'Write-Back Queue',
                pending: 'Pending',
                completed: 'Completed',
                failed: 'Failed',
                total: 'Total',
                processNow: 'Process Queue Now',
                retryFailed: 'Retry Failed',
                processing: 'Processing…',
                syncSuccess: '{{count}} change(s) synced to Apple Contacts',
                syncError: 'Write-back sync failed',
                retrySuccess: 'Failed items retried successfully',
                retryError: 'Retry failed',
                partialFailure:
                  '{{succeeded}} change(s) synced, {{failed}} failed',
                // Legacy aliases kept for backward compat
                queuePending: 'Pending',
                queueProcessing: 'Processing',
                queueCompleted: 'Completed',
                queueFailed: 'Failed',
                processQueue: 'Process Queue',
              },
              welcome: {
                title: 'Import Apple Contacts',
                description: 'Bring your contacts into PersonalFLOW',
                privacy:
                  'Everything stays on your Mac — no data is sent externally.',
                contactsFound: '{{count}} contacts found in Apple Contacts',
                howItWorks: "Here's what happens when you import:",
                bulletCreated: 'New contacts are created in PersonalFLOW',
                bulletMatched:
                  'Existing contacts with matching emails are updated',
                bulletReview:
                  'Similar names without email matches are flagged for review',
                importButton: 'Import Contacts',
                notNow: 'Not Now',
                footnote: 'You can always import later from Settings.',
                importing: 'Importing {{count}} contacts…',
                importComplete: 'Import Complete',
                doneButton: 'Done',
                noContacts: 'No contacts found in Apple Contacts',
                possibleDuplicates:
                  '{{count}} possible duplicates were flagged. Review them in Contacts > Duplicates.',
                reviewDuplicates: 'Review Duplicates',
                andMore: 'and {{count}} more',
              },
              contactsAvailable: '{{count}} contacts available to import',
              lastImport: 'Last import · {{time}}',
              lastSyncOp: 'Last sync · {{time}}',
              matched: 'matched',
              needsReview: 'Needs Review',
              toReview: 'to review',
              importContacts: 'Import Contacts',
              syncSettings: 'Sync Settings',
              reImportNow: 'Re-import Now',
              fullSyncLabel: 'Full Re-sync',
              fullSyncDescription:
                'Re-process all Apple Contacts to pick up any changes since the last import.',
              autoSyncLabel: 'Auto-sync',
              autoSyncDescription:
                'Automatically detect changes from Apple Contacts',
              syncHealth: {
                title: 'Sync Health',
                lastSync: 'Last sync: {{time}}',
                lastSyncNever: 'Last sync: never',
                tokenStatePresent: 'Up to date',
                tokenStateResyncPending: 'Full resync pending',
                pendingConflicts: '{{count}} conflict needs review',
                pendingConflicts_other: '{{count}} conflicts need review',
                noConflicts: 'No conflicts',
                quarantinedTitle: 'Skipped contacts',
                quarantinedCount:
                  '{{count}} contact skipped after repeated failures',
                quarantinedCount_other:
                  '{{count}} contacts skipped after repeated failures',
                noQuarantined: 'None skipped',
                retryQuarantined: 'Retry',
                retryingQuarantined: 'Retrying…',
                retryQuarantinedSuccess:
                  'Cleared {{count}} contact; a full re-sync will run next',
                retryQuarantinedSuccess_other:
                  'Cleared {{count}} contacts; a full re-sync will run next',
                retryQuarantinedNone: 'No skipped contacts to retry',
                retryQuarantinedError: 'Failed to retry skipped contacts',
              },
              conflict: {
                title: 'Resolve Sync Conflicts',
                description:
                  'Review and resolve field-by-field conflicts between PersonalFLOW and Apple Contacts',
                subtitle: '{{name}} has {{count}} conflicting field(s)',
                field: 'Field',
                personalflow: 'PersonalFLOW',
                appleContacts: 'Apple Contacts',
                resolution: 'Resolution',
                keepLocal: 'Keep PersonalFLOW',
                keepApple: 'Keep Apple',
                edit: 'Edit Manually',
                editPlaceholder: 'Enter custom value…',
                applyAllLocal: 'All PersonalFLOW',
                applyAllApple: 'All Apple',
                apply: 'Apply Resolutions',
                confirmApply: 'Confirm & Apply',
                confirmSummary:
                  'You are about to resolve {{count}} conflict(s). This action cannot be undone.',
                resolveSuccess: 'Conflicts resolved successfully',
                resolveError: 'Failed to resolve conflicts',
                fields: {
                  first_name: 'First Name',
                  last_name: 'Last Name',
                  company: 'Company',
                  job_title: 'Job Title',
                  email: 'Email',
                  phone: 'Phone',
                },
              },
              // DW-1326, shipped strings.
              privacyPane:
                enLocale.settings.integrations.macContacts.privacyPane,
            },
            // Shipped strings, not a hand copy — a copy drifts (Story 69.9).
            mcp: enLocale.settings.integrations.mcp,
            // Consent block copy on the Integrations cards (DW-258), shipped strings.
            consentRequiredMessage:
              enLocale.settings.integrations.consentRequiredMessage,
            consentNotGrantedMessage:
              enLocale.settings.integrations.consentNotGrantedMessage,
            consentUnavailableMessage:
              enLocale.settings.integrations.consentUnavailableMessage,
            // DW-308 — neutral refusal copy outside the Integrations card.
            consentInactiveMessage:
              enLocale.settings.integrations.consentInactiveMessage,
          },
          items: {
            mcpServer: {
              title: 'AI Agent Access',
              description:
                'Allow AI assistants to look up contacts from your network',
            },
          },
          applicationSettings: 'Application Settings',
          customizePreferences: 'Customize your application preferences',
          language: 'Language',
          languageDescription: 'Select your preferred display language',
          theme: 'Theme',
          lightMode: 'Light',
          darkMode: 'Dark',
          systemMode: 'System',
          themeDescription: 'Choose how PersonalFLOW appears',
          displayDensity: 'Display Density',
          displayDensityDescription:
            'Adjust spacing between interface elements',
          comfortable: 'Comfortable',
          compact: 'Compact',
          tablePagination: 'Table Pagination',
          tablePaginationDescription: 'Number of items to display per page',
          // Open at login: the real catalog
          openAtLogin: enLocale.settings.openAtLogin,
          connected: 'Connected',
          profile: {
            title: 'User Profile',
            description: 'Manage your profile information',
            name: 'Display Name',
            namePlaceholder: 'Enter your name',
            email: 'Email',
            emailPlaceholder: 'Enter your email',
            emailNote: 'Your email is stored locally and never transmitted',
            defaultName: 'User',
            noEmail: 'No email set',
            changeAvatar: 'Change avatar',
            saving: 'Saving...',
          },
          tabs: {
            general: 'General',
            profile: 'Profile',
            privacy: 'Privacy',
            integrations: 'Integrations',
            ai: 'AI & Automation',
            aiProviders: enLocale.settings.tabs.aiProviders,
            diagnostics: 'Diagnostics',
            sync: 'Synchronization',
            analytics: 'Analytics',
          },
          // Story 57.2 — mirrored from en.json so happy-dom tests assert on
          // real copy instead of raw key strings.
          diagnostics: {
            title: 'Diagnostics',
            description:
              'Local capture and sync health. Everything on this page stays on your device.',
            loading: 'Loading diagnostics…',
            refresh: 'Refresh diagnostics',
            lastReported: 'Last reported {{time}}',
            error: {
              title: 'Diagnostics unavailable',
              description:
                'The diagnostics data could not be read. Try refreshing.',
            },
            notReported: {
              title: 'Not reported yet',
              description:
                'The LinkedIn browser extension has not reported any capture diagnostics yet. Install the extension and capture a profile, then refresh.',
            },
            empty: {
              title: 'No captures recorded yet',
              description:
                'Diagnostics have been reported, but no profile captures have happened yet.',
            },
            captureHealth: {
              title: 'Capture health',
              window:
                'Based on the last {{count}} of up to {{window}} captures',
              shareValue: '{{percent}}% ({{count}})',
              selectorFailureRate: 'Selector failure rate',
              sources: {
                voyager: 'Structured capture (Voyager)',
                dom: 'Page fallback (DOM)',
                manualEdit: 'Manually edited',
              },
              driftWarning: {
                title: 'LinkedIn may have changed',
                description:
                  'Most recent captures used the page fallback instead of the structured path, so captures may degrade.',
              },
            },
            queue: {
              title: 'Offline queue',
              depth: 'Captures waiting to sync',
              overflow: {
                title: 'Some captures were dropped',
                description:
                  '{{count}} queued captures were dropped because the offline queue was full. Last occurrence: {{time}}.',
                none: 'No captures have been dropped.',
                unknownTime: 'unknown',
              },
            },
            syncHealth: {
              title: 'Connector sync health',
              description:
                'Shown per connector where the connector reports it.',
              notAvailable: 'Sync health not available for this connector',
              lastSync: 'Last sync',
              lastSyncNever: 'Never',
              tokenState: 'Sync token',
              tokenStatePresent: 'Present',
              tokenStateResyncPending: 'Full re-sync pending',
              pendingConflicts: 'Pending conflicts',
              quarantined: 'Quarantined items',
            },
            connectors: {
              appleContacts: 'Apple Contacts',
              gmail: 'Gmail',
              linkedin: 'LinkedIn',
              calendar: 'Calendar',
            },
          },
          // Story 91.10: Settings → Local AI — the real catalog
          aiProviders: enLocale.settings.aiProviders,
        },
        aiSettings: {
          gmailSyncPreview: 'Gmail & Calendar Preview',
          gmailSyncPreviewDescription:
            'Preview recent contact suggestions discovered from your connected Gmail account',
          gmailNotConnectedHint:
            'Connect your Gmail account to preview AI-powered contact suggestions.',
          connecting: 'Connecting...',
          loadingPreview: 'Loading suggestions preview...',
          noSuggestionsYet: 'No suggestions available yet',
          runScanHint: 'Run a Gmail scan to discover contacts',
          showingTopSuggestions: 'Showing top {{count}} suggestions',
          business: 'Business',
          personal: 'Personal',
          interactionCount: '{{count}}x',
        },
        navigation: {
          dashboard: 'Dashboard',
          contacts: 'Contacts',
          companies: 'Companies',
          duplicates: 'Duplicates',
          suggestions: 'AI Suggestions',
          recheckQueue: 'Re-check Queue',
          network: 'Network',
          bookmarks: 'Bookmarks',
          settings: 'Settings',
          itemWithCount_one: '{{label}}, {{count}} pending',
          itemWithCount_other: '{{label}}, {{count}} pending',
          badge: {
            pending: '{{count}} pending',
            pendingDuplicates_one: '{{count}} pending duplicate',
            pendingDuplicates_other: '{{count}} pending duplicates',
            pendingRecheck_one: '{{count}} pending re-check',
            pendingRecheck_other: '{{count}} pending re-checks',
          },
        },
        sidebar: {
          sectionViews: 'Views',
          sectionSmartLists: 'Smart Lists',
          sectionLibrary: 'Library',
          navLandmark: 'Navigation',
          region: 'Sidebar',
          pin: 'Pin sidebar',
          unpin: 'Unpin sidebar',
          pinTooNarrow: 'Window too narrow to pin',
          pinBlockedByColumn: 'Close the LinkedIn column to pin',
          pinned: 'Sidebar pinned',
          unpinned: 'Sidebar unpinned',
          expandOnHover: 'Expand sidebar on hover',
          expandOnHoverDescription:
            'Expand the rail when the pointer rests on it or keyboard focus enters it',
          firstRunHint: 'Hover the rail for labels · Pin with {{shortcut}}',
          profileSettings: 'Profile Settings',
          logout: 'Log out',
        },
        companyDuplicates: {
          panelTitle: 'Duplicate Companies',
          scanForDuplicates: 'Scan for Duplicates',
          scanning: 'Scanning...',
          cancelScan: 'Cancel',
          scanProgressStatus: '{{percent}}% complete',
          scanProgressStatusWithStage: '{{stage}} — {{percent}}% complete',
          loadingDuplicates: 'Loading duplicate companies...',
          scanningDescription:
            'Analyzing companies for potential duplicates...',
          noDuplicatesFound: 'No duplicate companies found',
          foundGroups: '{{count}} groups found',
          confidence: '{{percentage}}% match',
          members: '{{count}} companies',
          domain: 'Domain',
          noDomain: 'No domain',
          error: 'Failed to load duplicate companies',
          actions: {
            merge: 'Merge',
            skip: 'Skip',
            dismiss: 'Dismiss',
            review: 'Review',
          },
          aria: {
            duplicatePanel: 'Company duplicate detection panel',
            scanButton: 'Scan for duplicate companies',
            cancelScanButton: 'Cancel the duplicate company scan',
            scanProgress: 'Duplicate company scan progress',
            mergeButton: 'Merge duplicate companies in this group',
            skipButton: 'Skip this duplicate group for now',
            dismissButton: 'Dismiss this group as not duplicates',
            groupCard:
              'Duplicate group with {{count}} companies at {{confidence}}% confidence',
          },
        },
        activity: {
          title: 'Activity',
          activeCount: '{{count}} active',
          viewAll: 'View all activity',
          cancel: 'Cancel',
          retry: 'Retry',
          view: 'View',
          timeRemaining: '~{{minutes}}m left',
          itemsProgress: '{{processed}}/{{total}}',
          completed: 'Completed',
          failed: 'Failed',
          cancelled: 'Cancelled',
          running: 'Running',
          stage: 'Stage',
          stageOf: 'of',
          activeWorkflows: '{{count}} active workflow(s)',
          createdSuggestions: 'Created {{count}} suggestions',
          createdContacts: 'Created {{count}} contacts',
          importedContacts: 'Imported {{count}} contacts',
          dismiss: 'Dismiss',
          retrying: 'Retrying…',
          expand: 'Show details',
          collapse: 'Hide details',
          detail: {
            panelLabel: 'Progress details for {{title}}',
            completedIn: 'Completed in {{duration}}',
            itemsProcessed: '{{count}} items processed',
            seconds: '{{count}}s',
            minutes: '{{count}}m',
            minutesSeconds: '{{minutes}}m {{seconds}}s',
            stageCompleted: 'Completed',
            stageFailed: 'Failed',
            stageCancelled: 'Cancelled',
            stagePending: 'Pending',
            stageRunning: 'Running',
            stageSkipped: 'Skipped',
          },
        },
        importProgress: {
          importing: 'Importing Contacts...',
          startingImport: 'Starting import...',
          rowsProcessed: '{{processed}} of {{total}} rows processed',
          percentImported: '{{percent}}% of the rows imported',
          processed: 'Processed',
          successful: 'Successful',
          failed: 'Failed',
          timeLeft: 'Time Left',
        },
        viewMode: {
          classic: 'Classic',
          graph: 'Graph',
          toggleLabel: 'View mode',
          switchToGraph: 'Switch to Graph view',
          switchToClassic: 'Switch to Classic view',
        },
        commandPalette: {
          title: 'Command Palette',
          description:
            'Search contacts, companies or type / for commands. Use arrow keys to navigate and Enter to select.',
          searchPlaceholder:
            'Search contacts, companies or type / for commands...',
          commandPlaceholder: 'Type a command...',
          noCommandsFound: 'No commands found.',
          noContactsFound: 'No contacts found.',
          noResultsFor: 'No exact matches for "{{query}}"',
          semanticMatches: 'Similar matches',
          aiInterpretation: 'Answers to your question',
          semanticNotReady:
            'Semantic search is not ready yet, so only exact matches are shown.',
          createNewContact: 'Create new contact',
          createContactNamed: 'Create "{{name}}"',
          createCompanyNamed: 'Create company "{{name}}"',
          startTyping: 'Start typing to search contacts...',
          jobAtCompany: '{{jobTitle}} at {{company}}',
          commandsHeading: 'Commands',
          recentUpdates: 'Recent Updates',
          commands: {
            createContact: '/create contact',
            createCompany: '/create company',
            newContact: 'New Contact',
            settings: 'Settings',
            goToDashboard: 'Go to Dashboard',
            goToContacts: 'Go to Contacts',
            goToCompanies: 'Go to Companies',
            goToTasks: 'Go to Tasks',
            goToDuplicates: 'Go to Duplicates',
            goToSuggestions: 'Go to AI Suggestions',
            goToRecheckQueue: 'Go to Re-check Queue',
            goToBookmarks: 'Go to Bookmarks',
          },
          badges: { new: 'New' },
          keyboard: {
            toNavigate: 'to navigate',
            toSelect: 'to select',
            toClose: 'to close',
            toToggle: 'toggle',
          },
          lastInteraction: {
            today: 'Today',
            yesterday: 'Yesterday',
            daysAgo: '{{count}} days ago',
            weeksAgo: '{{count}} weeks ago',
            monthsAgo: '{{count}} months ago',
          },
        },
        graphMode: {
          search: {
            title: 'Search Graph',
            placeholder: 'Search entities...',
            noResults: 'No entities found',
            notInView: 'Not in this view',
            notInViewHint:
              'This match exists but is hidden in the current graph mode',
          },
          nodeDetail: {
            title: 'Entity Details',
            openInClassic: 'Open in Classic',
            properties: 'Properties',
            relationships: 'Relationships',
            type: 'Type',
            close: 'Close details',
            members: {
              title: 'Contacts ({{count}})',
              empty: 'No contacts linked yet',
              unknown: 'Unnamed contact',
            },
          },
          canvas: {
            label: 'Knowledge Graph Canvas',
          },
          sidebar: {
            stats: 'Graph Stats',
            nodes: 'Nodes',
            links: 'Links',
            entityTypes: 'Entity Types',
            viewMode: 'View Mode',
            viewModeGroup: 'Graph view mode',
            workRelationships: 'Work Relationships',
            workRelationshipsDesc: 'Explore company connections',
            tagLinked: 'Tag Linked',
            tagLinkedDesc: 'View by contact tags',
            networkStats: 'Network Statistics',
          },
          hint: {
            clickInstruction:
              'Click any contact to focus on them and highlight their connections',
          },
          isolate: {
            hint: "Showing one node's connections — click the background to show all",
          },
          controls: {
            resetToSeed: 'Reset to seed view',
            hidePastEmployment: 'Hide past employment',
            showPastEmployment: 'Show past employment',
            mode: {
              label: 'Graph mode',
              companies: 'Companies',
              tags: 'Tags',
            },
          },
          warning: {
            largeGraph: 'Large graph — performance may vary',
          },
          focus: {
            label: 'Focused: {{name}}',
            escHint: 'Esc to exit',
            clear: 'Clear focus',
          },
          declutter: {
            summary: '{{label}} — {{reason}}',
            contactsHidden_one: '{{count}} contact not shown',
            contactsHidden_other: '{{count}} contacts not shown',
            companiesHidden_one: '{{count}} company not shown',
            companiesHidden_other: '{{count}} companies not shown',
            tagsPruned_one: '{{count}} tag hidden — only one contact',
            tagsPruned_other: '{{count}} tags hidden — only one contact',
            explainTitle: 'Why some nodes are hidden',
            filtersActive:
              'Active filters are also narrowing this view, so not everything hidden is missing data.',
            reason: {
              workRelationships: 'no employer info',
              tagLinked: 'no tags',
              tagLinkedPruned: 'no shared tags',
              filtered: 'filters or missing data',
            },
            cta: {
              workRelationships: 'Add employer info to see them here',
              tagLinked: 'Tag contacts to see them here',
              tagLinkedPruned:
                'Share a tag with more contacts to see them here',
            },
          },
          emptyState: {
            generic: {
              title: 'No network data to display',
              description:
                'Select a contact or company to visualize their relationships',
              tipLabel: 'Tip:',
              tip: 'The knowledge graph visualizes connections between contacts, companies, tags, and other entities in your CRM.',
            },
            // Story 90.8: no longer names LinkedIn — the real catalog
            workRelationships: enLocale.graphMode.emptyState.workRelationships,
            tagLinked: {
              title: 'No tags to show',
              description:
                'A tag appears here once a contact is tagged with it.',
              cta: 'Tag your contacts',
            },
            error: {
              title: "Couldn't load the graph",
              description: 'Something went wrong while loading your network.',
              cta: 'Retry',
              exitFocus: 'Back to the full graph',
            },
          },
        },
        pagination: {
          page: 'Page',
          of: 'of',
          rowsPerPage: 'Rows',
          firstPage: 'First page',
          previousPage: 'Previous page',
          nextPage: 'Next page',
          lastPage: 'Last page',
          goToPage: 'Go to page',
          showingRange: '{{start}}\u2013{{end}} of {{total}}',
        },
        onboarding: {
          gmail: {
            title: 'Connect Your Gmail',
            explanation:
              'PersonalFLOW can scan your Gmail to automatically discover your contacts and build your network. No emails are stored — only contact names and email addresses are extracted.',
            privacyNote: 'Your data stays private',
            dataAccess:
              'PersonalFLOW only reads email headers (From, To, CC) to identify contacts. Email content is never read or stored. All data remains on your device.',
            connectButton: 'Connect Gmail',
            connecting: 'Connecting to Gmail...',
            connectingDescription:
              'A browser window will open for you to sign in with Google. Please complete the authentication to continue.',
            cancelButton: 'Cancel',
            backToWelcome: 'Back to Welcome',
            discovery: {
              title: 'Discovering Your Contacts',
              scanning: 'Scanning your email history to find contacts...',
              findingContacts: 'Finding contacts...',
              contactsFound: 'contacts',
              companiesFound: 'companies',
              cancel: 'Cancel',
              continue: 'Continue',
            },
            summary: {
              title: 'Discovery Complete!',
              contacts: 'Contacts Found',
              companies: 'Companies Found',
              continue: 'Continue to Dashboard',
            },
            error: {
              title: 'Connection Failed',
              message:
                'Something went wrong while connecting to Gmail. Please try again.',
              retry: 'Retry',
              tryManual: 'Try Manual Instead',
              skip: 'Skip',
            },
          },
          linkedin: {
            install: {
              title: 'Install the Chrome Extension',
              description:
                'The PersonalFLOW extension lets you capture LinkedIn profiles with one click.',
              openFolder: 'Open Extension Folder',
              openFolderDescription:
                'Opens the folder containing the extension files',
              sideloadStep1:
                'Click "Open Extension Folder" to reveal the extension files',
              sideloadStep2:
                'Go to chrome://extensions in your browser and enable Developer Mode',
              sideloadStep3:
                'Click "Load unpacked" and select the opened folder',
              alreadyInstalled: 'I already have it installed',
            },
            connect: {
              waiting: 'Waiting for extension to connect...',
              success: 'Extension connected!',
              timeout:
                "Could not detect the extension. Make sure it's installed and your browser is open.",
              retry: 'Retry',
            },
            capture: {
              title: 'Capture Your First Contact',
              instruction:
                'Visit a LinkedIn profile and click the PersonalFLOW icon in your browser toolbar.',
              openLinkedIn: 'Open LinkedIn',
              success: 'Contact captured: {{name}}',
              continue: 'Continue to App',
            },
            tryDifferent: 'Try a different method',
            skipForNow: 'Skip for now',
            step: 'Step {{current}} of {{total}}',
            offline: {
              title: "You're Offline",
              description:
                'The LinkedIn extension requires an internet connection. Please check your connection and try again.',
            },
          },
          status: enLocale.onboarding.status,
          // Story 93.1: the onboarding frame — the real catalog
          steps: enLocale.onboarding.steps,
          // Story 93.3: step 1's ways in
          contacts: enLocale.onboarding.contacts,
          ai: enLocale.onboarding.ai,
          summary: enLocale.onboarding.summary,
          localAi: enLocale.onboarding.localAi,
          // Story 92.4: the assistant guide's shipped strings
          assistant: enLocale.onboarding.assistant,
          // Story 93.2: the graph pane — the real catalog
          graph: enLocale.onboarding.graph,
          tips: {
            cmdK: 'Press Cmd+K to quickly search contacts, companies, and commands',
            sidebar:
              'Use the sidebar to navigate between contacts, companies, and your network',
            createContact: 'Click here to add a new contact to your network',
            networkGraph:
              'Explore your network graph to visualize relationships between contacts',
            dismiss: 'Got it',
          },
        },
        chat: {
          inputPlaceholder: enLocale.chat.inputPlaceholder,
          sendLabel: enLocale.chat.sendLabel,
          localAiNotReady: enLocale.chat.localAiNotReady,
          // Story 91.7: kept-text reply and the extraction over-cap line.
          localAiNotReadyKept: enLocale.chat.localAiNotReadyKept,
          extract: enLocale.chat.extract,
          // Story 91.5: query replies (no provider, too long, no results).
          query: enLocale.chat.query,
          clarifyDefault:
            'I could not extract enough information. Please include a name, email, or company.',
          extractionError:
            'Something went wrong during extraction. Please try again.',
          confirmSuccess: 'Contact created successfully!',
          confirmError: 'Failed to create contact. Please try again.',
          dismissSuccess: 'Suggestion dismissed.',
          preview: {
            createTitle: 'Create new contact',
            linkTitle: 'Link to existing contact',
            name: 'Name',
            title: 'Title',
            company: 'Company',
            email: 'Email',
            phone: 'Phone',
            action: 'Action',
            actionCreate: 'Create',
            actionLink: 'Link',
          },
          confirm: 'Confirm',
          dismiss: 'Dismiss',
          batch: {
            title: 'Batch Contact Extraction',
            contactCount: '{{count}} contacts found',
            confirmAll: 'Confirm All',
            dismissAll: 'Dismiss All',
            confirmSelected: 'Confirm Selected',
            contactAction: {
              create: 'Create',
              link: 'Link',
            },
            success:
              'Batch confirmed: {{confirmed}} created, {{dismissed}} dismissed.',
            error: 'Failed to confirm batch. Please try again.',
            partialSuccess:
              '{{succeeded}} of {{total}} items processed successfully.',
          },
          tag: {
            title: 'Tags',
            existing: 'Existing',
            new: 'New',
            createNew: 'Create tag',
            dismiss: 'Remove tag',
            apply: 'Apply',
          },
          note: {
            title: 'Event Note',
            createNote: 'Create event note',
            editTitle: 'Edit note title',
            noteCreated: 'Event note created',
            noteError: 'Failed to create event note',
          },
          enrichment: {
            title: 'Update Contact',
            updateFor: 'Updates for {{name}}',
            fieldUpdates: 'Field Updates',
            relations: 'Relations',
            currentValue: 'Current',
            proposedValue: 'Proposed',
            newRelation: 'New: {{type}} {{name}}',
            confirmSuccess: 'Contact updated successfully!',
            confirmError: 'Failed to update contact. Please try again.',
            noChanges: 'I could not extract any updates from your message.',
          },
        },
        syncConflicts: {
          title: 'Sync Conflicts',
          description:
            'Both sides changed the same item differently. Choose which value to keep for each field.',
          emptyTitle: 'No sync conflicts',
          emptyDescription:
            'Conflicts appear here when a connector and PersonalFLOW both changed the same contact differently.',
          cardAriaLabel: 'Sync conflict for {{source}}',
          sourceLabel: 'Source',
          fieldLabel: 'Field',
          baseValue: 'Base',
          localValue: 'PersonalFLOW',
          remoteValue: '{{source}}',
          emptyValue: '(empty)',
          acceptLocal: 'Keep PersonalFLOW value',
          acceptRemote: 'Keep {{source}} value',
          fieldChoiceAriaLabel: 'Choose value for {{field}}',
          applyResolution: 'Apply Resolution',
          resolving: 'Applying…',
          chooseAtLeastOneField:
            'Choose a value for at least one field before applying',
          resolveSuccess: 'Conflict resolved',
          resolveError: 'Failed to resolve conflict',
          alreadyResolved: 'This conflict was already resolved',
          loadError: 'Failed to load sync conflicts',
          tryAgain: 'Try again',
        },
        // Story 87.9 — the top bar's names, mirrored from en.json.
        accessibility: {
          toggleTheme: 'Toggle theme',
          aiAssistant: 'AI Assistant',
          notifications: 'Notifications',
          openCommandPalette: 'Open command palette',
          searchOrCreate: 'Search or create…',
          // DW-248: the Network search box's clear button.
          clearSearch: 'Clear search',
        },
        // DW-234: the route error fallback reads the real catalogs.
        errors: enLocale.errors,
        notFound: enLocale.notFound,
        // Story 86.7: the rail and graph load-error fallbacks; DW-233: the
        // shell region fallback.
        shell: {
          skipToContent: 'Skip to content',
          railLoadError: 'The navigation could not be loaded.',
          railRetry: 'Retry',
          regionFailed: 'This part of the window failed to load.',
          closedChatForLinkedIn:
            'Assistant panel closed to make room for LinkedIn',
          closedLinkedInForChat:
            'LinkedIn column closed to make room for the assistant',
        },
        graph: {
          loadError: 'The graph could not be loaded.',
          backToClassic: 'Back to Classic',
        },
        // DW-45: the source badge and pre-audit marker — inside `translation`,
        // where i18next looks (it sat beside it and rendered raw keys).
        provenance: {
          badge: {
            ariaLabel: 'Source: {{source}}, set on {{date}}',
            tooltip: 'Set on {{date}}',
          },
          preAuditMarker: {
            label: 'Imported before provenance log',
            ariaLabel: 'No source recorded — entity predates provenance log',
          },
        },
      },
    },
  },
});
