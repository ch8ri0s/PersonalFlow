/**
 * IPC channel names for communication between renderer and main processes
 */

// System channels
export const SAVE_SETTINGS = 'save-settings';
export const GET_SETTINGS = 'get-settings';
export const RESET_DATABASE = 'reset-database';
export const GET_APP_VERSION = 'get-app-version';
export const LOG = 'log';

// Organization channels
export const ORG_CREATE = 'organization:create';
export const ORG_UPDATE = 'organization:update';
export const ORG_DELETE = 'organization:delete';
export const ORG_GET_ALL = 'organization:getAll';
export const ORG_GET_BY_ID = 'organization:getById';
export const ORG_GET_BY_USER = 'organization:getByUser';
export const ORG_SEARCH = 'organization:search';

// Contact channels
export const CONTACT_CREATE = 'contact:create';
export const CONTACT_UPDATE = 'contact:update';
export const CONTACT_DELETE = 'contact:delete';
export const CONTACT_GET_ALL = 'contact:getAll';
export const CONTACT_GET_BY_ID = 'contact:getById';
export const CONTACT_GET_BY_USER = 'contact:getByUser';
export const CONTACT_GET_BY_ORG = 'contact:getByOrg';
export const CONTACT_SEARCH = 'contact:search';
export const CONTACT_ADD_TAG = 'contact:addTag';
export const CONTACT_REMOVE_TAG = 'contact:removeTag';
export const CONTACT_GET_TAGS = 'contact:getTags';
export const CONTACT_UPDATE_LAST_CONTACTED = 'contact:updateLastContacted';

// Reminder channels
export const GET_UPCOMING_REMINDERS = 'get-upcoming-reminders';
export const GET_REMINDER_BY_ID = 'get-reminder-by-id';
export const GET_REMINDERS_BY_CONTACT_ID = 'get-reminders-by-contact-id';
export const SAVE_REMINDER = 'save-reminder';

// Note channels
export const GET_NOTES_BY_CONTACT_ID = 'get-notes-by-contact-id';
export const SAVE_NOTE = 'save-note'; 
// Company tracking channels
export const COMPANY_PROCESS_ALL_CONTACTS = 'company:processAllContacts';
export const COMPANY_CLUSTER_SECTORS = 'company:clusterSectors';
export const COMPANY_GET_STATS = 'company:getStats';
export const COMPANY_GET_ALL = 'company:getAllCompanies';
export const COMPANY_GET_CONTACTS = 'company:getContactsByCompanyId';
export const COMPANY_TRACK_BY_DOMAIN = 'company:trackByDomain';
export const COMPANY_GET_HISTORY = 'company:getHistory';
export const COMPANY_LINK_CONTACT = 'company:linkContact';
