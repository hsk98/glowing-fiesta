/**
 * Evolution API Webhook Handler
 * Processes incoming webhooks from Evolution API for WhatsApp events
 */

const crypto = require('crypto');
const { WEBHOOK_EVENTS, ERROR_CODES } = require('./types');

class EvolutionWebhookHandler {
    constructor(options = {}) {
        this.webhookSecret = options.webhookSecret || process.env.EVOLUTION_WEBHOOK_SECRET;
        this.validateSignature = options.validateSignature !== false;
        this.logger = options.logger || console;
    }

    /**
     * Process incoming webhook payload
     * @param {Object} req - Express request object
     * @param {Object} res - Express response object
     * @returns {Promise<Object>} Processed webhook data
     */
    async processWebhook(req, res) {
        try {
            // Validate webhook signature if enabled
            if (this.validateSignature && !this._validateSignature(req)) {
                const error = this._createError(ERROR_CODES.WEBHOOK_VALIDATION_FAILED, 'Invalid webhook signature');
                res.status(401).json({ error: 'Unauthorized' });
                throw error;
            }

            const payload = req.body;
            this.logger.info('[Evolution Webhook] Received webhook:', {
                event: payload.event,
                instance: payload.instance,
                timestamp: payload.date_time
            });

            // Process different webhook events
            let processedData;
            switch (payload.event) {
                case WEBHOOK_EVENTS.MESSAGE_RECEIVED:
                case 'MESSAGES_UPSERT':
                    processedData = await this._handleMessageReceived(payload);
                    break;

                case WEBHOOK_EVENTS.MESSAGE_STATUS_UPDATE:
                case 'MESSAGES_UPDATE':
                    processedData = await this._handleMessageStatusUpdate(payload);
                    break;

                case WEBHOOK_EVENTS.CONNECTION_UPDATE:
                    processedData = await this._handleConnectionUpdate(payload);
                    break;

                case WEBHOOK_EVENTS.QR_CODE_UPDATED:
                case 'QRCODE_UPDATED':
                    processedData = await this._handleQRCodeUpdate(payload);
                    break;

                case WEBHOOK_EVENTS.CALL_RECEIVED:
                    processedData = await this._handleCallReceived(payload);
                    break;

                case 'APPLICATION_STARTUP':
                    processedData = await this._handleApplicationStartup(payload);
                    break;

                default:
                    this.logger.warn('[Evolution Webhook] Unknown event type:', payload.event);
                    processedData = {
                        event: payload.event,
                        instance: payload.instance,
                        processed: false,
                        data: payload.data
                    };
            }

            // Send success response
            res.status(200).json({ 
                success: true, 
                processed: true,
                event: payload.event 
            });

            return processedData;

        } catch (error) {
            this.logger.error('[Evolution Webhook] Processing error:', error);
            
            if (!res.headersSent) {
                res.status(500).json({ 
                    error: 'Webhook processing failed',
                    message: error.message 
                });
            }

            throw error;
        }
    }

    /**
     * Handle incoming message webhook
     * @private
     */
    async _handleMessageReceived(payload) {
        try {
            const messageData = payload.data;
            const instanceName = payload.instance;

            // Extract messages from the payload
            const messages = this._extractMessages(messageData);
            const processedMessages = [];

            for (const msg of messages) {
                const processedMessage = this._parseIncomingMessage(msg, instanceName);
                if (processedMessage) {
                    processedMessages.push(processedMessage);
                    this.logger.info('[Evolution Webhook] Message processed:', {
                        messageId: processedMessage.messageId,
                        from: processedMessage.from,
                        type: processedMessage.type,
                        instance: instanceName
                    });
                }
            }

            return {
                event: WEBHOOK_EVENTS.MESSAGE_RECEIVED,
                instance: instanceName,
                messages: processedMessages,
                timestamp: Date.now()
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] Message processing error:', error);
            throw error;
        }
    }

    /**
     * Handle message status update webhook
     * @private
     */
    async _handleMessageStatusUpdate(payload) {
        try {
            const statusData = payload.data;
            const instanceName = payload.instance;

            return {
                event: WEBHOOK_EVENTS.MESSAGE_STATUS_UPDATE,
                instance: instanceName,
                messageId: statusData.key?.id,
                status: this._mapMessageStatus(statusData.status),
                timestamp: statusData.messageTimestamp || Date.now()
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] Status update error:', error);
            throw error;
        }
    }

    /**
     * Handle connection status update webhook
     * @private
     */
    async _handleConnectionUpdate(payload) {
        try {
            const connectionData = payload.data;
            const instanceName = payload.instance;

            return {
                event: WEBHOOK_EVENTS.CONNECTION_UPDATE,
                instance: instanceName,
                state: connectionData.state,
                online: connectionData.state === 'open',
                qrCode: connectionData.qr || null,
                timestamp: Date.now()
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] Connection update error:', error);
            throw error;
        }
    }

    /**
     * Handle QR code update webhook
     * @private
     */
    async _handleQRCodeUpdate(payload) {
        try {
            const qrData = payload.data;
            const instanceName = payload.instance;

            return {
                event: WEBHOOK_EVENTS.QR_CODE_UPDATED,
                instance: instanceName,
                qrCode: {
                    code: qrData.qrcode?.code,
                    base64: qrData.qrcode?.base64,
                    count: qrData.qrcode?.count || 0
                },
                timestamp: Date.now()
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] QR code update error:', error);
            throw error;
        }
    }

    /**
     * Handle incoming call webhook
     * @private
     */
    async _handleCallReceived(payload) {
        try {
            const callData = payload.data;
            const instanceName = payload.instance;

            return {
                event: WEBHOOK_EVENTS.CALL_RECEIVED,
                instance: instanceName,
                from: callData.from,
                callId: callData.id,
                timestamp: callData.date || Date.now()
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] Call handling error:', error);
            throw error;
        }
    }

    /**
     * Handle application startup webhook
     * @private
     */
    async _handleApplicationStartup(payload) {
        try {
            const instanceName = payload.instance;

            return {
                event: 'APPLICATION_STARTUP',
                instance: instanceName,
                timestamp: Date.now()
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] Startup handling error:', error);
            throw error;
        }
    }

    /**
     * Extract messages from webhook data
     * @private
     */
    _extractMessages(data) {
        // Handle different payload structures
        if (Array.isArray(data)) {
            return data;
        } else if (data.messages && Array.isArray(data.messages)) {
            return data.messages;
        } else if (data.message) {
            return [data];
        } else {
            return [data];
        }
    }

    /**
     * Parse incoming message into standardized format
     * @private
     * @param {Object} messageData - Raw message data from Evolution API
     * @param {string} instanceName - Instance name
     * @returns {IncomingMessage|null} Parsed message or null if invalid
     */
    _parseIncomingMessage(messageData, instanceName) {
        try {
            const key = messageData.key;
            const message = messageData.message;
            
            if (!key || !message) {
                this.logger.warn('[Evolution Webhook] Invalid message structure');
                return null;
            }

            // Skip messages from this instance (fromMe = true)
            if (key.fromMe) {
                return null;
            }

            // Extract basic message info
            const messageId = key.id;
            const from = this._formatPhoneNumber(key.remoteJid);
            const timestamp = messageData.messageTimestamp * 1000; // Convert to milliseconds
            const isGroup = key.remoteJid?.includes('@g.us');
            const groupId = isGroup ? key.remoteJid : null;

            // Determine message type and extract content
            const { type, content, mediaData } = this._extractMessageContent(message);

            // Handle quoted messages
            const quotedMessage = messageData.quotedMessage ? {
                id: messageData.quotedMessage.key?.id,
                content: this._extractMessageContent(messageData.quotedMessage.message).content
            } : null;

            return {
                messageId,
                instanceName,
                from,
                to: instanceName, // The instance receiving the message
                type,
                content,
                mediaUrl: mediaData?.url || null,
                mediaType: mediaData?.mimeType || null,
                caption: mediaData?.caption || null,
                fileName: mediaData?.fileName || null,
                mediaSize: mediaData?.fileLength || null,
                timestamp,
                fromMe: false,
                isGroup,
                groupId,
                quotedMessage,
                metadata: {
                    pushName: messageData.pushName,
                    participant: messageData.participant,
                    rawMessage: messageData
                }
            };

        } catch (error) {
            this.logger.error('[Evolution Webhook] Message parsing error:', error);
            return null;
        }
    }

    /**
     * Extract message content based on message type
     * @private
     */
    _extractMessageContent(message) {
        // Text message
        if (message.conversation) {
            return {
                type: 'text',
                content: message.conversation,
                mediaData: null
            };
        }

        // Extended text message
        if (message.extendedTextMessage) {
            return {
                type: 'text',
                content: message.extendedTextMessage.text,
                mediaData: null
            };
        }

        // Image message
        if (message.imageMessage) {
            return {
                type: 'image',
                content: message.imageMessage.caption || '',
                mediaData: {
                    url: message.imageMessage.url,
                    mimeType: message.imageMessage.mimetype,
                    caption: message.imageMessage.caption,
                    fileLength: message.imageMessage.fileLength,
                    fileName: null
                }
            };
        }

        // Video message
        if (message.videoMessage) {
            return {
                type: 'video',
                content: message.videoMessage.caption || '',
                mediaData: {
                    url: message.videoMessage.url,
                    mimeType: message.videoMessage.mimetype,
                    caption: message.videoMessage.caption,
                    fileLength: message.videoMessage.fileLength,
                    fileName: null
                }
            };
        }

        // Audio message
        if (message.audioMessage) {
            return {
                type: 'audio',
                content: '',
                mediaData: {
                    url: message.audioMessage.url,
                    mimeType: message.audioMessage.mimetype,
                    fileLength: message.audioMessage.fileLength,
                    fileName: null,
                    duration: message.audioMessage.seconds
                }
            };
        }

        // Document message
        if (message.documentMessage) {
            return {
                type: 'document',
                content: message.documentMessage.caption || '',
                mediaData: {
                    url: message.documentMessage.url,
                    mimeType: message.documentMessage.mimetype,
                    fileName: message.documentMessage.fileName,
                    fileLength: message.documentMessage.fileLength,
                    caption: message.documentMessage.caption
                }
            };
        }

        // Sticker message
        if (message.stickerMessage) {
            return {
                type: 'sticker',
                content: '',
                mediaData: {
                    url: message.stickerMessage.url,
                    mimeType: message.stickerMessage.mimetype,
                    fileLength: message.stickerMessage.fileLength
                }
            };
        }

        // Location message
        if (message.locationMessage) {
            return {
                type: 'location',
                content: `Location: ${message.locationMessage.degreesLatitude}, ${message.locationMessage.degreesLongitude}`,
                mediaData: {
                    latitude: message.locationMessage.degreesLatitude,
                    longitude: message.locationMessage.degreesLongitude,
                    name: message.locationMessage.name,
                    address: message.locationMessage.address
                }
            };
        }

        // Contact message
        if (message.contactMessage) {
            return {
                type: 'contact',
                content: message.contactMessage.displayName || 'Contact',
                mediaData: {
                    displayName: message.contactMessage.displayName,
                    vcard: message.contactMessage.vcard
                }
            };
        }

        // Unknown message type
        this.logger.warn('[Evolution Webhook] Unknown message type:', Object.keys(message));
        return {
            type: 'text',
            content: 'Unsupported message type',
            mediaData: null
        };
    }

    /**
     * Format phone number from JID format
     * @private
     */
    _formatPhoneNumber(jid) {
        if (!jid) return null;
        
        // Extract phone number from JID format
        const phoneMatch = jid.match(/^(\d+)@/);
        if (phoneMatch) {
            const phone = phoneMatch[1];
            return phone.startsWith('+') ? phone : '+' + phone;
        }
        
        return jid;
    }

    /**
     * Map Evolution API message status to internal status
     * @private
     */
    _mapMessageStatus(status) {
        const statusMap = {
            1: 'sent',
            2: 'delivered',
            3: 'read',
            4: 'failed'
        };
        
        return statusMap[status] || 'unknown';
    }

    /**
     * Validate webhook signature
     * @private
     */
    _validateSignature(req) {
        if (!this.webhookSecret) {
            this.logger.warn('[Evolution Webhook] No webhook secret configured, skipping validation');
            return true;
        }

        const signature = req.headers['x-signature'] || req.headers['x-hub-signature-256'];
        if (!signature) {
            this.logger.warn('[Evolution Webhook] No signature header found');
            return false;
        }

        const payload = JSON.stringify(req.body);
        const expectedSignature = crypto
            .createHmac('sha256', this.webhookSecret)
            .update(payload)
            .digest('hex');

        const receivedSignature = signature.replace('sha256=', '');
        
        return crypto.timingSafeEqual(
            Buffer.from(expectedSignature, 'hex'),
            Buffer.from(receivedSignature, 'hex')
        );
    }

    /**
     * Create standardized error object
     * @private
     */
    _createError(code, message, details = null) {
        const error = new Error(message);
        error.code = code;
        error.details = details;
        return error;
    }
}

module.exports = EvolutionWebhookHandler;