import { useState, useEffect, useCallback } from 'react';
import { Plus, X, Trash2, Check, Building2, User, Users, GripVertical } from 'lucide-react';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import { Progress } from '../ui/progress';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Separator } from '../ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

interface ContactField {
  type: string;
  value: string;
  primary?: boolean;
  id: string; // Add unique ID for drag and drop
}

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
}

interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  size?: string;
}

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (contact: any) => void;
  onUpdate?: (contact: any) => void;
  editContact?: Contact | null;
  mode?: 'add' | 'edit';
  existingContacts?: Contact[];
  existingCompanies?: Company[];
}

// Draggable field component
interface DraggableFieldProps {
  field: ContactField;
  index: number;
  fields: ContactField[];
  setFields: (fields: ContactField[]) => void;
  types: string[];
  placeholder: string;
  moveField: (dragIndex: number, hoverIndex: number) => void;
  updateField: (index: number, field: string, value: string | boolean) => void;
  removeField: (index: number) => void;
}

const DraggableField: React.FC<DraggableFieldProps> = ({
  field,
  index,
  fields,
  types,
  placeholder,
  moveField,
  updateField,
  removeField,
}) => {
  const [{ isDragging }, drag, preview] = useDrag({
    type: 'field',
    item: { index },
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
  });

  const [, drop] = useDrop({
    accept: 'field',
    hover: (item: { index: number }) => {
      if (item.index !== index) {
        moveField(item.index, index);
        item.index = index;
      }
    },
  });

  const isPrimary = index === 0; // First item is always primary

  return (
    <div
      ref={(node) => drag(drop(node))}
      className={`flex items-center gap-2 p-2 rounded border transition-all ${
        isDragging ? 'opacity-50 bg-muted' : 'hover:bg-accent/50'
      }`}
    >
      <div className="cursor-grab active:cursor-grabbing text-muted-foreground">
        <GripVertical className="h-4 w-4" />
      </div>
      
      <Select
        value={field.type}
        onValueChange={(value) => updateField(index, 'type', value)}
      >
        <SelectTrigger className="w-24">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {types.map(type => (
            <SelectItem key={type} value={type}>{type}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      
      <Input
        value={field.value}
        onChange={(e) => updateField(index, 'value', e.target.value)}
        placeholder={placeholder}
        className="flex-1 text-foreground"
      />
      
      <div className="flex items-center gap-1">
        {isPrimary ? (
          <Badge className="text-xs px-2 py-1 btn-blue">Primary</Badge>
        ) : (
          <div className="w-16"></div> // Placeholder to maintain alignment
        )}
        
        {fields.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => removeField(index)}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
};

export function ContactModal({ 
  isOpen, 
  onClose, 
  onSave, 
  onUpdate, 
  editContact, 
  mode = 'add',
  existingContacts = [],
  existingCompanies = []
}: ContactModalProps) {
  const [currentStep, setCurrentStep] = useState(1);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [company, setCompany] = useState('');
  const [isNewCompany, setIsNewCompany] = useState(false);
  const [role, setRole] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [addAnother, setAddAnother] = useState(false);
  const [potentialDuplicates, setPotentialDuplicates] = useState<Contact[]>([]);
  const [selectedMergeContact, setSelectedMergeContact] = useState<string | null>(null);
  const [companyDetails, setCompanyDetails] = useState({
    domain: '',
    industry: '',
    size: ''
  });
  const [isProcessing, setIsProcessing] = useState(false);

  const [emails, setEmails] = useState<ContactField[]>([
    { type: 'work', value: '', primary: true, id: 'email-1' }
  ]);
  const [phones, setPhones] = useState<ContactField[]>([
    { type: 'work', value: '', primary: true, id: 'phone-1' }
  ]);
  const [meetingIds, setMeetingIds] = useState<ContactField[]>([
    { type: 'zoom', value: '', primary: true, id: 'meeting-1' }
  ]);

  const emailTypes = ['work', 'personal', 'other'];
  const phoneTypes = ['work', 'mobile', 'home', 'other'];
  const meetingTypes = ['zoom', 'teams', 'meet', 'webex', 'other'];
  const industryTypes = ['Technology', 'Healthcare', 'Finance', 'Education', 'Manufacturing', 'Retail', 'Other'];
  const companySizes = ['1-10', '11-50', '51-200', '201-1000', '1000+'];

  const steps = [
    { number: 1, title: 'Contact Information', icon: User, description: 'Enter basic details' },
    { number: 2, title: 'Duplicate Check', icon: Users, description: 'Verify uniqueness' },
    { number: 3, title: 'Company Setup', icon: Building2, description: 'Configure company' }
  ];

  // Skip multi-step process for edit mode
  useEffect(() => {
    if (mode === 'edit') {
      setCurrentStep(1);
    }
  }, [mode]);

  // Populate form when editing
  useEffect(() => {
    if (mode === 'edit' && editContact) {
      const nameParts = editContact.name.split(' ');
      setFirstName(nameParts[0] || '');
      setLastName(nameParts.slice(1).join(' ') || '');
      setCompany(editContact.company);
      setRole(editContact.role);
      setNotes(editContact.notes || '');
      
      setEmails(editContact.emails?.map((email, index) => ({
        ...email,
        id: `email-${index + 1}`,
        primary: index === 0
      })) || [{ type: 'work', value: editContact.email, primary: true, id: 'email-1' }]);
      
      setPhones(editContact.phones?.map((phone, index) => ({
        ...phone,
        id: `phone-${index + 1}`,
        primary: index === 0
      })) || [{ type: 'work', value: editContact.phone, primary: true, id: 'phone-1' }]);
      
      setMeetingIds(editContact.meetingIds?.map((meeting, index) => ({
        ...meeting,
        id: `meeting-${index + 1}`,
        primary: index === 0
      })) || []);
    }
  }, [mode, editContact]);

  // Auto-progress through steps when adding
  useEffect(() => {
    if (mode === 'add' && !isProcessing) {
      const timer = setTimeout(() => {
        if (currentStep === 1 && firstName && lastName) {
          // Check for duplicates
          const primaryEmail = emails[0]?.value || '';
          const fullName = `${firstName} ${lastName}`.trim();
          
          const duplicates = existingContacts.filter(contact => {
            const nameMatch = contact.name.toLowerCase().includes(fullName.toLowerCase()) ||
                             fullName.toLowerCase().includes(contact.name.toLowerCase());
            const emailMatch = primaryEmail && (
              contact.email.toLowerCase() === primaryEmail.toLowerCase() ||
              contact.emails?.some(e => e.value.toLowerCase() === primaryEmail.toLowerCase())
            );
            
            return nameMatch || emailMatch;
          });
          
          setPotentialDuplicates(duplicates);
          setCurrentStep(2);
        } else if (currentStep === 2) {
          // Check company
          const companyExists = existingCompanies.some(c => 
            c.name.toLowerCase() === company.toLowerCase()
          );
          setIsNewCompany(!companyExists && company.trim() !== '');
          setCurrentStep(3);
        }
      }, 1000);

      return () => clearTimeout(timer);
    }
  }, [currentStep, firstName, lastName, emails, company, existingContacts, existingCompanies, mode, isProcessing]);

  const addField = (
    fields: ContactField[],
    setFields: (fields: ContactField[]) => void,
    defaultType: string,
    prefix: string
  ) => {
    const newField = { 
      type: defaultType, 
      value: '', 
      primary: false,
      id: `${prefix}-${Date.now()}`
    };
    setFields([...fields, newField]);
  };

  const removeField = (
    index: number,
    fields: ContactField[],
    setFields: (fields: ContactField[]) => void
  ) => {
    if (fields.length > 1) {
      const newFields = fields.filter((_, i) => i !== index);
      setFields(newFields);
    }
  };

  const updateField = (
    index: number,
    field: string,
    value: string | boolean,
    fields: ContactField[],
    setFields: (fields: ContactField[]) => void
  ) => {
    const newFields = [...fields];
    (newFields[index] as any)[field] = value;
    setFields(newFields);
  };

  const moveField = useCallback((dragIndex: number, hoverIndex: number, fields: ContactField[], setFields: (fields: ContactField[]) => void) => {
    const dragField = fields[dragIndex];
    const newFields = [...fields];
    newFields.splice(dragIndex, 1);
    newFields.splice(hoverIndex, 0, dragField);
    setFields(newFields);
  }, []);

  const validateForm = () => {
    const newErrors: { [key: string]: string } = {};
    
    if (!firstName.trim()) {
      newErrors.firstName = 'First name is required';
    }
    if (!lastName.trim()) {
      newErrors.lastName = 'Last name is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleCreateContact = async () => {
    if (!validateForm()) return;

    setIsProcessing(true);
    
    // Simulate processing time
    await new Promise(resolve => setTimeout(resolve, 1500));

    const primaryEmail = emails[0]?.value || '';
    const primaryPhone = phones[0]?.value || '';

    const contactData = {
      name: `${firstName} ${lastName}`,
      email: primaryEmail,
      phone: primaryPhone,
      company: company || 'No Company',
      role: role || 'No Role',
      emails: emails.filter(e => e.value.trim()).map((e, index) => ({ ...e, primary: index === 0 })),
      phones: phones.filter(p => p.value.trim()).map((p, index) => ({ ...p, primary: index === 0 })),
      meetingIds: meetingIds.filter(m => m.value.trim()).map((m, index) => ({ ...m, primary: index === 0 })),
      notes,
      tags: [],
      lastContact: new Date().toISOString(),
      status: 'active' as const,
    };

    if (mode === 'edit' && editContact && onUpdate) {
      onUpdate({
        ...editContact,
        ...contactData,
      });
    } else {
      // Handle merging if duplicate selected
      if (selectedMergeContact) {
        const existingContact = existingContacts.find(c => c.id === selectedMergeContact);
        if (existingContact) {
          const mergedContact = {
            ...existingContact,
            ...contactData,
            emails: [...(existingContact.emails || []), ...emails.filter(e => e.value.trim())],
            phones: [...(existingContact.phones || []), ...phones.filter(p => p.value.trim())],
            meetingIds: [...(existingContact.meetingIds || []), ...meetingIds.filter(m => m.value.trim())],
            notes: [existingContact.notes, notes].filter(Boolean).join('\n\n'),
          };
          onUpdate?.(mergedContact);
        }
      } else {
        const newContact = {
          id: Date.now().toString(),
          ...contactData,
          createdAt: new Date().toISOString(),
        };
        onSave(newContact);
      }
    }

    if (mode === 'add' && addAnother) {
      resetForm();
    } else {
      resetForm();
      onClose();
    }
  };

  const resetForm = () => {
    setCurrentStep(1);
    setFirstName('');
    setLastName('');
    setCompany('');
    setRole('');
    setNotes('');
    setEmails([{ type: 'work', value: '', primary: true, id: 'email-1' }]);
    setPhones([{ type: 'work', value: '', primary: true, id: 'phone-1' }]);
    setMeetingIds([{ type: 'zoom', value: '', primary: true, id: 'meeting-1' }]);
    setErrors({});
    setPotentialDuplicates([]);
    setSelectedMergeContact(null);
    setIsNewCompany(false);
    setCompanyDetails({ domain: '', industry: '', size: '' });
    setIsProcessing(false);
    if (mode === 'edit') {
      setAddAnother(false);
    }
  };

  const handleClose = () => {
    resetForm();
    setAddAnother(false);
    onClose();
  };

  const renderFieldSection = (
    title: string,
    fields: ContactField[],
    setFields: (fields: ContactField[]) => void,
    types: string[],
    placeholder: string,
    prefix: string
  ) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label className="text-sm font-medium text-foreground">{title}</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addField(fields, setFields, types[0], prefix)}
        >
          <Plus className="h-3 w-3 mr-1" />
          Add
        </Button>
      </div>
      <div className="space-y-2">
        {fields.map((field, index) => (
          <DraggableField
            key={field.id}
            field={field}
            index={index}
            fields={fields}
            setFields={setFields}
            types={types}
            placeholder={placeholder}
            moveField={(dragIndex, hoverIndex) => moveField(dragIndex, hoverIndex, fields, setFields)}
            updateField={(idx, fld, val) => updateField(idx, fld, val, fields, setFields)}
            removeField={(idx) => removeField(idx, fields, setFields)}
          />
        ))}
      </div>
    </div>
  );

  const renderStep1 = () => (
    <div className="grid grid-cols-3 gap-8 h-full min-h-[600px]">
      {/* Column 1: Basic Information */}
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium mb-4 text-foreground">Basic Information</h3>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="firstName" className="text-foreground">First Name *</Label>
              <Input
                id="firstName"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="John"
                className={`text-foreground ${errors.firstName ? 'border-red-500' : ''}`}
              />
              {errors.firstName && (
                <p className="text-red-500 text-xs">{errors.firstName}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="lastName" className="text-foreground">Last Name *</Label>
              <Input
                id="lastName"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Doe"
                className={`text-foreground ${errors.lastName ? 'border-red-500' : ''}`}
              />
              {errors.lastName && (
                <p className="text-red-500 text-xs">{errors.lastName}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="company" className="text-foreground">Company</Label>
              <Select value={company} onValueChange={setCompany}>
                <SelectTrigger>
                  <SelectValue placeholder="Select or type company name" />
                </SelectTrigger>
                <SelectContent>
                  {existingCompanies.map(comp => (
                    <SelectItem key={comp.id} value={comp.name}>
                      <div className="flex items-center gap-2">
                        <span className="text-foreground">{comp.name}</span>
                        {comp.industry && (
                          <Badge variant="outline" className="text-xs">{comp.industry}</Badge>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Or type new company name"
                className="mt-2 text-foreground"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="role" className="text-foreground">Role</Label>
              <Input
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Job Title"
                className="text-foreground"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes" className="text-foreground">Notes</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add any notes about this contact..."
                className="min-h-[120px] text-foreground resize-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Column 2: Contact Information */}
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium mb-4 text-foreground">Contact Information</h3>
          
          <div className="space-y-6">
            {renderFieldSection(
              'Email Addresses',
              emails,
              setEmails,
              emailTypes,
              'email@example.com',
              'email'
            )}

            {renderFieldSection(
              'Phone Numbers',
              phones,
              setPhones,
              phoneTypes,
              '+1 (555) 123-4567',
              'phone'
            )}
          </div>
        </div>
      </div>

      {/* Column 3: Meeting Information */}
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium mb-4 text-foreground">Meeting Information</h3>
          
          {renderFieldSection(
            'Meeting IDs',
            meetingIds,
            setMeetingIds,
            meetingTypes,
            'Meeting ID or link',
            'meeting'
          )}
        </div>
      </div>
    </div>
  );

  const renderStep2 = () => (
    <div className="space-y-6 min-h-[500px]">
      <div>
        <h3 className="text-lg font-medium mb-2 text-foreground">Duplicate Check</h3>
        <p className="text-muted-foreground">
          {isProcessing ? 'Checking for duplicates...' : 
          `Found ${potentialDuplicates.length} potential duplicate contact${potentialDuplicates.length !== 1 ? 's' : ''}.`}
        </p>
      </div>

      {isProcessing ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <div className="animate-pulse flex items-center justify-center">
                <Users className="h-12 w-12 text-blue" />
              </div>
              <h4 className="text-lg font-medium mb-2 mt-4 text-foreground">Checking for duplicates...</h4>
              <Progress value={60} className="w-48 mx-auto" />
            </div>
          </CardContent>
        </Card>
      ) : potentialDuplicates.length === 0 ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <Check className="h-12 w-12 text-green-500 mx-auto mb-4" />
              <h4 className="text-lg font-medium mb-2 text-foreground">No Duplicates Found</h4>
              <p className="text-muted-foreground">This contact appears to be unique.</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base text-foreground">Choose an action:</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="create-new"
                  checked={!selectedMergeContact}
                  onCheckedChange={() => setSelectedMergeContact(null)}
                />
                <Label htmlFor="create-new" className="text-foreground">Create as new contact</Label>
              </div>
              
              <div className="space-y-3">
                <Label className="text-foreground">Or merge with existing contact:</Label>
                {potentialDuplicates.map((contact) => (
                  <div key={contact.id} className="flex items-center space-x-3 p-3 border rounded-lg">
                    <Checkbox
                      checked={selectedMergeContact === contact.id}
                      onCheckedChange={() => setSelectedMergeContact(contact.id)}
                    />
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={`/placeholder-avatar-${contact.id}.jpg`} />
                      <AvatarFallback className="bg-muted text-foreground">
                        {contact.name.split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <p className="font-medium text-foreground">{contact.name}</p>
                      <p className="text-sm text-muted-foreground">{contact.email}</p>
                      <p className="text-sm text-muted-foreground">{contact.company}</p>
                    </div>
                    <Badge variant="secondary">{contact.status}</Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );

  const renderStep3 = () => (
    <div className="space-y-6 min-h-[500px]">
      <div>
        <h3 className="text-lg font-medium mb-2 text-foreground">Company Setup</h3>
        <p className="text-muted-foreground">
          {isProcessing ? 'Setting up company...' : (
            isNewCompany 
              ? `"${company}" is a new company. Please provide additional details.`
              : `"${company}" already exists in your database.`
          )}
        </p>
      </div>

      {isProcessing ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <div className="animate-pulse flex items-center justify-center">
                <Building2 className="h-12 w-12 text-blue" />
              </div>
              <h4 className="text-lg font-medium mb-2 mt-4 text-foreground">Setting up company...</h4>
              <Progress value={90} className="w-48 mx-auto" />
            </div>
          </CardContent>
        </Card>
      ) : isNewCompany ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-foreground">Company Details</CardTitle>
            <CardDescription>
              Add information about this new company to your database.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="company-domain" className="text-foreground">Website Domain</Label>
                <Input
                  id="company-domain"
                  value={companyDetails.domain}
                  onChange={(e) => setCompanyDetails(prev => ({ ...prev, domain: e.target.value }))}
                  placeholder="example.com"
                  className="text-foreground"
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="company-industry" className="text-foreground">Industry</Label>
                <Select 
                  value={companyDetails.industry} 
                  onValueChange={(value) => setCompanyDetails(prev => ({ ...prev, industry: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select industry" />
                  </SelectTrigger>
                  <SelectContent>
                    {industryTypes.map(industry => (
                      <SelectItem key={industry} value={industry}>{industry}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="company-size" className="text-foreground">Company Size</Label>
                <Select 
                  value={companyDetails.size} 
                  onValueChange={(value) => setCompanyDetails(prev => ({ ...prev, size: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select size" />
                  </SelectTrigger>
                  <SelectContent>
                    {companySizes.map(size => (
                      <SelectItem key={size} value={size}>{size} employees</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <Building2 className="h-12 w-12 text-blue mx-auto mb-4" />
              <h4 className="text-lg font-medium mb-2 text-foreground">Company Exists</h4>
              <p className="text-muted-foreground">
                This contact will be added to the existing company "{company}".
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );

  const renderStepIndicator = () => (
    <div className="flex items-center justify-between mb-8">
      {steps.map((step, index) => {
        const Icon = step.icon;
        const isActive = currentStep === step.number;
        const isCompleted = currentStep > step.number;
        
        return (
          <div key={step.number} className="flex items-center">
            <div className={`flex items-center gap-3 ${
              isActive ? 'text-blue' : isCompleted ? 'text-green-600' : 'text-muted-foreground'
            }`}>
              <div className={`flex items-center justify-center w-10 h-10 rounded-full border-2 ${
                isActive ? 'border-blue bg-blue-accent' : 
                isCompleted ? 'border-green-600 bg-green-50' : 'border-muted-foreground/30'
              }`}>
                {isCompleted ? (
                  <Check className="h-5 w-5 text-green-600" />
                ) : (
                  <Icon className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="font-medium">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.description}</p>
              </div>
            </div>
            
            {index < steps.length - 1 && (
              <div className={`w-24 h-0.5 mx-4 ${
                currentStep > step.number ? 'bg-green-600' : 'bg-muted-foreground/30'
              }`} />
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <DndProvider backend={HTML5Backend}>
      <Dialog open={isOpen} onOpenChange={handleClose}>
        <DialogContent className="w-[90vw] h-[90vh] max-w-none max-h-none p-0 overflow-hidden">
          <div className="flex flex-col h-full">
            <DialogHeader className="px-8 py-6 border-b shrink-0">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="text-xl text-foreground">
                    {mode === 'edit' ? 'Edit Contact' : 'Add New Contact'}
                  </DialogTitle>
                  <DialogDescription>
                    {mode === 'edit' 
                      ? 'Update the contact information below.'
                      : 'The workflow will guide you through creating the contact.'
                    }
                  </DialogDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={handleClose}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </DialogHeader>

            <div className="flex-1 flex flex-col overflow-hidden">
              {mode === 'add' && (
                <div className="px-8 py-6 border-b shrink-0">
                  {renderStepIndicator()}
                  <Progress value={(currentStep / 3) * 100} className="w-full" />
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-8">
                {mode === 'edit' ? renderStep1() : (
                  <>
                    {currentStep === 1 && renderStep1()}
                    {currentStep === 2 && renderStep2()}
                    {currentStep === 3 && renderStep3()}
                  </>
                )}
              </div>
            </div>

            <div className="border-t px-8 py-6 shrink-0">
              <div className="flex items-center justify-between">
                {mode === 'add' && (
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="addAnother"
                      checked={addAnother}
                      onCheckedChange={(checked) => setAddAnother(checked as boolean)}
                    />
                    <Label htmlFor="addAnother" className="text-sm text-foreground">
                      Add another contact after this one
                    </Label>
                  </div>
                )}
                
                <div className="flex gap-3 ml-auto">
                  <Button variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                  
                  <Button 
                    onClick={handleCreateContact} 
                    disabled={isProcessing}
                    className="btn-blue"
                  >
                    {isProcessing ? 'Processing...' : (
                      mode === 'edit' ? 'Update Contact' : 'Create Contact'
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DndProvider>
  );
}

// Backwards compatibility export
export { ContactModal as AddContactModal };