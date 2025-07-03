import React from 'react';
import { X, Video } from 'lucide-react';
import { PlusCircle, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Label } from './ui/label';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription
} from './ui/dialog';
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
      <DialogContent className="max-w-md dark:bg-gray-900 dark:border-gray-700">
        <DialogHeader>
          <DialogTitle className="dark:text-gray-100">Edit Contact</DialogTitle>
          <DialogDescription className="dark:text-gray-400">
            Update contact information in your personal CRM.
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="first_name" className="dark:text-gray-200">First Name *</Label>
              <Input
                id="first_name"
                value={form.first_name}
                onChange={(e) => handleChange('first_name', e.target.value)}
                required
                className="h-9 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100"
              />
              {touched.first_name && !form.first_name.trim() && (
                <p className="text-xs text-error-700 dark:text-red-400 mt-1">Required</p>
              )}
            </div>
            
            <div className="space-y-1.5">
              <Label htmlFor="last_name" className="dark:text-gray-200">Last Name *</Label>
              <Input
                id="last_name"
                value={form.last_name}
                onChange={(e) => handleChange('last_name', e.target.value)}
                required
                className="h-9 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100"
              />
              {touched.last_name && !form.last_name.trim() && (
                <p className="text-xs text-error-700 dark:text-red-400 mt-1">Required</p>
              )}
            </div>
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="email" className="dark:text-gray-200">Email Addresses</Label>
            <div className="flex gap-2">
              <Input
                id="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddEmail(e)}
                placeholder="Add an email address"
                className="h-9 flex-1 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddEmail}
                disabled={!validateEmail(emailInput) || form.emails.includes(emailInput)}
                className="h-9 border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Add
              </Button>
            </div>
            
            {form.emails.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {form.emails.map((email) => (
                  <Badge key={email} variant="primary" className="px-2 py-1 flex items-center gap-1 text-xs">
                    {email}
                    <button 
                      type="button" 
                      onClick={() => handleRemoveEmail(email)} 
                      className="ml-1 p-0.5 rounded-full hover:bg-brand-200 transition-colors"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="phone" className="dark:text-gray-200">Phone Numbers</Label>
            <div className="flex gap-2">
              <Input
                id="phone"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddPhone(e)}
                placeholder="Add a phone number"
                className="h-9 flex-1 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddPhone}
                disabled={!validatePhone(phoneInput) || form.phones.includes(phoneInput)}
                className="h-9 border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Add
              </Button>
            </div>
            
            {form.phones.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {form.phones.map((phone) => (
                  <Badge key={phone} variant="primary" className="px-2 py-1 flex items-center gap-1 text-xs">
                    {phone}
                    <button 
                      type="button" 
                      onClick={() => handleRemovePhone(phone)} 
                      className="ml-1 p-0.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="meeting" className="dark:text-gray-200">Meeting IDs</Label>
            <div className="flex gap-2">
              <select
                value={meetingPlatform}
                onChange={(e) => setMeetingPlatform(e.target.value as 'google_meet' | 'zoom' | 'teams' | 'other')}
                className="h-9 px-3 rounded-md border border-gray-300 bg-white text-sm dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100"
              >
                <option value="zoom">Zoom</option>
                <option value="google_meet">Google Meet</option>
                <option value="teams">Teams</option>
                <option value="other">Other</option>
              </select>
              <Input
                id="meeting"
                value={meetingInput}
                onChange={(e) => setMeetingInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddMeeting(e)}
                placeholder="Meeting ID or URL"
                className="h-9 flex-1 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddMeeting}
                disabled={!meetingInput.trim() || form.meeting_ids.some(m => m.meeting_id === meetingInput.trim())}
                className="h-9 border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <Video className="h-4 w-4" />
              </Button>
            </div>
            
            {form.meeting_ids.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {form.meeting_ids.map((meeting, index) => (
                  <Badge key={`${meeting.platform}-${meeting.meeting_id}`} variant="primary" className="px-2 py-1 flex items-center gap-1 text-xs">
                    <span className="capitalize">{meeting.platform}</span>
                    <span className="font-mono">{meeting.meeting_id}</span>
                    <button 
                      type="button" 
                      onClick={() => handleRemoveMeeting(meeting.meeting_id)} 
                      className="ml-1 p-0.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="company" className="dark:text-gray-200">Company</Label>
            <Input
              id="company"
              value={form.company}
              onChange={(e) => handleChange('company', e.target.value)}
              placeholder="Where they work"
              className="h-9 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="job_title" className="dark:text-gray-200">Job Title</Label>
            <Input
              id="job_title"
              value={form.job_title}
              onChange={(e) => handleChange('job_title', e.target.value)}
              placeholder="Position at the company"
              className="h-9 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
            />
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="linkedin" className="dark:text-gray-200">LinkedIn Profile</Label>
            <Input
              id="linkedin"
              value={form.linkedin_link}
              onChange={(e) => handleChange('linkedin_link', e.target.value)}
              placeholder="https://www.linkedin.com/in/username"
              className="h-9 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
            />
            {form.linkedin_link && !linkedInValid && (
              <p className="text-xs text-error-700 dark:text-red-400 mt-1">
                Enter a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username)
              </p>
            )}
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="description" className="dark:text-gray-200">Notes</Label>
            <textarea
              id="description"
              className="w-full min-h-[80px] rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-300 focus:outline-none focus:ring-2 focus:ring-brand-200 focus:ring-opacity-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
              value={form.description}
              onChange={(e) => handleChange('description', e.target.value)}
              placeholder="Additional notes about this contact"
            />
          </div>
          
          <DialogFooter className="pt-4 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleClose()}
              disabled={submitting || loading}
              className="h-9 border-gray-300 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-9 bg-brand-600 hover:bg-brand-700 dark:bg-brand-700 dark:hover:bg-brand-800"
              disabled={!isValid || submitting || loading}
            >
              {submitting || loading ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
