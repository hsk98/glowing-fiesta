/**
 * Evolution API Connection Manager
 * Manages WhatsApp instance lifecycle, status tracking, and reconnections
 */

const EventEmitter = require('events');
const EvolutionAPIClient = require('./client');
const { CONNECTION_STATES, ERROR_CODES } = require('./types');

class EvolutionConnectionManager extends EventEmitter {
    constructor(config = {}) {
        super();
        
        this.client = new EvolutionAPIClient(config);
        this.instances = new Map(); // instanceName -> InstanceState
        this.config = {
            statusCheckInterval: config.statusCheckInterval || 30000, // 30 seconds
            reconnectInterval: config.reconnectInterval || 60000, // 1 minute
            maxReconnectAttempts: config.maxReconnectAttempts || 5,
            qrCodeTimeout: config.qrCodeTimeout || 300000, // 5 minutes
            heartbeatInterval: config.heartbeatInterval || 120000, // 2 minutes
            ...config
        };
        
        this.statusCheckTimer = null;
        this.heartbeatTimer = null;
        this.logger = config.logger || console;
        
        this._initializeTimers();
    }

    /**
     * Create and connect a new WhatsApp instance
     * @param {string} instanceName - Unique instance name
     * @param {Object} options - Instance configuration options
     * @returns {Promise<Object>} Instance creation result
     */
    async createInstance(instanceName, options = {}) {
        try {
            this.logger.info(`[ConnectionManager] Creating instance: ${instanceName}`);
            
            // Check if instance already exists
            if (this.instances.has(instanceName)) {
                throw new Error(`Instance '${instanceName}' already exists`);
            }

            // Create instance state tracker
            const instanceState = {
                name: instanceName,
                state: CONNECTION_STATES.CONNECTING,
                online: false,
                qrCode: null,
                profile: null,
                reconnectAttempts: 0,
                lastSeen: null,
                created: Date.now(),
                lastStatusCheck: null,
                options: options
            };

            this.instances.set(instanceName, instanceState);

            // Create instance via Evolution API
            const createResult = await this.client.createInstance(instanceName, options);
            
            // Update instance state
            instanceState.apiKey = createResult.apikey;
            instanceState.hash = createResult.hash;
            instanceState.qrCode = createResult.qrcode;

            // Start connection process
            await this._initiateConnection(instanceName);

            this.emit('instanceCreated', {
                instanceName,
                state: instanceState.state,
                qrCode: instanceState.qrCode
            });

            this.logger.info(`[ConnectionManager] Instance '${instanceName}' created successfully`);
            return createResult;

        } catch (error) {
            this.logger.error(`[ConnectionManager] Failed to create instance '${instanceName}':`, error.message);
            this.instances.delete(instanceName);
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
            this.logger.info(`[ConnectionManager] Connecting instance: ${instanceName}`);
            
            const instanceState = this.instances.get(instanceName);
            if (!instanceState) {
                throw new Error(`Instance '${instanceName}' not found`);
            }

            // Reset reconnection attempts
            instanceState.reconnectAttempts = 0;
            instanceState.state = CONNECTION_STATES.CONNECTING;

            const result = await this._initiateConnection(instanceName);
            
            this.emit('instanceConnecting', {
                instanceName,
                state: instanceState.state
            });

            return result;

        } catch (error) {
            this.logger.error(`[ConnectionManager] Failed to connect instance '${instanceName}':`, error.message);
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
            this.logger.info(`[ConnectionManager] Disconnecting instance: ${instanceName}`);
            
            const instanceState = this.instances.get(instanceName);
            if (!instanceState) {
                throw new Error(`Instance '${instanceName}' not found`);
            }

            // Update state
            instanceState.state = CONNECTION_STATES.CLOSE;
            instanceState.online = false;
            instanceState.lastSeen = Date.now();

            this.emit('instanceDisconnected', {
                instanceName,
                state: instanceState.state
            });

            return true;

        } catch (error) {
            this.logger.error(`[ConnectionManager] Failed to disconnect instance '${instanceName}':`, error.message);
            throw error;
        }
    }

    /**
     * Delete an instance completely
     * @param {string} instanceName - Instance name
     * @returns {Promise<boolean>} Success status
     */
    async deleteInstance(instanceName) {
        try {
            this.logger.info(`[ConnectionManager] Deleting instance: ${instanceName}`);
            
            // Remove from Evolution API
            await this.client.deleteInstance(instanceName);
            
            // Remove from local tracking
            this.instances.delete(instanceName);

            this.emit('instanceDeleted', { instanceName });

            this.logger.info(`[ConnectionManager] Instance '${instanceName}' deleted successfully`);
            return true;

        } catch (error) {
            this.logger.error(`[ConnectionManager] Failed to delete instance '${instanceName}':`, error.message);
            throw error;
        }
    }

    /**
     * Get current status of an instance
     * @param {string} instanceName - Instance name
     * @returns {Object|null} Instance status
     */
    getInstanceStatus(instanceName) {
        const instanceState = this.instances.get(instanceName);
        if (!instanceState) {
            return null;
        }

        return {
            name: instanceState.name,
            state: instanceState.state,
            online: instanceState.online,
            qrCode: instanceState.qrCode,
            profile: instanceState.profile,
            reconnectAttempts: instanceState.reconnectAttempts,
            lastSeen: instanceState.lastSeen,
            created: instanceState.created,
            lastStatusCheck: instanceState.lastStatusCheck
        };
    }

    /**
     * Get status of all managed instances
     * @returns {Array} Array of instance statuses
     */
    getAllInstanceStatuses() {
        const statuses = [];
        for (const [instanceName, instanceState] of this.instances) {
            statuses.push(this.getInstanceStatus(instanceName));
        }
        return statuses;
    }

    /**
     * Get QR code for an instance
     * @param {string} instanceName - Instance name
     * @returns {Promise<Object>} QR code data
     */
    async getQRCode(instanceName) {
        try {
            const instanceState = this.instances.get(instanceName);
            if (!instanceState) {
                throw new Error(`Instance '${instanceName}' not found`);
            }

            const qrData = await this.client.getQRCode(instanceName);
            
            // Update instance state
            instanceState.qrCode = qrData;
            instanceState.lastStatusCheck = Date.now();

            this.emit('qrCodeUpdated', {
                instanceName,
                qrCode: qrData
            });

            return qrData;

        } catch (error) {
            this.logger.error(`[ConnectionManager] Failed to get QR code for '${instanceName}':`, error.message);
            throw error;
        }
    }

    /**
     * Handle webhook events from Evolution API
     * @param {Object} webhookData - Processed webhook data
     */
    handleWebhookEvent(webhookData) {
        const instanceName = webhookData.instance;
        const instanceState = this.instances.get(instanceName);
        
        if (!instanceState) {
            this.logger.warn(`[ConnectionManager] Received webhook for unknown instance: ${instanceName}`);
            return;
        }

        switch (webhookData.event) {
            case 'CONNECTION_UPDATE':
                this._handleConnectionUpdate(instanceName, webhookData);
                break;
                
            case 'QR_CODE_UPDATED':
                this._handleQRCodeUpdate(instanceName, webhookData);
                break;
                
            case 'MESSAGE_RECEIVED':
                this._handleMessageReceived(instanceName, webhookData);
                break;
                
            case 'APPLICATION_STARTUP':
                this._handleApplicationStartup(instanceName, webhookData);
                break;
                
            default:
                this.logger.debug(`[ConnectionManager] Unhandled webhook event: ${webhookData.event}`);
        }
    }

    /**
     * Start monitoring services
     */
    start() {
        this.logger.info('[ConnectionManager] Starting connection manager');
        this._initializeTimers();
        this.emit('started');
    }

    /**
     * Stop monitoring services
     */
    stop() {
        this.logger.info('[ConnectionManager] Stopping connection manager');
        
        if (this.statusCheckTimer) {
            clearInterval(this.statusCheckTimer);
            this.statusCheckTimer = null;
        }
        
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
        
        this.emit('stopped');
    }

    /**
     * Initialize monitoring timers
     * @private
     */
    _initializeTimers() {
        // Status check timer
        if (this.statusCheckTimer) {
            clearInterval(this.statusCheckTimer);
        }
        
        this.statusCheckTimer = setInterval(() => {
            this._performStatusCheck();
        }, this.config.statusCheckInterval);

        // Heartbeat timer
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
        }
        
        this.heartbeatTimer = setInterval(() => {
            this._performHeartbeat();
        }, this.config.heartbeatInterval);
    }

    /**
     * Initiate connection for an instance
     * @private
     */
    async _initiateConnection(instanceName) {
        try {
            const result = await this.client.connectBaileys(instanceName);
            
            const instanceState = this.instances.get(instanceName);
            if (instanceState) {
                instanceState.state = result.state;
                instanceState.qrCode = result.qrcode;
                instanceState.lastStatusCheck = Date.now();
            }

            return result;

        } catch (error) {
            const instanceState = this.instances.get(instanceName);
            if (instanceState) {
                instanceState.state = CONNECTION_STATES.CLOSE;
                instanceState.online = false;
            }
            throw error;
        }
    }

    /**
     * Handle connection status updates from webhooks
     * @private
     */
    _handleConnectionUpdate(instanceName, webhookData) {
        const instanceState = this.instances.get(instanceName);
        if (!instanceState) return;

        const oldState = instanceState.state;
        instanceState.state = webhookData.state;
        instanceState.online = webhookData.online;
        instanceState.lastStatusCheck = Date.now();

        if (webhookData.state === CONNECTION_STATES.OPEN) {
            instanceState.reconnectAttempts = 0;
            instanceState.lastSeen = Date.now();
            this.logger.info(`[ConnectionManager] Instance '${instanceName}' connected successfully`);
        } else if (webhookData.state === CONNECTION_STATES.CLOSE) {
            this.logger.warn(`[ConnectionManager] Instance '${instanceName}' disconnected`);
            this._scheduleReconnection(instanceName);
        }

        // Emit state change event
        if (oldState !== instanceState.state) {
            this.emit('stateChanged', {
                instanceName,
                oldState,
                newState: instanceState.state,
                online: instanceState.online
            });
        }
    }

    /**
     * Handle QR code updates from webhooks
     * @private
     */
    _handleQRCodeUpdate(instanceName, webhookData) {
        const instanceState = this.instances.get(instanceName);
        if (!instanceState) return;

        instanceState.qrCode = webhookData.qrCode;
        instanceState.lastStatusCheck = Date.now();

        this.emit('qrCodeUpdated', {
            instanceName,
            qrCode: webhookData.qrCode
        });

        this.logger.info(`[ConnectionManager] QR code updated for instance '${instanceName}'`);
    }

    /**
     * Handle message received from webhooks
     * @private
     */
    _handleMessageReceived(instanceName, webhookData) {
        const instanceState = this.instances.get(instanceName);
        if (!instanceState) return;

        instanceState.lastSeen = Date.now();
        
        // Emit message received event
        this.emit('messageReceived', {
            instanceName,
            messages: webhookData.messages
        });
    }

    /**
     * Handle application startup from webhooks
     * @private
     */
    _handleApplicationStartup(instanceName, webhookData) {
        this.logger.info(`[ConnectionManager] Application startup detected for instance '${instanceName}'`);
        
        // Trigger status check for this instance
        this._checkInstanceStatus(instanceName);
    }

    /**
     * Perform periodic status checks
     * @private
     */
    async _performStatusCheck() {
        try {
            for (const instanceName of this.instances.keys()) {
                await this._checkInstanceStatus(instanceName);
            }
        } catch (error) {
            this.logger.error('[ConnectionManager] Status check error:', error.message);
        }
    }

    /**
     * Check status of a specific instance
     * @private
     */
    async _checkInstanceStatus(instanceName) {
        try {
            const instanceState = this.instances.get(instanceName);
            if (!instanceState) return;

            const status = await this.client.getConnectionStatus(instanceName);
            
            // Update instance state
            const oldState = instanceState.state;
            instanceState.state = status.state;
            instanceState.online = status.online;
            instanceState.profile = status.profile;
            instanceState.lastStatusCheck = Date.now();

            // Handle state changes
            if (oldState !== status.state) {
                this.emit('stateChanged', {
                    instanceName,
                    oldState,
                    newState: status.state,
                    online: status.online
                });

                if (status.state === CONNECTION_STATES.CLOSE && oldState === CONNECTION_STATES.OPEN) {
                    this._scheduleReconnection(instanceName);
                }
            }

        } catch (error) {
            this.logger.error(`[ConnectionManager] Status check failed for '${instanceName}':`, error.message);
        }
    }

    /**
     * Schedule reconnection for a disconnected instance
     * @private
     */
    _scheduleReconnection(instanceName) {
        const instanceState = this.instances.get(instanceName);
        if (!instanceState) return;

        if (instanceState.reconnectAttempts >= this.config.maxReconnectAttempts) {
            this.logger.error(`[ConnectionManager] Max reconnection attempts reached for '${instanceName}'`);
            this.emit('reconnectionFailed', {
                instanceName,
                attempts: instanceState.reconnectAttempts
            });
            return;
        }

        instanceState.reconnectAttempts++;
        const delay = this.config.reconnectInterval * instanceState.reconnectAttempts;

        this.logger.info(`[ConnectionManager] Scheduling reconnection for '${instanceName}' in ${delay}ms (attempt ${instanceState.reconnectAttempts})`);

        setTimeout(async () => {
            try {
                await this.connectInstance(instanceName);
            } catch (error) {
                this.logger.error(`[ConnectionManager] Reconnection failed for '${instanceName}':`, error.message);
                this._scheduleReconnection(instanceName); // Try again
            }
        }, delay);
    }

    /**
     * Perform heartbeat checks
     * @private
     */
    async _performHeartbeat() {
        const now = Date.now();
        
        for (const [instanceName, instanceState] of this.instances) {
            // Check if instance hasn't been seen for too long
            if (instanceState.online && instanceState.lastSeen) {
                const timeSinceLastSeen = now - instanceState.lastSeen;
                if (timeSinceLastSeen > this.config.heartbeatInterval * 2) {
                    this.logger.warn(`[ConnectionManager] Instance '${instanceName}' appears inactive (last seen ${timeSinceLastSeen}ms ago)`);
                    this.emit('instanceInactive', {
                        instanceName,
                        lastSeen: instanceState.lastSeen,
                        timeSinceLastSeen
                    });
                }
            }
        }
    }
}

module.exports = EvolutionConnectionManager;