import React from 'react';
import { Plus, GripVertical, Trash2 } from 'lucide-react';
import { Reorder } from 'framer-motion';
import type {
  ContactMethodEntry,
  MeetingIDEntry,
} from '../../types/UnifiedContactModal';
import { generateContactMethodId } from '../../utils/contactValidation';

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
          <h3 className="text-lg font-medium text-gray-900">Contact Methods</h3>
          <button
            type="button"
            onClick={handleAddContactMethod}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-50 text-blue-600 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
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
                className="bg-gray-50 border border-gray-200 rounded-lg p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-2 cursor-grab active:cursor-grabbing">
                    <GripVertical className="w-4 h-4 text-gray-400" />
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Type
                      </label>
                      <div className="text-sm text-gray-600 py-2">Email</div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Label
                      </label>
                      <select
                        value={(method as any).label || 'work'}
                        onChange={(e) =>
                          handleUpdateContactMethod(method.id, {
                            label: e.target.value,
                          } as any)
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      >
                        <option value="work">Work</option>
                        <option value="personal">Personal</option>
                        <option value="mobile">Mobile</option>
                        <option value="home">Home</option>
                        <option value="other">Other</option>
                      </select>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-1">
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
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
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
                          ? 'bg-blue-100 text-blue-700 border border-blue-300'
                          : 'bg-gray-100 text-gray-600 border border-gray-300 hover:bg-gray-200'
                      }`}
                    >
                      {method.isPrimary ? 'Primary' : 'Set Primary'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteContactMethod(method.id)}
                      className="p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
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
          <div className="text-center py-8 text-gray-500">
            <p>No contact methods added yet.</p>
            <p className="text-sm mt-1">Click "Add Method" to get started.</p>
          </div>
        )}
      </div>

      {/* Meeting IDs Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-gray-900">Meeting IDs</h3>
          <button
            type="button"
            onClick={handleAddMeetingId}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-green-50 text-green-600 border border-green-200 rounded-md hover:bg-green-100 transition-colors"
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
                className="bg-green-50 border border-green-200 rounded-lg p-4"
              >
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Platform
                    </label>
                    <select
                      value={meetingId.platform}
                      onChange={(e) =>
                        handleUpdateMeetingId(meetingId.id, {
                          platform: e.target
                            .value as MeetingIDEntry['platform'],
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-green-500 focus:border-transparent"
                    >
                      <option value="zoom">Zoom</option>
                      <option value="teams">Microsoft Teams</option>
                      <option value="meet">Google Meet</option>
                      <option value="webex">Webex</option>
                      <option value="other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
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
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      placeholder="e.g., Personal Room"
                    />
                  </div>

                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-sm font-medium text-gray-700 mb-1">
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
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-green-500 focus:border-transparent"
                        placeholder="Enter meeting ID..."
                      />
                    </div>

                    <div className="flex-shrink-0 flex items-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteMeetingId(meetingId.id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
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
          <div className="text-center py-6 text-gray-500 bg-green-50 border border-green-200 rounded-lg">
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
