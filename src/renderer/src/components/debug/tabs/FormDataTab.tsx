// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { UnifiedContactFormData } from '../../../types/UnifiedContactModal';

const formatJson = (obj: any) => {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
};

export const FormDataTab: React.FC<{ formData: UnifiedContactFormData }> = ({
  formData,
}) => (
  <div className="space-y-3">
    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        Contact Information
      </h4>
      <div className="space-y-1 text-xs">
        <div>
          <span className="text-gray-400">Name:</span> {formData.firstName}{' '}
          {formData.lastName}
        </div>
        <div>
          <span className="text-gray-400">Display Name:</span>{' '}
          {formData.displayName || 'Auto-generated'}
        </div>
        <div>
          <span className="text-gray-400">Company:</span>{' '}
          {formData.company || 'None'}
        </div>
        <div>
          <span className="text-gray-400">Job Title:</span>{' '}
          {formData.jobTitle || 'None'}
        </div>
        <div>
          <span className="text-gray-400">LinkedIn:</span>{' '}
          {formData.linkedinUrl || 'None'}
        </div>
        <div>
          <span className="text-gray-400">Notes:</span>{' '}
          {formData.notes ? `${formData.notes.length} chars` : 'None'}
        </div>
      </div>
    </div>

    {/* Advanced Options Debug */}
    <div>
      <h4 className="text-sm font-medium text-yellow-400 mb-2">
        Advanced Options
      </h4>
      <div className="space-y-1 text-xs">
        <div>
          <span className="text-gray-400">Skip Duplicate Check:</span>{' '}
          <span
            className={
              formData.skipDuplicateCheck ? 'text-red-300' : 'text-green-300'
            }
          >
            {formData.skipDuplicateCheck ? 'YES' : 'NO'}
          </span>
        </div>
        <div>
          <span className="text-gray-400">Auto-merge:</span>{' '}
          <span className="text-red-300">DISABLED (DEV)</span>
        </div>
      </div>
    </div>

    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        Contact Methods
      </h4>
      <div className="space-y-2 text-xs">
        <div>
          <span className="text-gray-400">
            Emails ({formData.emails?.length || 0}):
          </span>
          {formData.emails?.length ? (
            formData.emails.map((email, index) => (
              <div key={index} className="ml-2 text-green-300">
                • {email.value} {email.isPrimary ? '(Primary)' : ''}
              </div>
            ))
          ) : (
            <div className="ml-2 text-gray-500">No emails</div>
          )}
        </div>
        <div>
          <span className="text-gray-400">
            Phones ({formData.phones?.length || 0}):
          </span>
          {formData.phones?.length ? (
            formData.phones.map((phone, index) => (
              <div key={index} className="ml-2 text-green-300">
                • {phone.value} {phone.isPrimary ? '(Primary)' : ''}
              </div>
            ))
          ) : (
            <div className="ml-2 text-gray-500">No phones</div>
          )}
        </div>
        <div>
          <span className="text-gray-400">
            Meeting IDs ({formData.meetingIds?.length || 0}):
          </span>
          {formData.meetingIds?.length ? (
            formData.meetingIds.map((meeting, index) => (
              <div key={index} className="ml-2 text-green-300">
                • {meeting.platform}: {meeting.meetingId}{' '}
                {meeting.isPrimary ? '(Primary)' : ''}
              </div>
            ))
          ) : (
            <div className="ml-2 text-gray-500">No meeting IDs</div>
          )}
        </div>
      </div>
    </div>

    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        Raw Form Data
      </h4>
      <pre className="text-xs bg-gray-800 p-2 rounded overflow-x-auto">
        {formatJson(formData)}
      </pre>
    </div>
  </div>
);
