import React from 'react';
import { Plus, GripVertical, Trash2 } from 'lucide-react';
import { Reorder } from 'framer-motion';
import {
  ContactMethodEntry,
  MeetingIDEntry,
} from '../../../types/UnifiedContactModal';

interface ContactMethodsSectionProps {
  emails: ContactMethodEntry[];
  phones: ContactMethodEntry[];
  meetingIds: MeetingIDEntry[];
  onAddEmail: () => void;
  onAddPhone: () => void;
  onAddMeetingId: () => void;
  onUpdateEmail: (
    index: number,
    field: keyof ContactMethodEntry,
    value: string | boolean
  ) => void;
  onUpdatePhone: (
    index: number,
    field: keyof ContactMethodEntry,
    value: string | boolean
  ) => void;
  onUpdateMeetingId: (
    index: number,
    field: keyof MeetingIDEntry,
    value: string | boolean
  ) => void;
  onRemoveEmail: (index: number) => void;
  onRemovePhone: (index: number) => void;
  onRemoveMeetingId: (index: number) => void;
  onReorderEmails: (newOrder: ContactMethodEntry[]) => void;
  onReorderPhones: (newOrder: ContactMethodEntry[]) => void;
  onReorderMeetingIds: (newOrder: MeetingIDEntry[]) => void;
}

export const ContactMethodsSection: React.FC<ContactMethodsSectionProps> = ({
  emails,
  phones,
  meetingIds,
  onAddEmail,
  onAddPhone,
  onAddMeetingId,
  onUpdateEmail,
  onUpdatePhone,
  onUpdateMeetingId,
  onRemoveEmail,
  onRemovePhone,
  onRemoveMeetingId,
  onReorderEmails,
  onReorderPhones,
  onReorderMeetingIds,
}) => {
  const renderContactMethod = (
    method: ContactMethodEntry,
    index: number,
    type: 'email' | 'phone',
    onUpdate: (
      index: number,
      field: keyof ContactMethodEntry,
      value: string | boolean
    ) => void,
    onRemove: (index: number) => void
  ) => (
    <Reorder.Item
      key={method.id}
      value={method}
      className="flex items-center gap-2 p-2 bg-white dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-700"
    >
      <GripVertical className="h-4 w-4 text-zinc-400 cursor-grab" />
      <input
        type={type}
        value={method.value}
        onChange={(e) => onUpdate(index, 'value', e.target.value)}
        className="flex-1 px-2 py-1 text-sm border border-zinc-300 dark:border-zinc-600 rounded bg-transparent text-zinc-900 dark:text-zinc-100"
        placeholder={
          type === 'email' ? 'email@example.com' : '+1 (555) 123-4567'
        }
      />
      <label className="flex items-center text-sm">
        <input
          type="checkbox"
          checked={method.isPrimary}
          onChange={(e) => onUpdate(index, 'isPrimary', e.target.checked)}
          className="mr-1"
        />
        Primary
      </label>
      <button
        type="button"
        onClick={() => onRemove(index)}
        className="p-1 text-red-500 hover:text-red-700"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </Reorder.Item>
  );

  const renderMeetingId = (meeting: MeetingIDEntry, index: number) => (
    <Reorder.Item
      key={meeting.id}
      value={meeting}
      className="flex items-center gap-2 p-2 bg-white dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-700"
    >
      <GripVertical className="h-4 w-4 text-zinc-400 cursor-grab" />
      <select
        value={meeting.platform || ''}
        onChange={(e) => onUpdateMeetingId(index, 'platform', e.target.value)}
        className="px-2 py-1 text-sm border border-zinc-300 dark:border-zinc-600 rounded bg-transparent text-zinc-900 dark:text-zinc-100"
      >
        <option value="">Platform</option>
        <option value="zoom">Zoom</option>
        <option value="teams">Teams</option>
        <option value="meet">Google Meet</option>
        <option value="webex">WebEx</option>
      </select>
      <input
        type="text"
        value={meeting.meetingId}
        onChange={(e) => onUpdateMeetingId(index, 'meetingId', e.target.value)}
        className="flex-1 px-2 py-1 text-sm border border-zinc-300 dark:border-zinc-600 rounded bg-transparent text-zinc-900 dark:text-zinc-100"
        placeholder="Meeting ID or URL"
      />
      <label className="flex items-center text-sm">
        <input
          type="checkbox"
          checked={meeting.isPrimary}
          onChange={(e) =>
            onUpdateMeetingId(index, 'isPrimary', e.target.checked)
          }
          className="mr-1"
        />
        Primary
      </label>
      <button
        type="button"
        onClick={() => onRemoveMeetingId(index)}
        className="p-1 text-red-500 hover:text-red-700"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </Reorder.Item>
  );

  return (
    <div className="space-y-6">
      {/* Email addresses */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Email Addresses
          </label>
          <button
            type="button"
            onClick={onAddEmail}
            className="text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 flex items-center"
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Email
          </button>
        </div>
        <Reorder.Group
          axis="y"
          values={emails}
          onReorder={onReorderEmails}
          className="space-y-2"
        >
          {emails.map((email, index) =>
            renderContactMethod(
              email,
              index,
              'email',
              onUpdateEmail,
              onRemoveEmail
            )
          )}
        </Reorder.Group>
      </div>

      {/* Phone numbers */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Phone Numbers
          </label>
          <button
            type="button"
            onClick={onAddPhone}
            className="text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 flex items-center"
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Phone
          </button>
        </div>
        <Reorder.Group
          axis="y"
          values={phones}
          onReorder={onReorderPhones}
          className="space-y-2"
        >
          {phones.map((phone, index) =>
            renderContactMethod(
              phone,
              index,
              'phone',
              onUpdatePhone,
              onRemovePhone
            )
          )}
        </Reorder.Group>
      </div>

      {/* Meeting IDs */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Meeting IDs
          </label>
          <button
            type="button"
            onClick={onAddMeetingId}
            className="text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 flex items-center"
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Meeting ID
          </button>
        </div>
        <Reorder.Group
          axis="y"
          values={meetingIds}
          onReorder={onReorderMeetingIds}
          className="space-y-2"
        >
          {meetingIds.map((meeting, index) => renderMeetingId(meeting, index))}
        </Reorder.Group>
      </div>
    </div>
  );
};
