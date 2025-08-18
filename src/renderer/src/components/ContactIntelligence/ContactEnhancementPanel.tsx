import React from 'react';
import {
  User,
  Loader2,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertTriangle,
  ExternalLink,
  Calendar,
  Clock,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
  Alert,
  AlertDescription,
} from '../../ui';
import { Contact } from '../../types/contacts';

interface ContactEnhancementPanelProps {
  contact: Contact | null;
  loadingProfile: boolean;
  lastEnhanced: Date | null;
  debugInfo: string[];
  error: string | null;
  onLoadContact: () => Promise<void>;
  onEnhanceContact: () => Promise<void>;
  selectedContactId?: string;
}

const ContactEnhancementPanel: React.FC<ContactEnhancementPanelProps> = ({
  contact,
  loadingProfile,
  lastEnhanced,
  debugInfo,
  error,
  onLoadContact,
  onEnhanceContact,
  selectedContactId,
}) => {
  if (!selectedContactId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center">
            <User className="h-4 w-4 mr-2" />
            Contact Enhancement
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <User className="h-8 w-8 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              Select a contact to view enhancement options
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium flex items-center">
          <User className="h-4 w-4 mr-2" />
          Contact Enhancement
          {contact && (
            <Badge variant="outline" className="ml-2">
              {contact.first_name} {contact.last_name}
            </Badge>
          )}
        </CardTitle>
        <div className="flex items-center space-x-2">
          <Button
            onClick={onLoadContact}
            disabled={loadingProfile}
            size="sm"
            variant="outline"
          >
            {loadingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Refresh
          </Button>
          <Button
            onClick={onEnhanceContact}
            disabled={loadingProfile || !contact}
            size="sm"
          >
            {loadingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="h-4 w-4" />
            )}
            Enhance
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {error && (
          <Alert className="mb-4">
            <XCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loadingProfile && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            <span className="text-muted-foreground">
              Loading contact data...
            </span>
          </div>
        )}

        {!loadingProfile && !contact && (
          <div className="text-center py-8">
            <AlertTriangle className="h-8 w-8 text-yellow-500 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              Contact not found or failed to load
            </p>
          </div>
        )}

        {!loadingProfile && contact && (
          <div className="space-y-4">
            {/* Contact Overview */}
            <div className="flex items-start space-x-3 p-4 bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)] rounded-[var(--radius-lg)]">
              <Avatar className="h-12 w-12">
                <AvatarImage src="" />
                <AvatarFallback>
                  {(contact.first_name?.[0] || '') +
                    (contact.last_name?.[0] || '')}
                </AvatarFallback>
              </Avatar>

              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-medium">
                  {contact.first_name} {contact.last_name}
                </h3>
                <div className="text-xs text-muted-foreground space-y-1 mt-1">
                  {contact.email && <p className="truncate">{contact.email}</p>}
                  {contact.company && (
                    <p className="truncate">{contact.company}</p>
                  )}
                  {contact.job_title && (
                    <p className="truncate">{contact.job_title}</p>
                  )}
                  {contact.phone && <p className="truncate">{contact.phone}</p>}
                </div>
              </div>
            </div>

            {/* Enhancement Status */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Enhancement Status</h4>

              {lastEnhanced ? (
                <div className="flex items-center space-x-2 text-sm text-[var(--color-success-600)]">
                  <CheckCircle className="h-4 w-4" />
                  <span>
                    Last enhanced: {lastEnhanced.toLocaleDateString()}
                  </span>
                  <Clock className="h-4 w-4" />
                  <span>{lastEnhanced.toLocaleTimeString()}</span>
                </div>
              ) : (
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                  <Calendar className="h-4 w-4" />
                  <span>Not yet enhanced</span>
                </div>
              )}
            </div>

            {/* Contact Fields Analysis */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Data Completeness</h4>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>Name:</span>
                  <Badge
                    variant={
                      contact.first_name && contact.last_name
                        ? 'default'
                        : 'outline'
                    }
                  >
                    {contact.first_name && contact.last_name
                      ? 'Complete'
                      : 'Partial'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Email:</span>
                  <Badge variant={contact.email ? 'default' : 'outline'}>
                    {contact.email ? 'Present' : 'Missing'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Company:</span>
                  <Badge variant={contact.company ? 'default' : 'outline'}>
                    {contact.company ? 'Present' : 'Missing'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Title:</span>
                  <Badge variant={contact.job_title ? 'default' : 'outline'}>
                    {contact.job_title ? 'Present' : 'Missing'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Phone:</span>
                  <Badge variant={contact.phone ? 'default' : 'outline'}>
                    {contact.phone ? 'Present' : 'Missing'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Notes:</span>
                  <Badge variant={contact.notes ? 'default' : 'outline'}>
                    {contact.notes ? 'Present' : 'Missing'}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Enhancement Opportunities */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Enhancement Opportunities</h4>
              <div className="space-y-1 text-xs">
                {!contact.company && (
                  <div className="flex items-center space-x-2 text-[var(--color-brand-600)]">
                    <ExternalLink className="h-3 w-3" />
                    <span>
                      Company information can be enhanced via LinkedIn
                    </span>
                  </div>
                )}
                {!contact.job_title && (
                  <div className="flex items-center space-x-2 text-[var(--color-brand-600)]">
                    <ExternalLink className="h-3 w-3" />
                    <span>Job title can be enhanced via LinkedIn</span>
                  </div>
                )}
                {!contact.phone && (
                  <div className="flex items-center space-x-2 text-[var(--color-brand-600)]">
                    <ExternalLink className="h-3 w-3" />
                    <span>
                      Phone number may be available via public profiles
                    </span>
                  </div>
                )}
                {contact.company && contact.first_name && contact.last_name && (
                  <div className="flex items-center space-x-2 text-[var(--color-success-600)]">
                    <CheckCircle className="h-3 w-3" />
                    <span>Ready for comprehensive profile enhancement</span>
                  </div>
                )}
              </div>
            </div>

            {/* Debug Information */}
            {debugInfo.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">Debug Info</h4>
                <div className="bg-[var(--color-gray-100)] dark:bg-[var(--color-gray-800)] p-2 rounded-[var(--radius-sm)] text-xs font-mono space-y-1 max-h-32 overflow-y-auto">
                  {debugInfo.map((info, index) => (
                    <div key={index} className="text-[var(--color-gray-600)]">
                      {info}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ContactEnhancementPanel;
