import React from 'react';
import { X, PlusCircle, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Checkbox } from './ui/checkbox';
import { Badge } from './ui/badge';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription
} from './ui/dialog';
import { useTranslation } from '../hooks/useTranslation';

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

const initialForm = {
  first_name: '',
  last_name: '',
  emails: [] as string[],
  description: '',
  company: '',
  phones: [] as string[],
  linkedin_link: '',
};

type AddContactModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: typeof initialForm) => Promise<void>;
  loading?: boolean;
};

export const AddContactModal: React.FC<AddContactModalProps> = ({ open, onOpenChange, onSubmit, loading }) => {
  const { tContacts, tCommon, tForms } = useTranslation();
  const [form, setForm] = React.useState({ ...initialForm });
  const [emailInput, setEmailInput] = React.useState('');
  const [phoneInput, setPhoneInput] = React.useState('');
  const [createMore, setCreateMore] = React.useState(false);
  const [touched, setTouched] = React.useState<{ [k: string]: boolean }>({});
  const [submitting, setSubmitting] = React.useState(false);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    setSubmitting(true);
    try {
      await onSubmit({ ...form });
      if (createMore) {
        setForm({ ...initialForm });
        setEmailInput('');
        setPhoneInput('');
        setTouched({});
      } else {
        onOpenChange(false);
        setForm({ ...initialForm });
        setEmailInput('');
        setPhoneInput('');
        setTouched({});
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{tContacts('modalTitle')}</DialogTitle>
          <DialogDescription>
            {tContacts('modalDescription')}
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="firstName">{tContacts('firstName')} *</Label>
              <Input
                id="firstName"
                value={form.first_name}
                onChange={(e) => handleChange('first_name', e.target.value)}
                placeholder={tContacts('firstName')}
                className="h-9"
                required
              />
              {touched.first_name && !form.first_name.trim() && (
                <p className="text-xs text-red-500">{tForms('required')}</p>
              )}
            </div>
            
            <div className="space-y-1.5">
              <Label htmlFor="lastName">{tContacts('lastName')} *</Label>
              <Input
                id="lastName"
                value={form.last_name}
                onChange={(e) => handleChange('last_name', e.target.value)}
                placeholder={tContacts('lastName')}
                className="h-9"
                required
              />
              {touched.last_name && !form.last_name.trim() && (
                <p className="text-xs text-red-500">{tForms('required')}</p>
              )}
            </div>
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="email">{tContacts('emailAddresses')}</Label>
            <div className="flex gap-2">
              <Input
                id="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddEmail(e)}
                placeholder={tContacts('addEmail')}
                className="h-9 flex-1"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddEmail}
                disabled={!validateEmail(emailInput) || form.emails.includes(emailInput)}
                className="h-9 border-gray-300 text-gray-700"
              >
                {tCommon('add')}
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
            <Label htmlFor="phone">{tContacts('phoneNumbers')}</Label>
            <div className="flex gap-2">
              <Input
                id="phone"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddPhone(e)}
                placeholder={tContacts('addPhone')}
                className="h-9 flex-1"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddPhone}
                disabled={!validatePhone(phoneInput) || form.phones.includes(phoneInput)}
                className="h-9 border-gray-300 text-gray-700"
              >
                {tCommon('add')}
              </Button>
            </div>
            
            {form.phones.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {form.phones.map((phone) => (
                  <Badge key={phone} variant="outline" className="px-2 py-1 flex items-center gap-1 text-xs">
                    {phone}
                    <button 
                      type="button" 
                      onClick={() => handleRemovePhone(phone)} 
                      className="ml-1 p-0.5 rounded-full hover:bg-gray-200 transition-colors"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="company">{tContacts('company')}</Label>
            <Input
              id="company"
              value={form.company}
              onChange={(e) => handleChange('company', e.target.value)}
              placeholder={tContacts('whereTheyWork')}
              className="h-9"
            />
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="description">{tContacts('description')}</Label>
            <Textarea
              id="description"
              value={form.description}
              onChange={(e) => handleChange('description', e.target.value)}
              placeholder={tContacts('aboutThisPerson')}
              className="min-h-[80px] resize-none"
            />
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="linkedin">{tContacts('linkedin')}</Label>
            <Input
              id="linkedin"
              value={form.linkedin_link}
              onChange={(e) => handleChange('linkedin_link', e.target.value)}
              placeholder={tContacts('linkedinProfile')}
              className="h-9"
            />
            {touched.linkedin_link && form.linkedin_link && !linkedInValid && (
              <p className="text-xs text-red-500">{tForms('invalidLinkedIn')}</p>
            )}
          </div>
          
          <div className="flex items-center space-x-2">
            <Checkbox
              id="createMore"
              checked={createMore}
              onCheckedChange={(checked) => setCreateMore(checked === true)}
            />
            <Label htmlFor="createMore" className="text-sm">
              {tContacts('createMore')}
            </Label>
          </div>
          
          <DialogFooter className="pt-4 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting || loading}
              className="h-9 border-gray-300"
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="submit"
              className="h-9 bg-brand-600 hover:bg-brand-700"
              disabled={!isValid || submitting || loading}
            >
              {submitting || loading ? tContacts('creating') : tContacts('createContact')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
