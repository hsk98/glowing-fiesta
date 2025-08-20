/**
 * Evolution API Types and Interfaces
 * TypeScript-style JSDoc definitions for Evolution API integration
 */

/**
 * @typedef {Object} EvolutionConfig
 * @property {string} baseUrl - Evolution API base URL
 * @property {string} globalApiKey - Global API key for Evolution API
 * @property {number} timeout - Request timeout in milliseconds
 * @property {number} retryAttempts - Number of retry attempts
 * @property {number} retryDelay - Delay between retry attempts in milliseconds
 */

/**
 * @typedef {Object} InstanceConfig
 * @property {string} instanceName - Name of the WhatsApp instance
 * @property {string} apiKey - API key for the specific instance
 * @property {string} webhookUrl - Webhook URL for receiving messages
 * @property {Object} settings - Instance settings
 * @property {boolean} settings.rejectCall - Reject incoming calls
 * @property {boolean} settings.msgCall - Send message on call rejection
 * @property {boolean} settings.groupsIgnore - Ignore group messages
 * @property {boolean} settings.alwaysOnline - Keep instance always online
 * @property {boolean} settings.readMessages - Auto-read messages
 * @property {boolean} settings.readStatus - Auto-read status updates
 */

/**
 * @typedef {'connecting' | 'open' | 'close' | 'qr'} ConnectionState
 */

/**
 * @typedef {Object} InstanceStatus
 * @property {string} instanceName - Name of the instance
 * @property {ConnectionState} state - Current connection state
 * @property {boolean} online - Whether instance is online
 * @property {string|null} qrCode - QR code for connection (if available)
 * @property {number} timestamp - Last update timestamp
 * @property {Object|null} profile - WhatsApp profile information
 * @property {string} profile.name - Profile display name
 * @property {string} profile.number - WhatsApp number
 * @property {string} profile.pictureUrl - Profile picture URL
 */

/**
 * @typedef {Object} QRCodeResponse
 * @property {string} code - QR code data
 * @property {string} base64 - Base64 encoded QR code image
 * @property {number} count - QR code generation count
 */

/**
 * @typedef {'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | 'contact' | 'sticker'} MessageType
 */

/**
 * @typedef {Object} MessageData
 * @property {string} phone - Phone number (with country code)
 * @property {MessageType} type - Type of message
 * @property {string} content - Message content (for text messages)
 * @property {string|null} mediaUrl - URL to media file
 * @property {string|null} mediaType - MIME type of media
 * @property {string|null} caption - Caption for media messages
 * @property {string|null} fileName - Original filename for documents
 * @property {number|null} mediaSize - Size of media file in bytes
 */

/**
 * @typedef {Object} IncomingMessage
 * @property {string} messageId - Unique message ID
 * @property {string} instanceName - Instance that received the message
 * @property {string} from - Sender phone number
 * @property {string} to - Recipient phone number (your WhatsApp number)
 * @property {MessageType} type - Message type
 * @property {string} content - Message content
 * @property {string|null} mediaUrl - Media URL if applicable
 * @property {string|null} mediaType - Media MIME type
 * @property {string|null} caption - Media caption
 * @property {string|null} fileName - Document filename
 * @property {number|null} mediaSize - Media file size
 * @property {number} timestamp - Message timestamp
 * @property {boolean} fromMe - Whether message is from this instance
 * @property {boolean} isGroup - Whether message is from a group
 * @property {string|null} groupId - Group ID if applicable
 * @property {Object|null} quotedMessage - Quoted/replied message
 * @property {Object} metadata - Additional message metadata
 */

/**
 * @typedef {Object} OutgoingMessage
 * @property {string} number - Recipient phone number
 * @property {MessageType} type - Message type
 * @property {string} text - Text content (for text messages)
 * @property {Object|null} media - Media object for media messages
 * @property {string} media.url - Media file URL or base64
 * @property {string} media.type - Media MIME type
 * @property {string|null} media.caption - Media caption
 * @property {string|null} media.fileName - Document filename
 * @property {Object|null} options - Additional message options
 * @property {boolean} options.linkPreview - Show link preview
 * @property {string|null} options.quotedMessageId - ID of message to quote
 */

/**
 * @typedef {Object} SendMessageResponse
 * @property {boolean} success - Whether message was sent successfully
 * @property {string|null} messageId - ID of sent message
 * @property {string|null} error - Error message if failed
 * @property {number} timestamp - Send timestamp
 */

/**
 * @typedef {Object} WebhookPayload
 * @property {string} event - Event type (MESSAGE_RECEIVED, CONNECTION_UPDATE, etc.)
 * @property {string} instanceName - Instance name
 * @property {Object} data - Event data
 * @property {number} timestamp - Event timestamp
 */

/**
 * @typedef {Object} ConnectionUpdateData
 * @property {ConnectionState} state - New connection state
 * @property {string|null} qr - QR code data
 * @property {Object|null} instance - Instance information
 */

/**
 * @typedef {Object} MessageReceivedData
 * @property {Object} key - Message key
 * @property {string} key.id - Message ID
 * @property {string} key.remoteJid - Sender JID
 * @property {boolean} key.fromMe - From this instance
 * @property {Object} message - Message content
 * @property {number} messageTimestamp - Message timestamp
 * @property {string} pushName - Sender name
 * @property {Object|null} quotedMessage - Quoted message
 */

/**
 * @typedef {Object} EvolutionError
 * @property {string} code - Error code
 * @property {string} message - Error message
 * @property {Object|null} details - Additional error details
 * @property {number} status - HTTP status code
 */

/**
 * Error codes for Evolution API
 */
const ERROR_CODES = {
    INSTANCE_NOT_FOUND: 'INSTANCE_NOT_FOUND',
    INSTANCE_NOT_CONNECTED: 'INSTANCE_NOT_CONNECTED',
    INVALID_PHONE_NUMBER: 'INVALID_PHONE_NUMBER',
    MESSAGE_SEND_FAILED: 'MESSAGE_SEND_FAILED',
    QR_CODE_EXPIRED: 'QR_CODE_EXPIRED',
    CONNECTION_TIMEOUT: 'CONNECTION_TIMEOUT',
    API_RATE_LIMITED: 'API_RATE_LIMITED',
    UNAUTHORIZED: 'UNAUTHORIZED',
    NETWORK_ERROR: 'NETWORK_ERROR',
    INVALID_MEDIA: 'INVALID_MEDIA',
    WEBHOOK_VALIDATION_FAILED: 'WEBHOOK_VALIDATION_FAILED'
};

/**
 * Message status constants
 */
const MESSAGE_STATUS = {
    PENDING: 'pending',
    SENT: 'sent',
    DELIVERED: 'delivered',
    READ: 'read',
    FAILED: 'failed'
};

/**
 * Connection states
 */
const CONNECTION_STATES = {
    CONNECTING: 'connecting',
    OPEN: 'open',
    CLOSE: 'close',
    QR: 'qr'
};

/**
 * Webhook event types
 */
const WEBHOOK_EVENTS = {
    MESSAGE_RECEIVED: 'MESSAGE_RECEIVED',
    MESSAGE_STATUS_UPDATE: 'MESSAGE_STATUS_UPDATE',
    CONNECTION_UPDATE: 'CONNECTION_UPDATE',
    QR_CODE_UPDATED: 'QR_CODE_UPDATED',
    INSTANCE_DELETE: 'INSTANCE_DELETE',
    CALL_RECEIVED: 'CALL_RECEIVED',
    GROUP_UPDATE: 'GROUP_UPDATE'
};

module.exports = {
    ERROR_CODES,
    MESSAGE_STATUS,
    CONNECTION_STATES,
    WEBHOOK_EVENTS
};