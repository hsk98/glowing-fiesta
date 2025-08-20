/**
 * Bitrix24 API Client
 * Handles all interactions with Bitrix24 CRM API
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { ERROR_CODES, ENTITY_TYPES, PHONE_TYPES, SOURCE_TYPES } = require('./types');

class Bitrix24Client {
    /**
     * Initialize Bitrix24 API Client
     * @param {Bitrix24Config} config - Bitrix24 configuration
     */
    constructor(config) {
        this.config = {
            portalUrl: config.portalUrl,
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            accessToken: config.accessToken,
            refreshToken: config.refreshToken,
            timeout: config.timeout || 30000,
            retryAttempts: config.retryAttempts || 3,
            retryDelay: config.retryDelay || 1000,
            rateLimit: config.rateLimit || 2, // 2 requests per second (Bitrix24 limit)
            ...config
        };

        this.tokenExpiresAt = config.tokenExpiresAt || 0;
        this.baseUrl = this._normalizePortalUrl(this.config.portalUrl);
        
        // Request queue for rate limiting
        this.requestQueue = [];
        this.isProcessingQueue = false;
        this.lastRequestTime = 0;
        
        this.axiosInstance = axios.create({
            baseURL: this.baseUrl,
            timeout: this.config.timeout,
            headers: {
                'Content-Type': 'application/json'
            }
        });

        // Add request interceptor for authentication
        this.axiosInstance.interceptors.request.use(
            async (config) => {
                await this._ensureValidToken();
                config.params = config.params || {};
                config.params.auth = this.config.accessToken;
                
                console.log(`[Bitrix24] ${config.method?.toUpperCase()} ${config.url}`);
                return config;
            },
            (error) => {
                console.error('[Bitrix24] Request interceptor error:', error.message);
                return Promise.reject(error);
            }
        );

        // Add response interceptor for error handling
        this.axiosInstance.interceptors.response.use(
            (response) => {
                this._logApiCall(response.config.method, response.config.url, response.status, response.data);
                return response;
            },
            async (error) => {
                console.error('[Bitrix24] Response error:', error.response?.data || error.message);
                
                // Handle token expiration
                if (error.response?.status === 401 || 
                    error.response?.data?.error === 'expired_token') {
                    await this._handleTokenExpiration();
                    // Retry the original request
                    return this.axiosInstance.request(error.config);
                }
                
                return Promise.reject(this._handleApiError(error));
            }
        );
    }

    /**
     * Authenticate with Bitrix24 using OAuth
     * @param {string} portalUrl - Bitrix24 portal URL
     * @param {string} accessToken - Access token
     * @param {string} refreshToken - Refresh token (optional)
     * @returns {Promise<boolean>} Authentication success
     */
    async authenticate(portalUrl, accessToken, refreshToken = null) {
        try {
            this.config.portalUrl = portalUrl;
            this.config.accessToken = accessToken;
            this.config.refreshToken = refreshToken;
            this.baseUrl = this._normalizePortalUrl(portalUrl);
            this.axiosInstance.defaults.baseURL = this.baseUrl;

            // Test the authentication by making a simple API call
            const response = await this._makeRequest('GET', '/profile');
            
            if (response.result) {
                console.log(`[Bitrix24] Authenticated successfully for portal: ${portalUrl}`);
                return true;
            }
            
            throw new Error('Authentication test failed');
        } catch (error) {
            console.error('[Bitrix24] Authentication failed:', error.message);
            throw this._createError(ERROR_CODES.AUTHORIZATION_ERROR, error.message, error);
        }
    }

    /**
     * Refresh access token using refresh token
     * @param {string} refreshToken - Refresh token
     * @returns {Promise<AuthResponse>} New authentication data
     */
    async refreshToken(refreshToken = null) {
        try {
            const tokenToUse = refreshToken || this.config.refreshToken;
            
            if (!tokenToUse) {
                throw new Error('No refresh token available');
            }

            const params = {
                grant_type: 'refresh_token',
                client_id: this.config.clientId,
                client_secret: this.config.clientSecret,
                refresh_token: tokenToUse
            };

            // Make direct request without interceptors
            const response = await axios.post(`${this.baseUrl}/oauth/token/`, params, {
                timeout: this.config.timeout
            });

            const authData = response.data;
            
            // Update stored tokens
            this.config.accessToken = authData.access_token;
            this.config.refreshToken = authData.refresh_token;
            this.tokenExpiresAt = Date.now() + (authData.expires_in * 1000);

            console.log('[Bitrix24] Token refreshed successfully');
            return authData;
        } catch (error) {
            console.error('[Bitrix24] Token refresh failed:', error.message);
            throw this._createError(ERROR_CODES.INVALID_GRANT, 'Failed to refresh token', error);
        }
    }

    /**
     * Create a new lead in Bitrix24
     * @param {Object} contactData - Contact information
     * @param {string} source - Lead source
     * @param {Object} additionalFields - Additional lead fields
     * @returns {Promise<string>} Created lead ID
     */
    async createLead(contactData, source = SOURCE_TYPES.WHATSAPP, additionalFields = {}) {
        try {
            console.log(`[Bitrix24] Creating lead for contact: ${contactData.phone}`);

            const leadData = this._mapContactToLead(contactData, source, additionalFields);
            const response = await this._makeRequest('POST', '/crm.lead.add', {
                fields: leadData
            });

            if (!response.result) {
                throw new Error('Failed to create lead - no result in response');
            }

            const leadId = response.result.toString();
            console.log(`[Bitrix24] Lead created successfully: ${leadId}`);

            // Add timeline comment if first message is provided
            if (contactData.firstMessage) {
                try {
                    await this.addTimelineComment(ENTITY_TYPES.LEAD, leadId, 
                        `First WhatsApp message: ${contactData.firstMessage}`);
                } catch (commentError) {
                    console.warn('[Bitrix24] Failed to add timeline comment:', commentError.message);
                }
            }

            return leadId;
        } catch (error) {
            console.error('[Bitrix24] Create lead error:', error.message);
            throw this._createError(ERROR_CODES.ENTITY_NOT_FOUND, 'Failed to create lead', error);
        }
    }

    /**
     * Find contact by phone number with format handling
     * @param {string} phoneNumber - Phone number to search
     * @returns {Promise<Contact|null>} Found contact or null
     */
    async findContactByPhone(phoneNumber) {
        try {
            console.log(`[Bitrix24] Searching for contact by phone: ${phoneNumber}`);

            // Generate all possible phone number formats
            const phoneVariants = this._generatePhoneVariants(phoneNumber);
            
            // Search for contact using different phone formats
            for (const variant of phoneVariants) {
                const contacts = await this._searchContactsByPhone(variant);
                if (contacts && contacts.length > 0) {
                    console.log(`[Bitrix24] Contact found with phone variant: ${variant}`);
                    return contacts[0]; // Return first match
                }
            }

            console.log(`[Bitrix24] No contact found for phone: ${phoneNumber}`);
            return null;
        } catch (error) {
            console.error('[Bitrix24] Find contact error:', error.message);
            throw error;
        }
    }

    /**
     * Add timeline comment to CRM entity
     * @param {string} entityType - Entity type (LEAD, DEAL, CONTACT, COMPANY)
     * @param {string} entityId - Entity ID
     * @param {string} comment - Comment text
     * @param {Array<File>} files - Optional file attachments
     * @returns {Promise<string>} Created comment ID
     */
    async addTimelineComment(entityType, entityId, comment, files = []) {
        try {
            console.log(`[Bitrix24] Adding timeline comment to ${entityType} ${entityId}`);

            const commentData = {
                ENTITY_ID: entityId,
                ENTITY_TYPE: entityType,
                COMMENT: comment
            };

            // Add files if provided
            if (files && files.length > 0) {
                commentData.FILES = files;
            }

            const response = await this._makeRequest('POST', '/crm.timeline.comment.add', {
                fields: commentData
            });

            if (!response.result) {
                throw new Error('Failed to add timeline comment - no result in response');
            }

            const commentId = response.result.toString();
            console.log(`[Bitrix24] Timeline comment added: ${commentId}`);
            return commentId;
        } catch (error) {
            console.error('[Bitrix24] Add timeline comment error:', error.message);
            throw this._createError(ERROR_CODES.ENTITY_NOT_FOUND, 'Failed to add timeline comment', error);
        }
    }

    /**
     * Upload file to Bitrix24
     * @param {string} filePath - Path to file
     * @param {string} fileName - File name
     * @returns {Promise<File>} Uploaded file information
     */
    async uploadFile(filePath, fileName) {
        try {
            console.log(`[Bitrix24] Uploading file: ${fileName}`);

            if (!fs.existsSync(filePath)) {
                throw new Error(`File not found: ${filePath}`);
            }

            const fileContent = fs.readFileSync(filePath);
            const base64Content = fileContent.toString('base64');

            const response = await this._makeRequest('POST', '/disk.folder.uploadfile', {
                id: 'shared_files_s1', // Default shared folder
                data: {
                    NAME: fileName
                },
                fileContent: {
                    [fileName]: base64Content
                }
            });

            if (!response.result) {
                throw new Error('Failed to upload file - no result in response');
            }

            const fileInfo = {
                ID: response.result.ID,
                NAME: response.result.NAME,
                SIZE: response.result.SIZE,
                TYPE: response.result.TYPE || this._getMimeType(fileName),
                URL: response.result.DOWNLOAD_URL
            };

            console.log(`[Bitrix24] File uploaded successfully: ${fileInfo.ID}`);
            return fileInfo;
        } catch (error) {
            console.error('[Bitrix24] Upload file error:', error.message);
            throw this._createError(ERROR_CODES.INVALID_REQUEST, 'Failed to upload file', error);
        }
    }

    /**
     * Get lead by ID
     * @param {string} leadId - Lead ID
     * @returns {Promise<Lead>} Lead data
     */
    async getLead(leadId) {
        try {
            const response = await this._makeRequest('GET', '/crm.lead.get', {
                id: leadId
            });

            if (!response.result) {
                throw new Error(`Lead not found: ${leadId}`);
            }

            return response.result;
        } catch (error) {
            console.error('[Bitrix24] Get lead error:', error.message);
            throw this._createError(ERROR_CODES.ENTITY_NOT_FOUND, 'Failed to get lead', error);
        }
    }

    /**
     * Update lead
     * @param {string} leadId - Lead ID
     * @param {Object} fields - Fields to update
     * @returns {Promise<boolean>} Update success
     */
    async updateLead(leadId, fields) {
        try {
            const response = await this._makeRequest('POST', '/crm.lead.update', {
                id: leadId,
                fields: fields
            });

            return !!response.result;
        } catch (error) {
            console.error('[Bitrix24] Update lead error:', error.message);
            throw this._createError(ERROR_CODES.ENTITY_NOT_FOUND, 'Failed to update lead', error);
        }
    }

    /**
     * Get contact by ID
     * @param {string} contactId - Contact ID
     * @returns {Promise<Contact>} Contact data
     */
    async getContact(contactId) {
        try {
            const response = await this._makeRequest('GET', '/crm.contact.get', {
                id: contactId
            });

            if (!response.result) {
                throw new Error(`Contact not found: ${contactId}`);
            }

            return response.result;
        } catch (error) {
            console.error('[Bitrix24] Get contact error:', error.message);
            throw this._createError(ERROR_CODES.ENTITY_NOT_FOUND, 'Failed to get contact', error);
        }
    }

    /**
     * Create contact
     * @param {Object} contactData - Contact data
     * @returns {Promise<string>} Created contact ID
     */
    async createContact(contactData) {
        try {
            const response = await this._makeRequest('POST', '/crm.contact.add', {
                fields: contactData
            });

            if (!response.result) {
                throw new Error('Failed to create contact - no result in response');
            }

            return response.result.toString();
        } catch (error) {
            console.error('[Bitrix24] Create contact error:', error.message);
            throw this._createError(ERROR_CODES.ENTITY_NOT_FOUND, 'Failed to create contact', error);
        }
    }

    /**
     * Get CRM sources
     * @returns {Promise<Array>} Available sources
     */
    async getSources() {
        try {
            const response = await this._makeRequest('GET', '/crm.status.list', {
                filter: {
                    ENTITY_ID: 'SOURCE'
                }
            });

            return response.result || [];
        } catch (error) {
            console.error('[Bitrix24] Get sources error:', error.message);
            return [];
        }
    }

    /**
     * Search contacts by phone number
     * @private
     */
    async _searchContactsByPhone(phoneNumber) {
        try {
            const response = await this._makeRequest('GET', '/crm.contact.list', {
                filter: {
                    PHONE: phoneNumber
                },
                select: ['ID', 'NAME', 'LAST_NAME', 'PHONE', 'EMAIL', 'COMPANY_TITLE']
            });

            return response.result || [];
        } catch (error) {
            console.warn(`[Bitrix24] Search contacts failed for phone ${phoneNumber}:`, error.message);
            return [];
        }
    }

    /**
     * Generate phone number variants for searching
     * @private
     */
    _generatePhoneVariants(phoneNumber) {
        if (!phoneNumber) return [];

        // Remove all non-digit characters except +
        const cleaned = phoneNumber.replace(/[^\d+]/g, '');
        const variants = new Set();

        // Original number
        variants.add(phoneNumber);
        variants.add(cleaned);

        // If starts with +, also try without +
        if (cleaned.startsWith('+')) {
            const withoutPlus = cleaned.substring(1);
            variants.add(withoutPlus);

            // Handle UAE numbers specifically (+971, 971, 0971)
            if (withoutPlus.startsWith('971')) {
                variants.add('0' + withoutPlus); // Add 0971 format
                variants.add(withoutPlus.substring(3)); // Remove country code
            }
        } else {
            // Try adding + prefix
            variants.add('+' + cleaned);

            // If starts with 0, try removing it and adding country codes
            if (cleaned.startsWith('0')) {
                const withoutZero = cleaned.substring(1);
                variants.add(withoutZero);
                variants.add('+971' + withoutZero); // UAE country code
            }

            // If doesn't start with country code, try adding common ones
            if (!cleaned.startsWith('971') && !cleaned.startsWith('0')) {
                variants.add('+971' + cleaned);
                variants.add('971' + cleaned);
                variants.add('0971' + cleaned);
            }
        }

        return Array.from(variants);
    }

    /**
     * Map contact data to Bitrix24 lead format
     * @private
     */
    _mapContactToLead(contactData, source, additionalFields) {
        const leadData = {
            TITLE: contactData.title || `WhatsApp Lead - ${contactData.name || contactData.phone}`,
            SOURCE_ID: source,
            SOURCE_DESCRIPTION: 'WhatsApp Integration',
            OPENED: 'Y',
            ...additionalFields
        };

        // Map basic contact info
        if (contactData.name) {
            const nameParts = contactData.name.split(' ');
            leadData.NAME = nameParts[0];
            if (nameParts.length > 1) {
                leadData.LAST_NAME = nameParts.slice(1).join(' ');
            }
        }

        if (contactData.company) {
            leadData.COMPANY_TITLE = contactData.company;
        }

        // Map phone number
        if (contactData.phone) {
            leadData.PHONE = [{
                VALUE: contactData.phone,
                VALUE_TYPE: PHONE_TYPES.MOBILE
            }];
        }

        // Map email
        if (contactData.email) {
            leadData.EMAIL = [{
                VALUE: contactData.email,
                VALUE_TYPE: 'WORK'
            }];
        }

        // Add comments
        const comments = [];
        if (contactData.firstMessage) {
            comments.push(`First message: ${contactData.firstMessage}`);
        }
        if (contactData.notes) {
            comments.push(contactData.notes);
        }
        if (comments.length > 0) {
            leadData.COMMENTS = comments.join('\n\n');
        }

        return leadData;
    }

    /**
     * Make rate-limited API request
     * @private
     */
    async _makeRequest(method, endpoint, data = null, retryCount = 0) {
        return new Promise((resolve, reject) => {
            this.requestQueue.push({
                method,
                endpoint,
                data,
                retryCount,
                resolve,
                reject
            });

            if (!this.isProcessingQueue) {
                this._processRequestQueue();
            }
        });
    }

    /**
     * Process request queue with rate limiting
     * @private
     */
    async _processRequestQueue() {
        if (this.isProcessingQueue || this.requestQueue.length === 0) {
            return;
        }

        this.isProcessingQueue = true;

        while (this.requestQueue.length > 0) {
            const request = this.requestQueue.shift();
            
            try {
                // Rate limiting: ensure minimum time between requests
                const timeSinceLastRequest = Date.now() - this.lastRequestTime;
                const minInterval = 1000 / this.config.rateLimit; // Convert to milliseconds
                
                if (timeSinceLastRequest < minInterval) {
                    await this._delay(minInterval - timeSinceLastRequest);
                }

                this.lastRequestTime = Date.now();

                // Make the actual HTTP request
                const response = await this._executeRequest(request.method, request.endpoint, request.data);
                request.resolve(response.data);

            } catch (error) {
                // Handle retry logic
                if (request.retryCount < this.config.retryAttempts && this._shouldRetry(error)) {
                    console.log(`[Bitrix24] Retrying request ${request.retryCount + 1}/${this.config.retryAttempts}`);
                    
                    // Add back to queue with incremented retry count
                    this.requestQueue.unshift({
                        ...request,
                        retryCount: request.retryCount + 1
                    });
                    
                    // Wait before retry with exponential backoff
                    await this._delay(this.config.retryDelay * Math.pow(2, request.retryCount));
                } else {
                    request.reject(error);
                }
            }
        }

        this.isProcessingQueue = false;
    }

    /**
     * Execute HTTP request
     * @private
     */
    async _executeRequest(method, endpoint, data) {
        const config = {
            method: method.toLowerCase(),
            url: endpoint
        };

        if (method.toUpperCase() === 'GET' && data) {
            config.params = { ...config.params, ...data };
        } else if (data) {
            config.data = data;
        }

        return this.axiosInstance(config);
    }

    /**
     * Ensure valid access token
     * @private
     */
    async _ensureValidToken() {
        if (!this.config.accessToken) {
            throw this._createError(ERROR_CODES.INVALID_TOKEN, 'No access token available');
        }

        // Check if token is expired (with 5 minute buffer)
        if (this.tokenExpiresAt && (Date.now() + 300000) >= this.tokenExpiresAt) {
            if (this.config.refreshToken) {
                await this.refreshToken();
            } else {
                throw this._createError(ERROR_CODES.EXPIRED_TOKEN, 'Access token expired and no refresh token available');
            }
        }
    }

    /**
     * Handle token expiration
     * @private
     */
    async _handleTokenExpiration() {
        if (this.config.refreshToken) {
            try {
                await this.refreshToken();
            } catch (error) {
                throw this._createError(ERROR_CODES.AUTHORIZATION_ERROR, 'Failed to refresh expired token', error);
            }
        } else {
            throw this._createError(ERROR_CODES.EXPIRED_TOKEN, 'Token expired and no refresh token available');
        }
    }

    /**
     * Normalize portal URL
     * @private
     */
    _normalizePortalUrl(portalUrl) {
        if (!portalUrl) {
            throw new Error('Portal URL is required');
        }

        let normalized = portalUrl.trim();
        
        // Add https if no protocol specified
        if (!normalized.match(/^https?:\/\//)) {
            normalized = 'https://' + normalized;
        }

        // Remove trailing slash
        normalized = normalized.replace(/\/$/, '');

        // Add /rest if not present
        if (!normalized.endsWith('/rest')) {
            normalized += '/rest';
        }

        return normalized;
    }

    /**
     * Get MIME type from file extension
     * @private
     */
    _getMimeType(fileName) {
        const ext = path.extname(fileName).toLowerCase();
        const mimeTypes = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.gif': 'image/gif',
            '.pdf': 'application/pdf',
            '.doc': 'application/msword',
            '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            '.txt': 'text/plain',
            '.mp3': 'audio/mpeg',
            '.wav': 'audio/wav',
            '.mp4': 'video/mp4'
        };
        
        return mimeTypes[ext] || 'application/octet-stream';
    }

    /**
     * Log API call for debugging
     * @private
     */
    _logApiCall(method, url, status, data) {
        console.log(`[Bitrix24] ${method?.toUpperCase()} ${url} - ${status}`);
        
        if (data?.error) {
            console.error('[Bitrix24] API Error:', data.error);
        } else if (data?.result !== undefined) {
            console.log('[Bitrix24] API Success:', typeof data.result === 'object' ? 'object' : data.result);
        }
    }

    /**
     * Handle API errors
     * @private
     */
    _handleApiError(error) {
        if (error.response) {
            const status = error.response.status;
            const data = error.response.data;
            
            // Map HTTP status to error codes
            switch (status) {
                case 401:
                    return this._createError(ERROR_CODES.INVALID_TOKEN, 'Authentication failed', error);
                case 403:
                    return this._createError(ERROR_CODES.ACCESS_DENIED, 'Access denied', error);
                case 404:
                    return this._createError(ERROR_CODES.METHOD_NOT_FOUND, 'API method not found', error);
                case 429:
                    return this._createError(ERROR_CODES.RATE_LIMITED, 'Rate limit exceeded', error);
                default:
                    return this._createError(ERROR_CODES.SERVER_ERROR, data?.error_description || error.message, error);
            }
        } else if (error.request) {
            return this._createError(ERROR_CODES.NETWORK_ERROR, 'Network error - no response received', error);
        } else {
            return this._createError(ERROR_CODES.UNKNOWN_ERROR, error.message, error);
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
     * Delay execution
     * @private
     */
    _delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = Bitrix24Client;