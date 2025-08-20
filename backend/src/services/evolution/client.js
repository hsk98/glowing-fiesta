/**
 * Evolution API Client
 * Handles all interactions with Evolution API for WhatsApp integration
 */

const axios = require('axios');
const { ERROR_CODES, CONNECTION_STATES, MESSAGE_STATUS } = require('./types');

class EvolutionAPIClient {
    /**
     * Initialize Evolution API Client
     * @param {EvolutionConfig} config - Evolution API configuration
     */
    constructor(config) {
        this.config = {
            baseUrl: config.baseUrl || process.env.EVOLUTION_API_URL || 'http://localhost:8080',
            globalApiKey: config.globalApiKey || process.env.EVOLUTION_API_KEY,
            timeout: config.timeout || 30000,
            retryAttempts: config.retryAttempts || 3,
            retryDelay: config.retryDelay || 1000,
            ...config
        };

        this.axiosInstance = axios.create({
            baseURL: this.config.baseUrl,
            timeout: this.config.timeout,
            headers: {
                'Content-Type': 'application/json',
                'apikey': this.config.globalApiKey
            }
        });

        // Add request interceptor for logging
        this.axiosInstance.interceptors.request.use(
            (config) => {
                console.log(`[EvolutionAPI] ${config.method?.toUpperCase()} ${config.url}`);
                return config;
            },
            (error) => {
                console.error('[EvolutionAPI] Request error:', error.message);
                return Promise.reject(error);
            }
        );

        // Add response interceptor for error handling
        this.axiosInstance.interceptors.response.use(
            (response) => {
                console.log(`[EvolutionAPI] Response: ${response.status} ${response.statusText}`);
                return response;
            },
            (error) => {
                console.error('[EvolutionAPI] Response error:', error.response?.data || error.message);
                return Promise.reject(this._handleApiError(error));
            }
        );
    }

    /**
     * Create a new WhatsApp instance
     * @param {string} instanceName - Name for the instance
     * @param {InstanceConfig} options - Instance configuration options
     * @returns {Promise<Object>} Instance creation response
     */
    async createInstance(instanceName, options = {}) {
        try {
            const instanceConfig = {
                instanceName,
                qrcode: true,
                integration: 'WHATSAPP-BAILEYS',
                webhookUrl: options.webhookUrl || process.env.WEBHOOK_BASE_URL + '/api/webhooks/evolution',
                webhookByEvents: true,
                webhookBase64: false,
                events: [
                    'APPLICATION_STARTUP',
                    'QRCODE_UPDATED',
                    'CONNECTION_UPDATE',
                    'MESSAGES_UPSERT',
                    'MESSAGES_UPDATE',
                    'SEND_MESSAGE',
                    'CALL_RECEIVED'
                ],
                rejectCall: options.rejectCall || true,
                msgCall: options.msgCall || 'I cannot answer calls at the moment.',
                groupsIgnore: options.groupsIgnore || false,
                alwaysOnline: options.alwaysOnline || true,
                readMessages: options.readMessages || false,
                readStatus: options.readStatus || false,
                ...options.settings
            };

            const response = await this._makeRequest('POST', '/instance/create', instanceConfig);
            
            console.log(`[EvolutionAPI] Instance '${instanceName}' created successfully`);
            return {
                success: true,
                instanceName,
                hash: response.data.hash,
                apikey: response.data.apikey,
                qrcode: response.data.qrcode,
                settings: instanceConfig
            };
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to create instance '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.INSTANCE_CREATION_FAILED, error.message, error);
        }
    }

    /**
     * Connect instance using Baileys
     * @param {string} instanceName - Instance name to connect
     * @returns {Promise<Object>} Connection response
     */
    async connectBaileys(instanceName) {
        try {
            const response = await this._makeRequest('GET', `/instance/connect/${instanceName}`);
            
            console.log(`[EvolutionAPI] Instance '${instanceName}' connection initiated`);
            return {
                success: true,
                instanceName,
                state: response.data.instance?.state || CONNECTION_STATES.CONNECTING,
                qrcode: response.data.qrcode
            };
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to connect instance '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.CONNECTION_FAILED, error.message, error);
        }
    }

    /**
     * Get QR code for instance connection
     * @param {string} instanceName - Instance name
     * @returns {Promise<QRCodeResponse>} QR code data
     */
    async getQRCode(instanceName) {
        try {
            const response = await this._makeRequest('GET', `/instance/connectionState/${instanceName}`);
            
            const qrCode = response.data.instance?.qrcode;
            if (!qrCode) {
                throw this._createError(ERROR_CODES.QR_CODE_NOT_AVAILABLE, 'QR code not available for this instance');
            }

            return {
                code: qrCode.code,
                base64: qrCode.base64,
                count: qrCode.count || 0,
                instanceName,
                timestamp: Date.now()
            };
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to get QR code for '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.QR_CODE_EXPIRED, error.message, error);
        }
    }

    /**
     * Send a message through WhatsApp instance
     * @param {string} instanceName - Instance name
     * @param {string} phone - Recipient phone number
     * @param {OutgoingMessage} messageData - Message data
     * @returns {Promise<SendMessageResponse>} Send response
     */
    async sendMessage(instanceName, phone, messageData) {
        try {
            // Validate phone number format
            const normalizedPhone = this._normalizePhoneNumber(phone);
            if (!normalizedPhone) {
                throw this._createError(ERROR_CODES.INVALID_PHONE_NUMBER, `Invalid phone number: ${phone}`);
            }

            // Prepare message payload based on type
            const payload = this._prepareMessagePayload(normalizedPhone, messageData);
            
            const response = await this._makeRequest('POST', `/message/sendText/${instanceName}`, payload);
            
            console.log(`[EvolutionAPI] Message sent to ${normalizedPhone} via '${instanceName}'`);
            return {
                success: true,
                messageId: response.data.key?.id,
                status: MESSAGE_STATUS.SENT,
                timestamp: Date.now(),
                phone: normalizedPhone,
                instanceName
            };
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to send message via '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.MESSAGE_SEND_FAILED, error.message, error);
        }
    }

    /**
     * Send media message
     * @param {string} instanceName - Instance name
     * @param {string} phone - Recipient phone number
     * @param {Object} mediaData - Media message data
     * @returns {Promise<SendMessageResponse>} Send response
     */
    async sendMediaMessage(instanceName, phone, mediaData) {
        try {
            const normalizedPhone = this._normalizePhoneNumber(phone);
            if (!normalizedPhone) {
                throw this._createError(ERROR_CODES.INVALID_PHONE_NUMBER, `Invalid phone number: ${phone}`);
            }

            const payload = {
                number: normalizedPhone,
                mediatype: mediaData.type,
                mimetype: mediaData.mimeType,
                caption: mediaData.caption || '',
                media: mediaData.media, // base64 or URL
                fileName: mediaData.fileName
            };

            const response = await this._makeRequest('POST', `/message/sendMedia/${instanceName}`, payload);
            
            console.log(`[EvolutionAPI] Media message sent to ${normalizedPhone} via '${instanceName}'`);
            return {
                success: true,
                messageId: response.data.key?.id,
                status: MESSAGE_STATUS.SENT,
                timestamp: Date.now(),
                phone: normalizedPhone,
                instanceName
            };
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to send media message via '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.MESSAGE_SEND_FAILED, error.message, error);
        }
    }

    /**
     * Get connection status for an instance
     * @param {string} instanceName - Instance name
     * @returns {Promise<InstanceStatus>} Instance status
     */
    async getConnectionStatus(instanceName) {
        try {
            const response = await this._makeRequest('GET', `/instance/connectionState/${instanceName}`);
            
            const instanceData = response.data.instance;
            return {
                instanceName,
                state: instanceData?.state || CONNECTION_STATES.CLOSE,
                online: instanceData?.state === CONNECTION_STATES.OPEN,
                qrCode: instanceData?.qrcode,
                timestamp: Date.now(),
                profile: instanceData?.profilePictureUrl ? {
                    name: instanceData.profileName,
                    number: instanceData.wuid,
                    pictureUrl: instanceData.profilePictureUrl
                } : null
            };
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to get status for '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.INSTANCE_NOT_FOUND, error.message, error);
        }
    }

    /**
     * Delete an instance
     * @param {string} instanceName - Instance name to delete
     * @returns {Promise<boolean>} Success status
     */
    async deleteInstance(instanceName) {
        try {
            await this._makeRequest('DELETE', `/instance/delete/${instanceName}`);
            console.log(`[EvolutionAPI] Instance '${instanceName}' deleted successfully`);
            return true;
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to delete instance '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.INSTANCE_DELETE_FAILED, error.message, error);
        }
    }

    /**
     * Restart an instance
     * @param {string} instanceName - Instance name to restart
     * @returns {Promise<boolean>} Success status
     */
    async restartInstance(instanceName) {
        try {
            await this._makeRequest('PUT', `/instance/restart/${instanceName}`);
            console.log(`[EvolutionAPI] Instance '${instanceName}' restarted successfully`);
            return true;
        } catch (error) {
            console.error(`[EvolutionAPI] Failed to restart instance '${instanceName}':`, error.message);
            throw this._createError(ERROR_CODES.INSTANCE_RESTART_FAILED, error.message, error);
        }
    }

    /**
     * Get list of all instances
     * @returns {Promise<Array>} List of instances
     */
    async listInstances() {
        try {
            const response = await this._makeRequest('GET', '/instance/fetchInstances');
            return response.data || [];
        } catch (error) {
            console.error('[EvolutionAPI] Failed to list instances:', error.message);
            throw this._createError(ERROR_CODES.API_ERROR, error.message, error);
        }
    }

    /**
     * Make HTTP request with retry logic
     * @private
     */
    async _makeRequest(method, url, data = null, retryCount = 0) {
        try {
            const config = {
                method,
                url,
                data
            };

            const response = await this.axiosInstance(config);
            return response;
        } catch (error) {
            if (retryCount < this.config.retryAttempts && this._shouldRetry(error)) {
                console.log(`[EvolutionAPI] Retrying request ${retryCount + 1}/${this.config.retryAttempts}`);
                await this._delay(this.config.retryDelay * (retryCount + 1));
                return this._makeRequest(method, url, data, retryCount + 1);
            }
            throw error;
        }
    }

    /**
     * Prepare message payload based on message type
     * @private
     */
    _prepareMessagePayload(phone, messageData) {
        const basePayload = {
            number: phone
        };

        switch (messageData.type) {
            case 'text':
                return {
                    ...basePayload,
                    textMessage: {
                        text: messageData.content || messageData.text
                    },
                    options: messageData.options || {}
                };

            case 'image':
            case 'video':
            case 'audio':
            case 'document':
                return {
                    ...basePayload,
                    mediaMessage: {
                        mediatype: messageData.type,
                        media: messageData.media,
                        caption: messageData.caption,
                        fileName: messageData.fileName
                    }
                };

            default:
                throw this._createError(ERROR_CODES.INVALID_MESSAGE_TYPE, `Unsupported message type: ${messageData.type}`);
        }
    }

    /**
     * Normalize phone number to international format
     * @private
     */
    _normalizePhoneNumber(phone) {
        if (!phone) return null;
        
        // Remove all non-digit characters except +
        let normalized = phone.replace(/[^\d+]/g, '');
        
        // Ensure it starts with +
        if (!normalized.startsWith('+')) {
            normalized = '+' + normalized;
        }
        
        // Validate E.164 format (1-15 digits after +)
        if (!/^\+\d{1,15}$/.test(normalized)) {
            return null;
        }
        
        return normalized;
    }

    /**
     * Handle API errors and create standardized error objects
     * @private
     */
    _handleApiError(error) {
        if (error.response) {
            const status = error.response.status;
            const data = error.response.data;
            
            switch (status) {
                case 401:
                    return this._createError(ERROR_CODES.UNAUTHORIZED, 'Invalid API key', error);
                case 404:
                    return this._createError(ERROR_CODES.INSTANCE_NOT_FOUND, 'Instance not found', error);
                case 429:
                    return this._createError(ERROR_CODES.API_RATE_LIMITED, 'API rate limit exceeded', error);
                default:
                    return this._createError(ERROR_CODES.API_ERROR, data?.message || error.message, error);
            }
        } else if (error.request) {
            return this._createError(ERROR_CODES.NETWORK_ERROR, 'Network error - no response received', error);
        } else {
            return this._createError(ERROR_CODES.NETWORK_ERROR, error.message, error);
        }
    }

    /**
     * Create standardized error object
     * @private
     */
    _createError(code, message, originalError = null) {
        const error = new Error(message);
        error.code = code;
        error.status = originalError?.response?.status || 500;
        error.details = originalError?.response?.data || null;
        error.originalError = originalError;
        return error;
    }

    /**
     * Check if request should be retried
     * @private
     */
    _shouldRetry(error) {
        if (!error.response) return true; // Network errors
        
        const status = error.response.status;
        return status >= 500 || status === 429; // Server errors or rate limiting
    }

    /**
     * Delay execution for specified milliseconds
     * @private
     */
    _delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = EvolutionAPIClient;