import React from 'react';
import { Plus, GripVertical, Trash2 } from 'lucide-react';
import { Reorder } from 'framer-motion';
import type {
  ContactMethodEntry,
  MeetingIDEntry,
} from '../../types/UnifiedContactModal';
import { generateContactMethodId } from '../../utils/contactValidation';
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '../../ui';

interface ContactMethodsManagerProps {
  contactMethods: ContactMethodEntry[];
  meetingIds: MeetingIDEntry[];
  onContactMethodsChange: (methods: ContactMethodEntry[]) => void;
  onMeetingIdsChange: (meetingIds: MeetingIDEntry[]) => void;
}

export const ContactMethodsManager: React.FC<ContactMethodsManagerProps> = ({
  contactMethods,
  meetingIds,
  onContactMethodsChange,
  onMeetingIdsChange,
}) => {
  const handleAddContactMethod = () => {
    const newMethod: ContactMethodEntry = {
      id: generateContactMethodId('email'),
      value: '',
      isPrimary: contactMethods.length === 0,
      label: 'work' as any,
    } as any;
    onContactMethodsChange([...contactMethods, newMethod]);
  };

  const handleUpdateContactMethod = (
    id: string,
    updates: Partial<ContactMethodEntry>
  ) => {
    onContactMethodsChange(
      contactMethods.map((method) =>
        method.id === id ? { ...method, ...updates } : method
      )
    );
  };

  const handleDeleteContactMethod = (id: string) => {
    const updatedMethods = contactMethods.filter((method) => method.id !== id);

    if (updatedMethods.length > 0 && !updatedMethods.some((m) => m.isPrimary)) {
      updatedMethods[0].isPrimary = true;
    }

    onContactMethodsChange(updatedMethods);
  };

  const handleSetPrimary = (id: string) => {
    onContactMethodsChange(
      contactMethods.map((method) => ({
        ...method,
        isPrimary: method.id === id,
      }))
    );
  };

  const handleAddMeetingId = () => {
    const newMeetingId: MeetingIDEntry = {
      id: generateContactMethodId('meeting'),
      platform: 'zoom',
      meetingId: '',
      isPrimary: meetingIds.length === 0,
    } as any;
    onMeetingIdsChange([...meetingIds, newMeetingId]);
  };

  const handleUpdateMeetingId = (
    id: string,
    updates: Partial<MeetingIDEntry>
  ) => {
    onMeetingIdsChange(
      meetingIds.map((meetingId) =>
        meetingId.id === id ? { ...meetingId, ...updates } : meetingId
      )
    );
  };

  const handleDeleteMeetingId = (id: string) => {
    onMeetingIdsChange(meetingIds.filter((meetingId) => meetingId.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Contact Methods Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">Contact Methods</h3>
          <button
            type="button"
            onClick={handleAddContactMethod}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-[var(--color-brand-50)] text-[var(--color-brand-600)] border border-[var(--color-brand-200)] rounded-md hover:bg-[var(--color-brand-100)] transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Method
          </button>
        </div>

        {contactMethods.length > 0 && (
          <Reorder.Group
            axis="y"
            values={contactMethods}
            onReorder={onContactMethodsChange}
            className="space-y-3"
          >
            {contactMethods.map((method) => (
              <Reorder.Item
                key={method.id}
                value={method}
                className="bg-[var(--surface-muted)] border border-[var(--border-default)] rounded-lg p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-2 cursor-grab active:cursor-grabbing">
                    <GripVertical className="w-4 h-4 text-[var(--color-gray-400)]" />
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
                        Type
                      </label>
                      <div className="text-sm text-[var(--color-gray-600)] py-2">Email</div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
                        Label
                      </label>
                      <Select
                        value={((method as any).label || 'work') as string}
                        onValueChange={(val) =>
                          handleUpdateContactMethod(method.id, {
                            label: val,
                          } as any)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="work">Work</SelectItem>
                          <SelectItem value="personal">Personal</SelectItem>
                          <SelectItem value="mobile">Mobile</SelectItem>
                          <SelectItem value="home">Home</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
                        Value
                      </label>
                      <input
                        type="text"
                        value={method.value}
                        onChange={(e) =>
                          handleUpdateContactMethod(method.id, {
                            value: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-[var(--border-default)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring-color)] focus:border-transparent bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]"
                        placeholder={`Enter email...`}
                      />
                    </div>
                  </div>

                  <div className="flex-shrink-0 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetPrimary(method.id)}
                      className={`px-2 py-1 text-xs rounded transition-colors ${
                        method.isPrimary
                          ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] border border-[var(--color-brand-300)]'
                          : 'bg-[var(--surface-muted)] text-[var(--color-gray-600)] border border-[var(--border-default)] hover:bg-[var(--hover-bg)]'
                      }`}
                    >
                      {method.isPrimary ? 'Primary' : 'Set Primary'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteContactMethod(method.id)}
                      className="p-1 text-[var(--color-error-600)] hover:bg-[var(--color-error-50)] rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        )}

        {contactMethods.length === 0 && (
          <div className="text-center py-8 text-[var(--color-gray-500)]">
            <p>No contact methods added yet.</p>
            <p className="text-sm mt-1">Click "Add Method" to get started.</p>
          </div>
        )}
      </div>

      {/* Meeting IDs Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">Meeting IDs</h3>
          <button
            type="button"
            onClick={handleAddMeetingId}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-[var(--color-success-50)] text-[var(--color-success-600)] border border-[var(--color-success-200)] rounded-md hover:bg-[var(--color-success-100)] transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Meeting ID
          </button>
        </div>

        {meetingIds.length > 0 && (
          <div className="space-y-3">
            {meetingIds.map((meetingId) => (
              <div
                key={meetingId.id}
                className="bg-[var(--color-success-50)] border border-[var(--color-success-200)] rounded-lg p-4"
              >
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
                      Platform
                    </label>
                    <Select
                      value={(meetingId.platform || 'zoom') as string}
                      onValueChange={(val) =>
                        handleUpdateMeetingId(meetingId.id, {
                          platform: val as MeetingIDEntry['platform'],
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="zoom">Zoom</SelectItem>
                        <SelectItem value="teams">Microsoft Teams</SelectItem>
                        <SelectItem value="meet">Google Meet</SelectItem>
                        <SelectItem value="webex">Webex</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
                      Label
                    </label>
                    <input
                      type="text"
                      value={(meetingId as any).label || ''}
                      onChange={(e) =>
                        handleUpdateMeetingId(meetingId.id, {
                          label: e.target.value,
                        } as any)
                      }
                      className="w-full px-3 py-2 border border-[var(--border-default)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring-color)] focus:border-transparent bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]"
                      placeholder="e.g., Personal Room"
                    />
                  </div>

                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
                        Meeting ID
                      </label>
                      <input
                        type="text"
                        value={meetingId.meetingId}
                        onChange={(e) =>
                          handleUpdateMeetingId(meetingId.id, {
                            meetingId: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-[var(--border-default)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring-color)] focus:border-transparent bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]"
                        placeholder="Enter meeting ID..."
                      />
                    </div>

                    <div className="flex-shrink-0 flex items-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteMeetingId(meetingId.id)}
                        className="p-2 text-[var(--color-error-600)] hover:bg-[var(--color-error-50)] rounded transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {meetingIds.length === 0 && (
          <div className="text-center py-6 text-[var(--color-gray-500)] bg-[var(--color-success-50)] border border-[var(--color-success-200)] rounded-lg">
            <p>No meeting IDs added yet.</p>
            <p className="text-sm mt-1">
              Add meeting room IDs for quick access.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
