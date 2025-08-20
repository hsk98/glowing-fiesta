/**
 * Bitrix24 API Types and Interfaces
 * TypeScript-style JSDoc definitions for Bitrix24 integration
 */

/**
 * @typedef {Object} Bitrix24Config
 * @property {string} portalUrl - Bitrix24 portal URL (e.g., https://company.bitrix24.com)
 * @property {string} clientId - OAuth application client ID
 * @property {string} clientSecret - OAuth application client secret
 * @property {string} accessToken - Current access token
 * @property {string} refreshToken - Current refresh token
 * @property {number} tokenExpiresAt - Token expiration timestamp
 * @property {number} timeout - Request timeout in milliseconds
 * @property {number} retryAttempts - Number of retry attempts
 * @property {number} retryDelay - Base delay between retries in milliseconds
 * @property {number} rateLimit - Requests per second limit
 */

/**
 * @typedef {Object} AuthResponse
 * @property {string} access_token - Access token for API calls
 * @property {string} refresh_token - Refresh token for token renewal
 * @property {number} expires_in - Token expiration time in seconds
 * @property {string} scope - Granted permissions scope
 * @property {string} domain - Bitrix24 domain
 * @property {string} server_endpoint - API server endpoint
 * @property {string} status - Authentication status
 * @property {string} client_endpoint - Client endpoint URL
 * @property {string} member_id - Member ID
 * @property {string} user_id - User ID
 * @property {string} application_token - Application token
 */

/**
 * @typedef {Object} Contact
 * @property {string} ID - Contact ID
 * @property {string} NAME - Contact first name
 * @property {string} LAST_NAME - Contact last name
 * @property {string} SECOND_NAME - Contact middle name
 * @property {string} PHONE - Primary phone number
 * @property {Array<PhoneNumber>} PHONE - Phone numbers array
 * @property {string} EMAIL - Primary email
 * @property {Array<Email>} EMAIL - Email addresses array
 * @property {string} WEB - Website URL
 * @property {string} COMPANY_TITLE - Company name
 * @property {string} POST - Position/title
 * @property {string} ADDRESS - Address
 * @property {string} COMMENTS - Comments
 * @property {string} SOURCE_ID - Source identifier
 * @property {string} SOURCE_DESCRIPTION - Source description
 * @property {string} ASSIGNED_BY_ID - Assigned user ID
 * @property {string} CREATED_BY_ID - Creator user ID
 * @property {string} MODIFY_BY_ID - Last modifier user ID
 * @property {string} DATE_CREATE - Creation date
 * @property {string} DATE_MODIFY - Last modification date
 * @property {boolean} OPENED - Contact visibility
 * @property {Object} UF_* - Custom user fields
 */

/**
 * @typedef {Object} PhoneNumber
 * @property {string} VALUE - Phone number value
 * @property {string} VALUE_TYPE - Phone type (WORK, MOBILE, HOME, etc.)
 * @property {string} TYPE_ID - Type identifier
 */

/**
 * @typedef {Object} Email
 * @property {string} VALUE - Email address
 * @property {string} VALUE_TYPE - Email type (WORK, HOME, etc.)
 * @property {string} TYPE_ID - Type identifier
 */

/**
 * @typedef {Object} Lead
 * @property {string} ID - Lead ID
 * @property {string} TITLE - Lead title
 * @property {string} NAME - Contact first name
 * @property {string} LAST_NAME - Contact last name
 * @property {string} SECOND_NAME - Contact middle name
 * @property {string} COMPANY_TITLE - Company name
 * @property {string} SOURCE_ID - Source identifier
 * @property {string} SOURCE_DESCRIPTION - Source description
 * @property {string} STATUS_ID - Lead status
 * @property {string} STATUS_DESCRIPTION - Status description
 * @property {string} STATUS_SEMANTIC_ID - Status semantic (NEW, IN_PROCESS, CONVERTED, etc.)
 * @property {string} POST - Position/title
 * @property {string} ADDRESS - Address
 * @property {string} CURRENCY_ID - Currency code
 * @property {string} OPPORTUNITY - Budget amount
 * @property {boolean} OPENED - Lead visibility
 * @property {string} COMMENTS - Comments
 * @property {Array<PhoneNumber>} PHONE - Phone numbers
 * @property {Array<Email>} EMAIL - Email addresses
 * @property {string} WEB - Website URL
 * @property {string} ASSIGNED_BY_ID - Assigned user ID
 * @property {string} CREATED_BY_ID - Creator user ID
 * @property {string} MODIFY_BY_ID - Last modifier user ID
 * @property {string} DATE_CREATE - Creation date
 * @property {string} DATE_MODIFY - Last modification date
 * @property {string} DATE_CLOSED - Close date
 * @property {Object} UF_* - Custom user fields
 */

/**
 * @typedef {Object} Deal
 * @property {string} ID - Deal ID
 * @property {string} TITLE - Deal title
 * @property {string} TYPE_ID - Deal type
 * @property {string} STAGE_ID - Deal stage
 * @property {string} PROBABILITY - Success probability
 * @property {string} CURRENCY_ID - Currency code
 * @property {string} OPPORTUNITY - Deal amount
 * @property {string} TAX_VALUE - Tax amount
 * @property {string} LEAD_ID - Related lead ID
 * @property {string} COMPANY_ID - Related company ID
 * @property {string} CONTACT_ID - Related contact ID
 * @property {string} QUOTE_ID - Related quote ID
 * @property {string} BEGINDATE - Start date
 * @property {string} CLOSEDATE - Close date
 * @property {string} ASSIGNED_BY_ID - Assigned user ID
 * @property {string} CREATED_BY_ID - Creator user ID
 * @property {string} MODIFY_BY_ID - Last modifier user ID
 * @property {string} DATE_CREATE - Creation date
 * @property {string} DATE_MODIFY - Last modification date
 * @property {boolean} OPENED - Deal visibility
 * @property {string} CLOSED - Deal status
 * @property {string} COMMENTS - Comments
 * @property {Object} UF_* - Custom user fields
 */

/**
 * @typedef {Object} Company
 * @property {string} ID - Company ID
 * @property {string} TITLE - Company name
 * @property {string} LOGO - Logo file ID
 * @property {string} LEAD_ID - Related lead ID
 * @property {string} COMPANY_TYPE - Company type
 * @property {string} INDUSTRY - Industry
 * @property {string} EMPLOYEES - Number of employees
 * @property {string} CURRENCY_ID - Currency code
 * @property {string} REVENUE - Annual revenue
 * @property {string} OPENED - Company visibility
 * @property {string} COMMENTS - Comments
 * @property {Array<PhoneNumber>} PHONE - Phone numbers
 * @property {Array<Email>} EMAIL - Email addresses
 * @property {string} WEB - Website URL
 * @property {string} ADDRESS - Address
 * @property {string} ASSIGNED_BY_ID - Assigned user ID
 * @property {string} CREATED_BY_ID - Creator user ID
 * @property {string} MODIFY_BY_ID - Last modifier user ID
 * @property {string} DATE_CREATE - Creation date
 * @property {string} DATE_MODIFY - Last modification date
 * @property {Object} UF_* - Custom user fields
 */

/**
 * @typedef {Object} TimelineComment
 * @property {string} ID - Comment ID
 * @property {string} ENTITY_ID - Entity ID
 * @property {string} ENTITY_TYPE - Entity type (LEAD, DEAL, CONTACT, COMPANY)
 * @property {string} COMMENT - Comment text
 * @property {string} AUTHOR_ID - Author user ID
 * @property {string} DATE_CREATE - Creation date
 * @property {Array<File>} FILES - Attached files
 */

/**
 * @typedef {Object} File
 * @property {string} ID - File ID
 * @property {string} NAME - File name
 * @property {string} SIZE - File size in bytes
 * @property {string} TYPE - MIME type
 * @property {string} CONTENT - Base64 encoded content
 * @property {string} URL - File download URL
 */

/**
 * @typedef {Object} ApiResponse
 * @property {*} result - Response data
 * @property {Array<*>} result - Response data (when result is array)
 * @property {number} total - Total count (for list responses)
 * @property {Object} error - Error information
 * @property {string} error.error - Error code
 * @property {string} error.error_description - Error description
 * @property {Object} time - Execution time information
 * @property {number} time.start - Start timestamp
 * @property {number} time.finish - Finish timestamp
 * @property {number} time.duration - Duration in seconds
 * @property {number} time.processing - Processing time
 * @property {string} time.date_start - Start date
 * @property {string} time.date_finish - Finish date
 */

/**
 * @typedef {Object} ListResponse
 * @property {Array<*>} result - Array of entities
 * @property {number} total - Total count
 * @property {Object} next - Next page token
 * @property {Object} time - Execution time
 */

/**
 * @typedef {Object} CrmStatusResponse
 * @property {Object} result - Status data
 * @property {string} result.STATUS_ID - Status ID
 * @property {string} result.NAME - Status name
 * @property {string} result.SORT - Sort order
 * @property {string} result.SYSTEM - System status flag
 * @property {string} result.ENTITY_ID - Entity type
 */

/**
 * @typedef {Object} UserFieldResponse
 * @property {Object} result - User field data
 * @property {string} result.ID - Field ID
 * @property {string} result.FIELD_NAME - Field name
 * @property {string} result.USER_TYPE_ID - Field type
 * @property {string} result.XML_ID - External ID
 * @property {string} result.SORT - Sort order
 * @property {string} result.MULTIPLE - Multiple values flag
 * @property {string} result.MANDATORY - Required field flag
 * @property {string} result.SHOW_FILTER - Show in filter flag
 * @property {string} result.SHOW_IN_LIST - Show in list flag
 * @property {string} result.EDIT_IN_LIST - Edit in list flag
 * @property {string} result.IS_SEARCHABLE - Searchable flag
 * @property {Object} result.LIST - List of values (for enum fields)
 */

/**
 * @typedef {Object} ActivityResponse
 * @property {Object} result - Activity data
 * @property {string} result.ID - Activity ID
 * @property {string} result.OWNER_ID - Owner entity ID
 * @property {string} result.OWNER_TYPE_ID - Owner entity type
 * @property {string} result.TYPE_ID - Activity type
 * @property {string} result.PROVIDER_ID - Provider ID
 * @property {string} result.PROVIDER_TYPE_ID - Provider type
 * @property {string} result.SUBJECT - Activity subject
 * @property {string} result.START_TIME - Start time
 * @property {string} result.END_TIME - End time
 * @property {string} result.DEADLINE - Deadline
 * @property {string} result.COMPLETED - Completion flag
 * @property {string} result.STATUS - Activity status
 * @property {string} result.RESPONSIBLE_ID - Responsible user ID
 * @property {string} result.CREATED - Creation date
 * @property {string} result.AUTHOR_ID - Author user ID
 * @property {string} result.LAST_UPDATED - Last update date
 * @property {string} result.EDITOR_ID - Last editor user ID
 * @property {string} result.DESCRIPTION - Activity description
 * @property {string} result.DESCRIPTION_TYPE - Description type
 * @property {string} result.DIRECTION - Communication direction
 * @property {string} result.LOCATION - Location
 * @property {string} result.NOTIFY_TYPE - Notification type
 * @property {string} result.PRIORITY - Priority level
 * @property {Object} result.COMMUNICATIONS - Communication details
 * @property {Array<File>} result.FILES - Attached files
 */

/**
 * Error codes for Bitrix24 API
 */
const ERROR_CODES = {
    // Authentication errors
    INVALID_TOKEN: 'invalid_token',
    EXPIRED_TOKEN: 'expired_token',
    INSUFFICIENT_SCOPE: 'insufficient_scope',
    INVALID_GRANT: 'invalid_grant',
    AUTHORIZATION_ERROR: 'authorization_error',
    
    // API errors
    INVALID_REQUEST: 'invalid_request',
    ACCESS_DENIED: 'access_denied',
    METHOD_NOT_FOUND: 'method_not_found',
    INVALID_PARAMETER: 'invalid_parameter',
    ENTITY_NOT_FOUND: 'entity_not_found',
    DUPLICATE_ENTRY: 'duplicate_entry',
    
    // Rate limiting
    QUOTA_EXCEEDED: 'quota_exceeded',
    RATE_LIMITED: 'rate_limited',
    
    // System errors
    NETWORK_ERROR: 'network_error',
    SERVER_ERROR: 'server_error',
    TIMEOUT_ERROR: 'timeout_error',
    UNKNOWN_ERROR: 'unknown_error'
};

/**
 * Entity types in Bitrix24 CRM
 */
const ENTITY_TYPES = {
    LEAD: 'LEAD',
    DEAL: 'DEAL',
    CONTACT: 'CONTACT',
    COMPANY: 'COMPANY',
    QUOTE: 'QUOTE',
    INVOICE: 'INVOICE',
    ACTIVITY: 'ACTIVITY'
};

/**
 * Communication types
 */
const COMMUNICATION_TYPES = {
    PHONE: 'PHONE',
    EMAIL: 'EMAIL',
    WEB: 'WEB',
    IM: 'IM',
    OTHER: 'OTHER'
};

/**
 * Phone number types
 */
const PHONE_TYPES = {
    WORK: 'WORK',
    MOBILE: 'MOBILE',
    FAX: 'FAX',
    HOME: 'HOME',
    PAGER: 'PAGER',
    MAILING: 'MAILING',
    OTHER: 'OTHER'
};

/**
 * Email types
 */
const EMAIL_TYPES = {
    WORK: 'WORK',
    HOME: 'HOME',
    MAILING: 'MAILING',
    OTHER: 'OTHER'
};

/**
 * Lead statuses
 */
const LEAD_STATUSES = {
    NEW: 'NEW',
    IN_PROCESS: 'IN_PROCESS',
    PROCESSED: 'PROCESSED',
    CONVERTED: 'CONVERTED',
    JUNK: 'JUNK'
};

/**
 * Deal stages
 */
const DEAL_STAGES = {
    NEW: 'NEW',
    PREPARATION: 'PREPARATION',
    PREPAYMENT_INVOICE: 'PREPAYMENT_INVOICE',
    EXECUTING: 'EXECUTING',
    FINAL_INVOICE: 'FINAL_INVOICE',
    WON: 'WON',
    LOSE: 'LOSE',
    APOLOGY: 'APOLOGY'
};

/**
 * Activity types
 */
const ACTIVITY_TYPES = {
    CALL: 'CALL',
    MEETING: 'MEETING',
    TASK: 'TASK',
    EMAIL: 'EMAIL',
    SMS: 'SMS'
};

/**
 * Source types for WhatsApp integration
 */
const SOURCE_TYPES = {
    WHATSAPP: 'WHATSAPP',
    WEBSITE: 'WEBSITE',
    PHONE: 'PHONE',
    EMAIL: 'EMAIL',
    ADVERTISING: 'ADVERTISING',
    PARTNER: 'PARTNER',
    RECOMMENDATION: 'RECOMMENDATION',
    OTHER: 'OTHER'
};

module.exports = {
    ERROR_CODES,
    ENTITY_TYPES,
    COMMUNICATION_TYPES,
    PHONE_TYPES,
    EMAIL_TYPES,
    LEAD_STATUSES,
    DEAL_STAGES,
    ACTIVITY_TYPES,
    SOURCE_TYPES
};