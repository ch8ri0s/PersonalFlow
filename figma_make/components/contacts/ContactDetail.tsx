import { useState } from 'react';
import { ArrowLeft, Edit, Mail, Phone, Building2, Calendar, MessageSquare } from 'lucide-react';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Textarea } from '../ui/textarea';
import { Separator } from '../ui/separator';

interface Contact {
  id: string;
  name: string;
  email: string;
  company: string;
  role: string;
  phone: string;
  tags: string[];
  lastContact: string;
  status: 'active' | 'inactive' | 'lead';
  emails?: { type: string; value: string; primary?: boolean }[];
  phones?: { type: string; value: string; primary?: boolean }[];
  meetingIds?: { type: string; value: string; primary?: boolean }[];
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface ContactDetailProps {
  contact: Contact;
  onBack: () => void;
  onEdit: () => void;
}

export function ContactDetail({ contact, onBack, onEdit }: ContactDetailProps) {
  const [notes, setNotes] = useState(contact.notes || '');
  const [isEditingNotes, setIsEditingNotes] = useState(false);

  const emails = contact.emails || [{ type: 'primary', value: contact.email, primary: true }];
  const phones = contact.phones || [{ type: 'primary', value: contact.phone, primary: true }];
  const meetingIds = contact.meetingIds || [];

  const saveNotes = () => {
    // Here you would typically save to backend
    setIsEditingNotes(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Contacts
          </Button>
        </div>
        <Button onClick={onEdit}>
          <Edit className="mr-2 h-4 w-4" />
          Edit Contact
        </Button>
      </div>

      {/* Contact Header */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start gap-6">
            <Avatar className="h-20 w-20">
              <AvatarImage src={`/placeholder-avatar-${contact.id}.jpg`} />
              <AvatarFallback className="text-lg">
                {contact.name.split(' ').map(n => n[0]).join('')}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <h1>{contact.name}</h1>
                <Badge variant={contact.status === 'active' ? 'default' : contact.status === 'lead' ? 'secondary' : 'outline'}>
                  {contact.status}
                </Badge>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground mb-3">
                <Building2 className="h-4 w-4" />
                <span>{contact.role} at {contact.company}</span>
              </div>
              <div className="flex gap-2">
                {contact.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue="information" className="space-y-6">
        <TabsList>
          <TabsTrigger value="information">Information</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>

        <TabsContent value="information" className="space-y-6">
          {/* Contact Information */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Email Addresses */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Mail className="h-5 w-5" />
                  Email Addresses
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {emails.map((email, index) => (
                  <div key={index} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">{email.value}</div>
                      <div className="text-sm text-muted-foreground capitalize">
                        {email.type}
                        {email.primary && <span className="ml-2 text-blue-600">(Primary)</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Phone Numbers */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Phone className="h-5 w-5" />
                  Phone Numbers
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {phones.map((phone, index) => (
                  <div key={index} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">{phone.value}</div>
                      <div className="text-sm text-muted-foreground capitalize">
                        {phone.type}
                        {phone.primary && <span className="ml-2 text-blue-600">(Primary)</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Meeting IDs */}
            {meetingIds.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    Meeting IDs
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {meetingIds.map((meeting, index) => (
                    <div key={index} className="flex items-center justify-between">
                      <div>
                        <div className="font-medium">{meeting.value}</div>
                        <div className="text-sm text-muted-foreground capitalize">
                          {meeting.type}
                          {meeting.primary && <span className="ml-2 text-blue-600">(Primary)</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Company Information */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5" />
                  Company Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <div className="font-medium">{contact.company}</div>
                  <div className="text-sm text-muted-foreground">{contact.role}</div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Activity Timeline */}
          <Card>
            <CardHeader>
              <CardTitle>Activity Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full" />
                  <div className="flex-1">
                    <div className="text-sm">Contact added to CRM</div>
                    <div className="text-xs text-muted-foreground">{contact.createdAt || 'Jan 15, 2024'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-green-500 rounded-full" />
                  <div className="flex-1">
                    <div className="text-sm">Last contacted</div>
                    <div className="text-xs text-muted-foreground">{new Date(contact.lastContact).toLocaleDateString()}</div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notes" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-5 w-5" />
                  Notes
                </CardTitle>
                {!isEditingNotes ? (
                  <Button variant="outline" size="sm" onClick={() => setIsEditingNotes(true)}>
                    <Edit className="mr-2 h-4 w-4" />
                    Edit Notes
                  </Button>
                ) : (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setIsEditingNotes(false)}>
                      Cancel
                    </Button>
                    <Button size="sm" onClick={saveNotes}>
                      Save Notes
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {isEditingNotes ? (
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add your notes about this contact..."
                  className="min-h-[200px]"
                />
              ) : (
                <div className="min-h-[200px] p-3 bg-muted/30 rounded-md">
                  {notes ? (
                    <p className="whitespace-pre-wrap">{notes}</p>
                  ) : (
                    <p className="text-muted-foreground italic">No notes added yet. Click "Edit Notes" to add some.</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}