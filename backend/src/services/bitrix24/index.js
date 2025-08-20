/**
 * Bitrix24 Integration Service
 * Main entry point for Bitrix24 CRM integration
 */

const Bitrix24Client = require('./client');
const ContactMatcher = require('./contact-matcher');
const LeadCreator = require('./lead-creator');
const RateLimiter = require('./rate-limiter');
const { ConfigManager, LoggerFactory } = require('./config');
const { ErrorHandler, Bitrix24Error } = require('./errors');
const { ERROR_CODES, ENTITY_TYPES, SOURCE_TYPES, LEAD_STATUSES } = require('./types');

/**
 * Bitrix24 Integration Service
 * High-level service for managing Bitrix24 CRM integration
 */
class Bitrix24Service {
    constructor(userConfig = {}) {
        try {
            // Load and validate configuration
            this.config = ConfigManager.load(userConfig);
            
            // Create logger
            this.logger = userConfig.logger || LoggerFactory.create({
                logLevel: this.config.service?.logLevel || 'info',
                prefix: '[Bitrix24Service]'
            });
            
            this.logger.info('Initializing Bitrix24 service with configuration');
        } catch (error) {
            const fallbackLogger = console;
            fallbackLogger.error('[Bitrix24Service] Configuration error:', error.message);
            throw new Bitrix24Error(`Configuration validation failed: ${error.message}`, ERROR_CODES.INVALID_REQUEST, error);
        }

        // Initialize rate limiter
        this.rateLimiter = new RateLimiter({
            ...this.config.rateLimiter,
            logger: this.logger
        });

        // Initialize Bitrix24 client
        this.client = new Bitrix24Client({
            portalUrl: this.config.portalUrl,
            clientId: this.config.clientId,
            clientSecret: this.config.clientSecret,
            accessToken: this.config.accessToken,
            refreshToken: this.config.refreshToken,
            timeout: this.config.timeout,
            retryAttempts: this.config.retryAttempts,
            retryDelay: this.config.retryDelay,
            rateLimit: this.config.rateLimit,
            rateLimiter: this.rateLimiter,
            logger: this.logger
        });

        // Initialize contact matcher
        this.contactMatcher = new ContactMatcher(this.client, {
            ...this.config.contactMatcher,
            logger: this.logger
        });

        // Initialize lead creator
        this.leadCreator = new LeadCreator(this.client, this.contactMatcher, {
            ...this.config.leadCreator,
            logger: this.logger
        });

        this._setupEventListeners();
        this.logger.info('[Bitrix24Service] Service initialized');
    }

    /**
     * Initialize the service
     * @returns {Promise<void>}
     */
    async initialize() {
        try {
            this.logger.info('[Bitrix24Service] Initializing service...');
            
            // Test authentication
            if (this.config.accessToken) {
                await this.client.authenticate(
                    this.config.portalUrl,
                    this.config.accessToken,
                    this.config.refreshToken
                );
            }
            
            this.logger.info('[Bitrix24Service] Service initialized successfully');
        } catch (error) {
            this.logger.error('[Bitrix24Service] Initialization failed:', error.message);
            throw error;
        }
    }

    /**
     * Authenticate with Bitrix24
     * @param {string} portalUrl - Bitrix24 portal URL
     * @param {string} accessToken - Access token
     * @param {string} refreshToken - Refresh token (optional)
     * @returns {Promise<boolean>} Authentication success
     */
    async authenticate(portalUrl, accessToken, refreshToken = null) {
        try {
            const result = await this.client.authenticate(portalUrl, accessToken, refreshToken);
            this.config.portalUrl = portalUrl;
            this.config.accessToken = accessToken;
            this.config.refreshToken = refreshToken;
            return result;
        } catch (error) {
            this.logger.error('[Bitrix24Service] Authentication failed:', error.message);
            throw error;
        }
    }

    /**
     * Refresh access token
     * @param {string} refreshToken - Refresh token (optional)
     * @returns {Promise<Object>} New authentication data
     */
    async refreshToken(refreshToken = null) {
        try {
            const authData = await this.client.refreshToken(refreshToken);
            this.config.accessToken = authData.access_token;
            this.config.refreshToken = authData.refresh_token;
            return authData;
        } catch (error) {
            this.logger.error('[Bitrix24Service] Token refresh failed:', error.message);
            throw error;
        }
    }

    /**
     * Process WhatsApp message and create lead if needed
     * @param {Object} whatsappMessage - WhatsApp message data
     * @returns {Promise<Object>} Processing result
     */
    async processWhatsAppMessage(whatsappMessage) {
        try {
            this.logger.info(`[Bitrix24Service] Processing WhatsApp message from ${whatsappMessage.from}`);

            const result = {
                messageId: whatsappMessage.messageId,
                from: whatsappMessage.from,
                processed: true,
                actions: []
            };

            // Find existing contact
            const existingContact = await this.findContactByPhone(whatsappMessage.from);
            
            if (existingContact) {
                result.existingContact = existingContact.contact;
                result.matchConfidence = existingContact.score;
                result.actions.push('contact_found');

                // Add timeline comment to existing contact
                await this.addTimelineComment(
                    ENTITY_TYPES.CONTACT,
                    existingContact.contact.ID,
                    `WhatsApp message: ${whatsappMessage.content}`
                );
                result.actions.push('timeline_comment_added');

            } else if (this.config.enableAutoLeadCreation) {
                // Create new lead from WhatsApp contact
                const contactData = this._mapWhatsAppMessageToContact(whatsappMessage);
                const leadResult = await this.createLeadFromWhatsApp(contactData);
                
                result.newLead = leadResult;
                result.actions.push('lead_created');
            }

            this.logger.info(`[Bitrix24Service] Message processed: ${result.actions.join(', ')}`);
            return result;

        } catch (error) {
            const handledError = ErrorHandler.handle(error, 'processWhatsAppMessage');
            ErrorHandler.log(handledError, this.logger, 'Bitrix24Service');
            throw handledError;
        }
    }

    /**
     * Find contact by phone number
     * @param {string} phoneNumber - Phone number to search
     * @returns {Promise<Object|null>} Found contact with match score
     */
    async findContactByPhone(phoneNumber) {
        try {
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.contactMatcher.findContactByPhone(phoneNumber),
                    { operation: 'find_contact', phone: phoneNumber }
                );
            } else {
                return await this.contactMatcher.findContactByPhone(phoneNumber);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] Contact search failed:', error.message);
            throw error;
        }
    }

    /**
     * Create lead from WhatsApp contact data
     * @param {Object} contactData - Contact information
     * @param {Object} options - Creation options
     * @returns {Promise<Object>} Created lead information
     */
    async createLeadFromWhatsApp(contactData, options = {}) {
        try {
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.leadCreator.createLeadFromWhatsApp(contactData, options),
                    { operation: 'create_lead', phone: contactData.phone }
                );
            } else {
                return await this.leadCreator.createLeadFromWhatsApp(contactData, options);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] Lead creation failed:', error.message);
            throw error;
        }
    }

    /**
     * Add timeline comment to CRM entity
     * @param {string} entityType - Entity type (LEAD, DEAL, CONTACT, COMPANY)
     * @param {string} entityId - Entity ID
     * @param {string} comment - Comment text
     * @param {Array} files - Optional file attachments
     * @returns {Promise<string>} Created comment ID
     */
    async addTimelineComment(entityType, entityId, comment, files = []) {
        try {
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.client.addTimelineComment(entityType, entityId, comment, files),
                    { operation: 'add_comment', entityType, entityId }
                );
            } else {
                return await this.client.addTimelineComment(entityType, entityId, comment, files);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] Timeline comment failed:', error.message);
            throw error;
        }
    }

    /**
     * Upload file to Bitrix24
     * @param {string} filePath - Path to file
     * @param {string} fileName - File name
     * @returns {Promise<Object>} Uploaded file information
     */
    async uploadFile(filePath, fileName) {
        try {
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.client.uploadFile(filePath, fileName),
                    { operation: 'upload_file', fileName }
                );
            } else {
                return await this.client.uploadFile(filePath, fileName);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] File upload failed:', error.message);
            throw error;
        }
    }

    /**
     * Get lead by ID
     * @param {string} leadId - Lead ID
     * @returns {Promise<Object>} Lead data
     */
    async getLead(leadId) {
        try {
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.client.getLead(leadId),
                    { operation: 'get_lead', leadId }
                );
            } else {
                return await this.client.getLead(leadId);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] Get lead failed:', error.message);
            throw error;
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
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.client.updateLead(leadId, fields),
                    { operation: 'update_lead', leadId }
                );
            } else {
                return await this.client.updateLead(leadId, fields);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] Update lead failed:', error.message);
            throw error;
        }
    }

    /**
     * Create contact
     * @param {Object} contactData - Contact data
     * @returns {Promise<string>} Created contact ID
     */
    async createContact(contactData) {
        try {
            if (this.config.enableRateLimiting) {
                return await this.rateLimiter.executeRequest(
                    () => this.client.createContact(contactData),
                    { operation: 'create_contact', phone: contactData.PHONE?.[0]?.VALUE }
                );
            } else {
                return await this.client.createContact(contactData);
            }
        } catch (error) {
            this.logger.error('[Bitrix24Service] Create contact failed:', error.message);
            throw error;
        }
    }

    /**
     * Batch process multiple WhatsApp messages
     * @param {Array} messages - Array of WhatsApp messages
     * @param {Object} options - Processing options
     * @returns {Promise<Object>} Batch processing results
     */
    async batchProcessMessages(messages, options = {}) {
        try {
            this.logger.info(`[Bitrix24Service] Batch processing ${messages.length} messages`);

            const results = {
                successful: [],
                failed: [],
                total: messages.length
            };

            const batchSize = options.batchSize || 5;
            const delay = options.delayBetweenBatches || 2000;

            // Process in batches to respect rate limits
            for (let i = 0; i < messages.length; i += batchSize) {
                const batch = messages.slice(i, i + batchSize);
                const batchPromises = batch.map(async (message, index) => {
                    try {
                        const result = await this.processWhatsAppMessage(message);
                        results.successful.push({
                            index: i + index,
                            message: message,
                            result: result
                        });
                    } catch (error) {
                        results.failed.push({
                            index: i + index,
                            message: message,
                            error: error.message
                        });
                    }
                });

                await Promise.all(batchPromises);

                // Delay between batches
                if (i + batchSize < messages.length && delay > 0) {
                    await this._delay(delay);
                }
            }

            this.logger.info(`[Bitrix24Service] Batch processing completed: ${results.successful.length} successful, ${results.failed.length} failed`);
            return results;

        } catch (error) {
            this.logger.error('[Bitrix24Service] Batch processing failed:', error.message);
            throw error;
        }
    }

    /**
     * Get service health status
     * @returns {Promise<Object>} Health status
     */
    async getHealthStatus() {
        try {
            const health = {
                status: 'healthy',
                timestamp: Date.now(),
                services: {}
            };

            // Test Bitrix24 API connection
            try {
                await this.client._makeRequest('GET', '/profile');
                health.services.bitrix24Api = 'healthy';
            } catch (error) {
                health.services.bitrix24Api = 'unhealthy';
                health.status = 'unhealthy';
                health.error = error.message;
            }

            // Rate limiter status
            health.services.rateLimiter = {
                status: 'healthy',
                stats: this.rateLimiter.getStats()
            };

            return health;

        } catch (error) {
            return {
                status: 'unhealthy',
                error: error.message,
                timestamp: Date.now()
            };
        }
    }

    /**
     * Get service statistics
     * @returns {Object} Service statistics
     */
    getStats() {
        return {
            rateLimiter: this.rateLimiter.getStats(),
            contactMatcher: this.contactMatcher.getCacheStats(),
            config: {
                portalUrl: this.config.portalUrl,
                enableRateLimiting: this.config.enableRateLimiting,
                enableContactMatching: this.config.enableContactMatching,
                enableAutoLeadCreation: this.config.enableAutoLeadCreation
            }
        };
    }

    /**
     * Clear all caches
     */
    clearCaches() {
        this.contactMatcher.clearCache();
        this.logger.info('[Bitrix24Service] All caches cleared');
    }

    /**
     * Shutdown service gracefully
     */
    async shutdown() {
        try {
            this.logger.info('[Bitrix24Service] Shutting down...');
            await this.rateLimiter.shutdown();
            this.logger.info('[Bitrix24Service] Service stopped');
        } catch (error) {
            this.logger.error('[Bitrix24Service] Shutdown error:', error.message);
            throw error;
        }
    }

    /**
     * Map WhatsApp message to contact data
     * @private
     */
    _mapWhatsAppMessageToContact(whatsappMessage) {
        return {
            phone: whatsappMessage.from,
            name: whatsappMessage.metadata?.pushName || null,
            firstMessage: whatsappMessage.content,
            conversationId: whatsappMessage.conversationId,
            messageId: whatsappMessage.messageId,
            timestamp: whatsappMessage.timestamp,
            source: 'WhatsApp'
        };
    }

    /**
     * Setup event listeners
     * @private
     */
    _setupEventListeners() {
        // Rate limiter events
        this.rateLimiter.on('circuitBreakerOpen', (data) => {
            this.logger.warn('[Bitrix24Service] Circuit breaker opened', data);
        });

        this.rateLimiter.on('circuitBreakerClosed', () => {
            this.logger.info('[Bitrix24Service] Circuit breaker closed');
        });

        this.rateLimiter.on('requestFailed', (data) => {
            this.logger.warn('[Bitrix24Service] Request failed', data);
        });
    }

    /**
     * Delay execution
     * @private
     */
    _delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// Export everything
module.exports = {
    // Main service
    Bitrix24Service,
    
    // Core components
    Bitrix24Client,
    ContactMatcher,
    LeadCreator,
    RateLimiter,
    
    // Configuration and utilities
    ConfigManager,
    LoggerFactory,
    ErrorHandler,
    Bitrix24Error,
    
    // Constants
    ERROR_CODES,
    ENTITY_TYPES,
    SOURCE_TYPES,
    LEAD_STATUSES
};