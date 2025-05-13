import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';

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

  const handleAddEmail = () => {
    if (emailInput && validateEmail(emailInput) && !form.emails.includes(emailInput)) {
      setForm((f) => ({ ...f, emails: [...f.emails, emailInput] }));
      setEmailInput('');
    }
  };
  const handleRemoveEmail = (email: string) => {
    setForm((f) => ({ ...f, emails: f.emails.filter((e) => e !== email) }));
  };
  const handleAddPhone = () => {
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
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg bg-white p-6 shadow-lg focus:outline-none">
          <button
            className="absolute top-2 right-2 p-1 rounded hover:bg-gray-100"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            type="button"
          >
            <X className="w-5 h-5 text-gray-400" />
          </button>
          <Dialog.Title className="text-lg font-bold mb-4">Add Person</Dialog.Title>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium mb-1">First Name *</label>
                <Input
                  value={form.first_name}
                  onChange={(e) => handleChange('first_name', e.target.value)}
                  required
                  className="text-xs"
                />
                {touched.first_name && !form.first_name.trim() && (
                  <div className="text-red-500 text-xs mt-1">Required</div>
                )}
              </div>
              <div className="flex-1">
                <label className="block text-xs font-medium mb-1">Last Name *</label>
                <Input
                  value={form.last_name}
                  onChange={(e) => handleChange('last_name', e.target.value)}
                  required
                  className="text-xs"
                />
                {touched.last_name && !form.last_name.trim() && (
                  <div className="text-red-500 text-xs mt-1">Required</div>
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email Addresses</label>
              <div className="flex gap-2 mb-1">
                <Input
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddEmail())}
                  placeholder="Add email and press Enter"
                  className="text-xs"
                />
                <Button
                  type="button"
                  className="px-2 py-1 text-xs"
                  onClick={handleAddEmail}
                  disabled={!validateEmail(emailInput) || form.emails.includes(emailInput)}
                >Add</Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {form.emails.map((email) => (
                  <span key={email} className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs flex items-center gap-1">
                    {email}
                    <button type="button" onClick={() => handleRemoveEmail(email)} className="ml-1 text-red-500">×</button>
                  </span>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone Numbers</label>
              <div className="flex gap-2 mb-1">
                <Input
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddPhone())}
                  placeholder="Add phone and press Enter"
                  className="text-xs"
                />
                <Button
                  type="button"
                  className="px-2 py-1 text-xs"
                  onClick={handleAddPhone}
                  disabled={!validatePhone(phoneInput) || form.phones.includes(phoneInput)}
                >Add</Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {form.phones.map((phone) => (
                  <span key={phone} className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-xs flex items-center gap-1">
                    {phone}
                    <button type="button" onClick={() => handleRemovePhone(phone)} className="ml-1 text-red-500">×</button>
                  </span>
                ))}
              </div>
              {form.phones.length > 0 && !form.phones.every(validatePhone) && (
                <div className="text-red-500 text-xs mt-1">Enter valid phone numbers</div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">LinkedIn Link</label>
              <Input
                value={form.linkedin_link}
                onChange={(e) => handleChange('linkedin_link', e.target.value)}
                placeholder="https://www.linkedin.com/in/username"
                className="text-xs"
              />
              {form.linkedin_link && !linkedInValid && (
                <div className="text-red-500 text-xs mt-1">Enter a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username)</div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Company Name</label>
              <Input
                value={form.company}
                onChange={(e) => handleChange('company', e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                className="w-full border rounded px-2 py-1 text-xs"
                value={form.description}
                onChange={(e) => handleChange('description', e.target.value)}
                rows={2}
              />
            </div>
            <div className="flex items-center gap-2 mt-2">
              <input
                type="checkbox"
                id="create-more"
                checked={createMore}
                onChange={() => setCreateMore((v) => !v)}
              />
              <label htmlFor="create-more" className="text-xs">Create more</label>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting || loading}
                className="text-xs"
              >Cancel</Button>
              <Button
                type="submit"
                className="text-xs font-bold"
                disabled={!isValid || submitting || loading}
              >{submitting || loading ? 'Creating...' : 'Create'}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}; 