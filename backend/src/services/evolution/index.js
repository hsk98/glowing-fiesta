/**
 * Evolution API Integration Service
 * Main entry point for WhatsApp Evolution API integration
 */

const EvolutionAPIClient = require('./client');
const EvolutionWebhookHandler = require('./webhook');
const EvolutionConnectionManager = require('./manager');
const { EvolutionLogger, logger, createLogger } = require('./logger');
const { EvolutionConfig, config, createConfig } = require('./config');
const { ERROR_CODES, MESSAGE_STATUS, CONNECTION_STATES, WEBHOOK_EVENTS } = require('./types');

/**
 * Evolution API Service
 * High-level service for managing WhatsApp instances via Evolution API
 */
class EvolutionAPIService {
    constructor(options = {}) {
        // Initialize configuration
        this.config = options.config || config;
        
        // Initialize logger
        this.logger = options.logger || createLogger(this.config.getLoggingConfig());
        
        // Initialize client
        this.client = new EvolutionAPIClient({
            ...this.config.getEvolutionApiConfig(),
            logger: this.logger
        });

        // Initialize webhook handler
        this.webhookHandler = new EvolutionWebhookHandler({
            ...this.config.getWebhookConfig(),
            logger: this.logger
        });

        // Initialize connection manager
        this.connectionManager = new EvolutionConnectionManager({
            ...this.config.getInstanceConfig(),
            logger: this.logger
        });

        // Set up event listeners
        this._setupEventListeners();
        
        this.logger.info('Evolution API Service initialized');
    }

    /**
     * Initialize the service
     * @returns {Promise<void>}
     */
    async initialize() {
        try {
            this.logger.info('Starting Evolution API Service...');
            
            // Start connection manager
            this.connectionManager.start();
            
            // Test Evolution API connection
            await this._testConnection();
            
            this.logger.info('Evolution API Service started successfully');
        } catch (error) {
            this.logger.error('Failed to initialize Evolution API Service:', error);
            throw error;
        }
    }

    /**
     * Shutdown the service gracefully
     * @returns {Promise<void>}
     */
    async shutdown() {
        try {
            this.logger.info('Shutting down Evolution API Service...');
            
            // Stop connection manager
            this.connectionManager.stop();
            
            // Close logger
            this.logger.close();
            
            this.logger.info('Evolution API Service stopped');
        } catch (error) {
            this.logger.error('Error during shutdown:', error);
            throw error;
        }
    }

    /**
     * Create a new WhatsApp instance
     * @param {string} instanceName - Unique instance name
     * @param {Object} options - Instance configuration
     * @returns {Promise<Object>} Creation result
     */
    async createInstance(instanceName, options = {}) {
        try {
            this.logger.info(`Creating WhatsApp instance: ${instanceName}`);
            
            // Merge with default settings
            const instanceOptions = {
                ...this.config.getDefaultInstanceSettings(),
                webhookUrl: this.config.getWebhookConfig().fullUrl,
                ...options
            };

            const result = await this.connectionManager.createInstance(instanceName, instanceOptions);
            
            this.logger.info(`WhatsApp instance '${instanceName}' created successfully`);
            return result;
        } catch (error) {
            this.logger.error(`Failed to create instance '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Connect an existing instance
     * @param {string} instanceName - Instance name
     * @returns {Promise<Object>} Connection result
     */
    async connectInstance(instanceName) {
        try {
            this.logger.info(`Connecting WhatsApp instance: ${instanceName}`);
            const result = await this.connectionManager.connectInstance(instanceName);
            return result;
        } catch (error) {
            this.logger.error(`Failed to connect instance '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Disconnect an instance
     * @param {string} instanceName - Instance name
     * @returns {Promise<boolean>} Success status
     */
    async disconnectInstance(instanceName) {
        try {
            this.logger.info(`Disconnecting WhatsApp instance: ${instanceName}`);
            const result = await this.connectionManager.disconnectInstance(instanceName);
            return result;
        } catch (error) {
            this.logger.error(`Failed to disconnect instance '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Delete an instance
     * @param {string} instanceName - Instance name
     * @returns {Promise<boolean>} Success status
     */
    async deleteInstance(instanceName) {
        try {
            this.logger.info(`Deleting WhatsApp instance: ${instanceName}`);
            const result = await this.connectionManager.deleteInstance(instanceName);
            return result;
        } catch (error) {
            this.logger.error(`Failed to delete instance '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Get QR code for instance connection
     * @param {string} instanceName - Instance name
     * @returns {Promise<Object>} QR code data
     */
    async getQRCode(instanceName) {
        try {
            this.logger.debug(`Getting QR code for instance: ${instanceName}`);
            const result = await this.connectionManager.getQRCode(instanceName);
            return result;
        } catch (error) {
            this.logger.error(`Failed to get QR code for '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Send a text message
     * @param {string} instanceName - Instance name
     * @param {string} phone - Recipient phone number
     * @param {string} message - Message text
     * @param {Object} options - Additional options
     * @returns {Promise<Object>} Send result
     */
    async sendMessage(instanceName, phone, message, options = {}) {
        try {
            this.logger.debug(`Sending message via '${instanceName}' to ${phone}`);
            
            const messageData = {
                type: 'text',
                content: message,
                options
            };

            const result = await this.client.sendMessage(instanceName, phone, messageData);
            
            this.logger.logMessage(instanceName, result.messageId, 'sent', {
                to: phone,
                type: 'text'
            });

            return result;
        } catch (error) {
            this.logger.error(`Failed to send message via '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Send a media message
     * @param {string} instanceName - Instance name
     * @param {string} phone - Recipient phone number
     * @param {Object} mediaData - Media data
     * @returns {Promise<Object>} Send result
     */
    async sendMediaMessage(instanceName, phone, mediaData) {
        try {
            this.logger.debug(`Sending media message via '${instanceName}' to ${phone}`);
            
            // Validate media
            this._validateMedia(mediaData);

            const result = await this.client.sendMediaMessage(instanceName, phone, mediaData);
            
            this.logger.logMessage(instanceName, result.messageId, 'sent', {
                to: phone,
                type: mediaData.type,
                mediaSize: mediaData.media?.length || 0
            });

            return result;
        } catch (error) {
            this.logger.error(`Failed to send media message via '${instanceName}':`, error);
            throw error;
        }
    }

    /**
     * Get instance status
     * @param {string} instanceName - Instance name
     * @returns {Object|null} Instance status
     */
    getInstanceStatus(instanceName) {
        return this.connectionManager.getInstanceStatus(instanceName);
    }

    /**
     * Get all instance statuses
     * @returns {Array} Array of instance statuses
     */
    getAllInstanceStatuses() {
        return this.connectionManager.getAllInstanceStatuses();
    }

    /**
     * Process webhook request
     * @param {Object} req - Express request object
     * @param {Object} res - Express response object
     * @returns {Promise<Object>} Processed webhook data
     */
    async processWebhook(req, res) {
        try {
            const webhookData = await this.webhookHandler.processWebhook(req, res);
            
            // Forward to connection manager
            this.connectionManager.handleWebhookEvent(webhookData);
            
            return webhookData;
        } catch (error) {
            this.logger.error('Webhook processing error:', error);
            throw error;
        }
    }

    /**
     * Get service health status
     * @returns {Object} Health status
     */
    async getHealthStatus() {
        try {
            // Test Evolution API connection
            const apiStatus = await this._testConnection();
            
            // Get instance statuses
            const instances = this.getAllInstanceStatuses();
            const connectedInstances = instances.filter(i => i.online).length;
            
            return {
                status: 'healthy',
                evolutionApi: apiStatus,
                instances: {
                    total: instances.length,
                    connected: connectedInstances,
                    disconnected: instances.length - connectedInstances
                },
                uptime: process.uptime(),
                timestamp: Date.now()
            };
        } catch (error) {
            this.logger.error('Health check failed:', error);
            return {
                status: 'unhealthy',
                error: error.message,
                timestamp: Date.now()
            };
        }
    }

    /**
     * Get service metrics
     * @returns {Object} Service metrics
     */
    getMetrics() {
        const instances = this.getAllInstanceStatuses();
        
        return {
            instances: {
                total: instances.length,
                connected: instances.filter(i => i.online).length,
                connecting: instances.filter(i => i.state === CONNECTION_STATES.CONNECTING).length,
                disconnected: instances.filter(i => i.state === CONNECTION_STATES.CLOSE).length,
                qrRequired: instances.filter(i => i.state === CONNECTION_STATES.QR).length
            },
            memory: process.memoryUsage(),
            uptime: process.uptime(),
            timestamp: Date.now()
        };
    }

    /**
     * Register event listener
     * @param {string} event - Event name
     * @param {Function} listener - Event listener
     */
    on(event, listener) {
        this.connectionManager.on(event, listener);
    }

    /**
     * Remove event listener
     * @param {string} event - Event name
     * @param {Function} listener - Event listener
     */
    off(event, listener) {
        this.connectionManager.off(event, listener);
    }

    /**
     * Set up event listeners
     * @private
     */
    _setupEventListeners() {
        // Instance events
        this.connectionManager.on('instanceCreated', (data) => {
            this.logger.logStateChange(data.instanceName, null, 'created', data);
        });

        this.connectionManager.on('stateChanged', (data) => {
            this.logger.logStateChange(data.instanceName, data.oldState, data.newState, data);
        });

        this.connectionManager.on('messageReceived', (data) => {
            data.messages.forEach(message => {
                this.logger.logMessage(data.instanceName, message.messageId, 'received', {
                    from: message.from,
                    type: message.type
                });
            });
        });

        this.connectionManager.on('qrCodeUpdated', (data) => {
            this.logger.info(`QR code updated for instance '${data.instanceName}'`);
        });

        this.connectionManager.on('reconnectionFailed', (data) => {
            this.logger.error(`Reconnection failed for instance '${data.instanceName}' after ${data.attempts} attempts`);
        });
    }

    /**
     * Test Evolution API connection
     * @private
     */
    async _testConnection() {
        try {
            const instances = await this.client.listInstances();
            return {
                status: 'connected',
                instanceCount: instances.length,
                timestamp: Date.now()
            };
        } catch (error) {
            throw new Error(`Evolution API connection failed: ${error.message}`);
        }
    }

    /**
     * Validate media data
     * @private
     */
    _validateMedia(mediaData) {
        // Check media type
        if (mediaData.mimeType && !this.config.isMediaTypeAllowed(mediaData.mimeType)) {
            throw new Error(`Media type '${mediaData.mimeType}' is not allowed`);
        }

        // Check media size
        if (mediaData.media) {
            const size = Buffer.isBuffer(mediaData.media) 
                ? mediaData.media.length 
                : mediaData.media.length;
            
            if (!this.config.isMediaSizeAllowed(size)) {
                throw new Error(`Media size ${size} bytes exceeds maximum allowed size`);
            }
        }
    }
}

// Export everything
module.exports = {
    EvolutionAPIService,
    EvolutionAPIClient,
    EvolutionWebhookHandler,
    EvolutionConnectionManager,
    EvolutionLogger,
    EvolutionConfig,
    ERROR_CODES,
    MESSAGE_STATUS,
    CONNECTION_STATES,
    WEBHOOK_EVENTS,
    logger,
    config,
    createLogger,
    createConfig
};