import React from 'react';
import { X, Video, Mail, Phone, Briefcase, Building, User, Globe, Hash, FileText } from 'lucide-react';
import { PlusCircle, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription
} from './ui/dialog';
import { Separator } from './ui/separator';
import { Contact } from '../types/Contacts';

// Types for both prop interfaces to support backward compatibility
type LegacyEditContactModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void> | void;
  contact: Contact | null;
};

function validateEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePhone(phone: string) {
  return /^\+?[0-9\-\s()]{7,}$/.test(phone);
}

function validateLinkedInUrl(url: string) {
  if (!url) return true;
  try {
    const u = new URL(url);
    return (
      (u.hostname === 'linkedin.com' || u.hostname.endsWith('.linkedin.com')) &&
      /^\/in\//.test(u.pathname)
    );
  } catch {
    return false;
  }
}

type MeetingID = {
  meeting_id: string;
  platform: 'google_meet' | 'zoom' | 'teams' | 'other';
};

type FormData = {
  first_name: string;
  last_name: string;
  emails: string[];
  description: string;
  company: string;
  phones: string[];
  linkedin_link: string;
  job_title: string;
  meeting_ids: MeetingID[];
};

type EditContactModalProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSubmit: (data: FormData) => Promise<void> | void;
  contact: Contact | null;
  loading?: boolean;
  
  // Legacy props
  isOpen?: boolean;
  onClose?: () => void;
};

export const EditContactModal: React.FC<EditContactModalProps> = ({ 
  open, 
  onOpenChange, 
  onSubmit, 
  contact, 
  loading,
  isOpen,
  onClose
}) => {
  // Support both new and legacy props
  const isModalOpen = open || isOpen || false;
  const handleClose = React.useCallback(() => {
    if (onOpenChange) onOpenChange(false);
    if (onClose) onClose();
  }, [onOpenChange, onClose]);
  const initialForm = React.useMemo(() => {
    const form = {
      first_name: contact?.first_name || '',
      last_name: contact?.last_name || '',
      emails: contact?.emails?.map(e => e.email) || (contact?.email ? [contact.email] : []),
      description: contact?.notes || '',
      company: contact?.company || '',
      job_title: contact?.job_title || '',
      phones: contact?.phones?.map(p => p.phone) || (contact?.phone ? [contact.phone] : []),
      linkedin_link: contact?.linkedin || '',
      meeting_ids: contact?.meeting_ids ? contact.meeting_ids.map(m => ({
        meeting_id: m.meeting_id,
        platform: m.platform
      })) : [],
    };
    console.log('EditContactModal - initializing form with:', { contact, form });
    return form;
  }, [contact]);

  const [form, setForm] = React.useState<FormData>(initialForm);
  const [emailInput, setEmailInput] = React.useState('');
  const [phoneInput, setPhoneInput] = React.useState('');
  const [meetingInput, setMeetingInput] = React.useState('');
  const [meetingPlatform, setMeetingPlatform] = React.useState<'google_meet' | 'zoom' | 'teams' | 'other'>('zoom');
  const [touched, setTouched] = React.useState<{ [k: string]: boolean }>({});
  const [submitting, setSubmitting] = React.useState(false);

  // Update form when contact changes
  React.useEffect(() => {
    if (contact) {
      setForm(initialForm);
    }
  }, [contact, initialForm]);

  const linkedInValid = validateLinkedInUrl(form.linkedin_link);

  const isValid =
    form.first_name.trim() &&
    form.last_name.trim() &&
    (!form.linkedin_link || linkedInValid);

  const handleChange = (field: string, value: any) => {
    setForm((f) => ({ ...f, [field]: value }));
    setTouched((t) => ({ ...t, [field]: true }));
  };

  const handleAddEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (emailInput && validateEmail(emailInput) && !form.emails.includes(emailInput)) {
      setForm((f) => ({ ...f, emails: [...f.emails, emailInput] }));
      setEmailInput('');
    }
  };
  
  const handleRemoveEmail = (email: string) => {
    setForm((f) => ({ ...f, emails: f.emails.filter((e) => e !== email) }));
  };
  
  const handleAddPhone = (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneInput && validatePhone(phoneInput) && !form.phones.includes(phoneInput)) {
      setForm((f) => ({ ...f, phones: [...f.phones, phoneInput] }));
      setPhoneInput('');
    }
  };
  
  const handleRemovePhone = (phone: string) => {
    setForm((f) => ({ ...f, phones: f.phones.filter((p) => p !== phone) }));
  };

  const handleAddMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (meetingInput.trim() && !form.meeting_ids.some(m => m.meeting_id === meetingInput.trim())) {
      setForm((f) => ({ 
        ...f, 
        meeting_ids: [...f.meeting_ids, { 
          meeting_id: meetingInput.trim(), 
          platform: meetingPlatform 
        }] 
      }));
      setMeetingInput('');
    }
  };
  
  const handleRemoveMeeting = (meetingId: string) => {
    setForm((f) => ({ ...f, meeting_ids: f.meeting_ids.filter((m) => m.meeting_id !== meetingId) }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    setSubmitting(true);
    try {
      await onSubmit({ ...form });
      handleClose();
      setEmailInput('');
      setPhoneInput('');
      setMeetingInput('');
      setTouched({});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isModalOpen} onOpenChange={onOpenChange || (() => handleClose())}>
      <DialogContent className="max-w-3xl dark:bg-gray-900 dark:border-gray-700">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold dark:text-gray-100">
            {contact ? 'Edit Contact' : 'Add New Contact'}
          </DialogTitle>
          <DialogDescription className="dark:text-gray-400">
            {contact ? 'Update contact information in your personal CRM.' : 'Add a new contact to your personal CRM.'}
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="mt-6">
          <div className="grid grid-cols-2 gap-6">
            {/* Left Column */}
            <div className="space-y-6">
              {/* Personal Information Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                  <User className="h-4 w-4" />
                  <span>Personal Information</span>
                </div>
                
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="first_name" className="text-sm font-medium dark:text-gray-200">
                      First Name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="first_name"
                      value={form.first_name}
                      onChange={(e) => handleChange('first_name', e.target.value)}
                      required
                      placeholder="John"
                      className="h-10 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100"
                    />
                    {touched.first_name && !form.first_name.trim() && (
                      <p className="text-xs text-red-600 dark:text-red-400">Required</p>
                    )}
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="last_name" className="text-sm font-medium dark:text-gray-200">
                      Last Name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="last_name"
                      value={form.last_name}
                      onChange={(e) => handleChange('last_name', e.target.value)}
                      required
                      placeholder="Doe"
                      className="h-10 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100"
                    />
                    {touched.last_name && !form.last_name.trim() && (
                      <p className="text-xs text-red-600 dark:text-red-400">Required</p>
                    )}
                  </div>
                </div>
              </div>
              
              {/* Contact Methods Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                  <Mail className="h-4 w-4" />
                  <span>Contact Methods</span>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-sm font-medium dark:text-gray-200">Email Addresses</Label>
                  <div className="flex gap-2">
                    <Input
                      id="email"
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddEmail(e)}
                      placeholder="email@example.com"
                      className="h-10 flex-1 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                    />
                    <Button
                      type="button"
                      size="default"
                      variant="outline"
                      onClick={handleAddEmail}
                      disabled={!validateEmail(emailInput) || form.emails.includes(emailInput)}
                      className="h-10 px-4 border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Add
                    </Button>
                  </div>
                  
                  {form.emails.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.emails.map((email) => (
                        <Badge key={email} variant="default" className="px-3 py-1.5 flex items-center gap-2">
                          <Mail className="h-3 w-3" />
                          {email}
                          <button 
                            type="button" 
                            onClick={() => handleRemoveEmail(email)} 
                            className="ml-1 hover:text-red-600 transition-colors"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-sm font-medium dark:text-gray-200">Phone Numbers</Label>
                  <div className="flex gap-2">
                    <Input
                      id="phone"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddPhone(e)}
                      placeholder="+1 (555) 123-4567"
                      className="h-10 flex-1 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                    />
                    <Button
                      type="button"
                      size="default"
                      variant="outline"
                      onClick={handleAddPhone}
                      disabled={!validatePhone(phoneInput) || form.phones.includes(phoneInput)}
                      className="h-10 px-4 border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Add
                    </Button>
                  </div>
                  
                  {form.phones.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.phones.map((phone) => (
                        <Badge key={phone} variant="default" className="px-3 py-1.5 flex items-center gap-2">
                          <Phone className="h-3 w-3" />
                          {phone}
                          <button 
                            type="button" 
                            onClick={() => handleRemovePhone(phone)} 
                            className="ml-1 hover:text-red-600 transition-colors"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              
              {/* Social & Meeting Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                  <Globe className="h-4 w-4" />
                  <span>Social & Meetings</span>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="linkedin" className="text-sm font-medium dark:text-gray-200">LinkedIn Profile</Label>
                  <Input
                    id="linkedin"
                    value={form.linkedin_link}
                    onChange={(e) => handleChange('linkedin_link', e.target.value)}
                    placeholder="https://www.linkedin.com/in/username"
                    className="h-10 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                  />
                  {form.linkedin_link && !linkedInValid && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      Enter a valid LinkedIn profile URL
                    </p>
                  )}
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="meeting" className="text-sm font-medium dark:text-gray-200">Meeting IDs</Label>
                  <div className="flex gap-2">
                    <Select value={meetingPlatform} onValueChange={(value) => setMeetingPlatform(value as 'google_meet' | 'zoom' | 'teams' | 'other')}>
                      <SelectTrigger className="w-[140px] h-10 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100">
                        <SelectValue placeholder="Platform" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="zoom">Zoom</SelectItem>
                        <SelectItem value="google_meet">Google Meet</SelectItem>
                        <SelectItem value="teams">Teams</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      id="meeting"
                      value={meetingInput}
                      onChange={(e) => setMeetingInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddMeeting(e)}
                      placeholder="Meeting ID or URL"
                      className="h-10 flex-1 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                    />
                    <Button
                      type="button"
                      size="default"
                      variant="outline"
                      onClick={handleAddMeeting}
                      disabled={!meetingInput.trim() || form.meeting_ids.some(m => m.meeting_id === meetingInput.trim())}
                      className="h-10 px-4 border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      <Video className="h-4 w-4" />
                    </Button>
                  </div>
                  
                  {form.meeting_ids.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.meeting_ids.map((meeting, index) => (
                        <Badge key={`${meeting.platform}-${meeting.meeting_id}`} variant="default" className="px-3 py-1.5 flex items-center gap-2">
                          <Video className="h-3 w-3" />
                          <span className="capitalize">{meeting.platform}:</span>
                          <span className="font-mono text-xs">{meeting.meeting_id}</span>
                          <button 
                            type="button" 
                            onClick={() => handleRemoveMeeting(meeting.meeting_id)} 
                            className="ml-1 hover:text-red-600 transition-colors"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            {/* Right Column */}
            <div className="space-y-6">
              {/* Professional Information Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                  <Briefcase className="h-4 w-4" />
                  <span>Professional Information</span>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="company" className="text-sm font-medium dark:text-gray-200">Company</Label>
                  <div className="relative">
                    <Building className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="company"
                      value={form.company}
                      onChange={(e) => handleChange('company', e.target.value)}
                      placeholder="Acme Corporation"
                      className="h-10 pl-10 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="job_title" className="text-sm font-medium dark:text-gray-200">Job Title</Label>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="job_title"
                      value={form.job_title}
                      onChange={(e) => handleChange('job_title', e.target.value)}
                      placeholder="Senior Software Engineer"
                      className="h-10 pl-10 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                    />
                  </div>
                </div>
              </div>
              
              {/* Notes Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                  <FileText className="h-4 w-4" />
                  <span>Additional Information</span>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="description" className="text-sm font-medium dark:text-gray-200">Notes</Label>
                  <Textarea
                    id="description"
                    value={form.description}
                    onChange={(e) => handleChange('description', e.target.value)}
                    placeholder="Add any additional notes about this contact..."
                    className="min-h-[120px] resize-none dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                  />
                </div>
              </div>
            </div>
          </div>
          
          <Separator className="my-6" />
          
          <DialogFooter className="gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleClose()}
              disabled={submitting || loading}
              className="h-10 px-6 border-gray-300 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-10 px-6 bg-brand-600 hover:bg-brand-700 dark:bg-brand-700 dark:hover:bg-brand-800"
              disabled={!isValid || submitting || loading}
            >
              {submitting || loading ? 'Saving...' : contact ? 'Save Changes' : 'Add Contact'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
