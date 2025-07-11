import React, { useState, useEffect } from 'react';
import { X, Mail, Calendar, Phone, Building, User, Plus, Eye } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '../ui/avatar';
import { Separator } from '../ui/separator';
import { Alert, AlertDescription } from '../ui/alert';

interface GmailContactDetail {
  id: string;
  name: string;
  email: string;
  frequency: number;
  lastContact: Date;
  source: 'gmail' | 'calendar';
  additionalData?: {
    company?: string;
    title?: string;
    phone?: string;
  };
  interactions: {
    emails: GmailEmailInteraction[];
    meetings: GmailMeetingInteraction[];
  };
  suggestedFields: {
    first_name: string;
    last_name: string;
    company?: string;
    job_title?: string;
    linkedin?: string;
    notes: string;
  };
}

interface GmailEmailInteraction {
  id: string;
  subject: string;
  snippet: string;
  date: Date;
  direction: 'sent' | 'received';
  threadId: string;
}

interface GmailMeetingInteraction {
  id: string;
  title: string;
  date: Date;
  duration: number;
  attendees: string[];
  location?: string;
}

interface GmailContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: string | null;
  onAddContact: (contactData: any) => Promise<void>;
  loading?: boolean;
}

const GmailContactModal: React.FC<GmailContactModalProps> = ({
  open,
  onOpenChange,
  contactId,
  onAddContact,
  loading = false
}) => {
  const [contactDetail, setContactDetail] = useState<GmailContactDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'emails' | 'meetings'>('overview');
  const [customFields, setCustomFields] = useState<any>({});

  useEffect(() => {
    if (open && contactId) {
      loadContactDetail();
    }
  }, [open, contactId]);

  const loadContactDetail = async () => {
    try {
      setIsLoading(true);
      const api = window.api as any;
      const response = await api.invoke('gmail:getContactDetail', contactId);
      
      if (response.success) {
        setContactDetail(response.data);
        // Initialize custom fields with suggested values
        setCustomFields(response.data.suggestedFields);
      }
    } catch (error) {
      console.error('Error loading contact detail:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddContact = async () => {
    if (!contactDetail) return;

    const contactData = {
      ...customFields,
      emails: [contactDetail.email],
      phones: contactDetail.additionalData?.phone ? [contactDetail.additionalData.phone] : [],
    };

    await onAddContact(contactData);
    onOpenChange(false);
  };

  const formatDate = (date: Date | string) => {
    const d = new Date(date);
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getInteractionIcon = (direction: 'sent' | 'received') => {
    return direction === 'sent' ? '↗️' : '↙️';
  };

  if (!open || !contactDetail) {
    return null;
  }

  if (isLoading) {
    return (
      <div className={`fixed inset-0 z-50 ${open ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-lg p-8">
            <div className="flex items-center gap-3">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
              <span>Loading contact details...</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`fixed inset-0 z-50 ${open ? 'block' : 'hidden'}`}>
      {/* Overlay */}
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => onOpenChange(false)} />
      
      {/* Modal */}
      <div className="fixed inset-0 flex items-center justify-center p-4 overflow-y-auto">
        <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-gray-900 rounded-lg shadow-xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
            <div className="flex items-center gap-4">
              <Avatar className="h-12 w-12">
                <AvatarImage src={`https://www.gravatar.com/avatar/${btoa(contactDetail.email)}?d=identicon&s=48`} />
                <AvatarFallback>
                  {contactDetail.name.split(' ').map(n => n[0]).join('').toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div>
                <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
                  {contactDetail.name}
                </h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {contactDetail.email}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">
                    {contactDetail.source}
                  </Badge>
                  <Badge variant="secondary" className="text-xs">
                    {contactDetail.frequency} interactions
                  </Badge>
                </div>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Tabs */}
          <div className="border-b border-gray-200 dark:border-gray-700">
            <div className="flex space-x-1 p-4">
              {[
                { key: 'overview', label: 'Overview', icon: User },
                { key: 'emails', label: `Emails (${contactDetail.interactions.emails.length})`, icon: Mail },
                { key: 'meetings', label: `Meetings (${contactDetail.interactions.meetings.length})`, icon: Calendar }
              ].map(tab => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key as any)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      activeTab === tab.key
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Content */}
          <div className="p-6 overflow-y-auto max-h-[calc(90vh-200px)]">
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Contact Information */}
                <div>
                  <h3 className="text-lg font-medium mb-4">Contact Information</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        First Name
                      </label>
                      <input
                        type="text"
                        value={customFields.first_name || ''}
                        onChange={(e) => setCustomFields((prev: any) => ({ ...prev, first_name: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Last Name
                      </label>
                      <input
                        type="text"
                        value={customFields.last_name || ''}
                        onChange={(e) => setCustomFields((prev: any) => ({ ...prev, last_name: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Company
                      </label>
                      <input
                        type="text"
                        value={customFields.company || ''}
                        onChange={(e) => setCustomFields((prev: any) => ({ ...prev, company: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Job Title
                      </label>
                      <input
                        type="text"
                        value={customFields.job_title || ''}
                        onChange={(e) => setCustomFields((prev: any) => ({ ...prev, job_title: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                      />
                    </div>
                  </div>
                </div>

                <Separator />

                {/* Contact Statistics */}
                <div>
                  <h3 className="text-lg font-medium mb-4">Interaction Summary</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Card>
                      <CardContent className="p-4 text-center">
                        <Mail className="h-6 w-6 mx-auto mb-2 text-blue-500" />
                        <div className="text-2xl font-bold">{contactDetail.interactions.emails.length}</div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">Emails</div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4 text-center">
                        <Calendar className="h-6 w-6 mx-auto mb-2 text-green-500" />
                        <div className="text-2xl font-bold">{contactDetail.interactions.meetings.length}</div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">Meetings</div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4 text-center">
                        <div className="text-2xl font-bold">{contactDetail.frequency}</div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">Total Interactions</div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4 text-center">
                        <div className="text-lg font-bold">
                          {Math.floor((Date.now() - new Date(contactDetail.lastContact).getTime()) / (1000 * 60 * 60 * 24))}d
                        </div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">Days Since Last</div>
                      </CardContent>
                    </Card>
                  </div>
                </div>

                {/* Additional Information */}
                {contactDetail.additionalData && (
                  <>
                    <Separator />
                    <div>
                      <h3 className="text-lg font-medium mb-4">Additional Information</h3>
                      <div className="space-y-2">
                        {contactDetail.additionalData.phone && (
                          <div className="flex items-center gap-2">
                            <Phone className="h-4 w-4 text-gray-500" />
                            <span>{contactDetail.additionalData.phone}</span>
                          </div>
                        )}
                        {contactDetail.additionalData.title && (
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-gray-500" />
                            <span>{contactDetail.additionalData.title}</span>
                          </div>
                        )}
                        {contactDetail.additionalData.company && (
                          <div className="flex items-center gap-2">
                            <Building className="h-4 w-4 text-gray-500" />
                            <span>{contactDetail.additionalData.company}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'emails' && (
              <div className="space-y-4">
                <h3 className="text-lg font-medium">Email Interactions</h3>
                {contactDetail.interactions.emails.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                    No email interactions found
                  </div>
                ) : (
                  <div className="space-y-3">
                    {contactDetail.interactions.emails.map((email) => (
                      <Card key={email.id}>
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <span className="text-lg">{getInteractionIcon(email.direction)}</span>
                                <h4 className="font-medium text-gray-900 dark:text-gray-100">
                                  {email.subject}
                                </h4>
                                <Badge variant="outline" className="text-xs">
                                  {email.direction}
                                </Badge>
                              </div>
                              <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                                {email.snippet}
                              </p>
                              <p className="text-xs text-gray-500 dark:text-gray-500">
                                {formatDate(email.date)}
                              </p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'meetings' && (
              <div className="space-y-4">
                <h3 className="text-lg font-medium">Meeting History</h3>
                {contactDetail.interactions.meetings.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                    No meeting interactions found
                  </div>
                ) : (
                  <div className="space-y-3">
                    {contactDetail.interactions.meetings.map((meeting) => (
                      <Card key={meeting.id}>
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <Calendar className="h-4 w-4 text-blue-500" />
                                <h4 className="font-medium text-gray-900 dark:text-gray-100">
                                  {meeting.title}
                                </h4>
                                <Badge variant="outline" className="text-xs">
                                  {meeting.duration}min
                                </Badge>
                              </div>
                              <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                                {meeting.attendees.length} attendee{meeting.attendees.length !== 1 ? 's' : ''}
                              </p>
                              {meeting.location && (
                                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                                  📍 {meeting.location}
                                </p>
                              )}
                              <p className="text-xs text-gray-500 dark:text-gray-500">
                                {formatDate(meeting.date)}
                              </p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between p-6 border-t border-gray-200 dark:border-gray-700">
            <div className="text-sm text-gray-600 dark:text-gray-400">
              This contact will be added to your CRM with the information above.
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                Cancel
              </Button>
              <Button onClick={handleAddContact} disabled={loading || !customFields.first_name || !customFields.last_name}>
                {loading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
                    Adding...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Contact
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GmailContactModal;