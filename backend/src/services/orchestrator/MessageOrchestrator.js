/**
 * Message Orchestrator
 * Main service that coordinates message processing, contact management, and queue operations
 */

const MessageProcessor = require('./MessageProcessor');
const ContactManager = require('./ContactManager');
const QueueManager = require('../queues/QueueManager');
const { testConnection, syncDatabase } = require('../../models');

class MessageOrchestrator {
  constructor(config = {}) {
    this.config = {
      // Database configuration
      database: {
        syncOnStart: config.database?.syncOnStart !== false,
        ...config.database
      },

      // Queue configuration
      queue: {
        redis: {
          host: config.queue?.redis?.host || process.env.REDIS_HOST || 'localhost',
          port: config.queue?.redis?.port || process.env.REDIS_PORT || 6379,
          password: config.queue?.redis?.password || process.env.REDIS_PASSWORD,
          db: config.queue?.redis?.db || process.env.REDIS_DB || 0
        },
        ...config.queue
      },

      // Message processor configuration
      messageProcessor: {
        enableDeduplication: config.messageProcessor?.enableDeduplication !== false,
        enableAutoContactCreation: config.messageProcessor?.enableAutoContactCreation !== false,
        enableBitrix24Sync: config.messageProcessor?.enableBitrix24Sync !== false,
        deduplicationWindow: config.messageProcessor?.deduplicationWindow || 60000,
        ...config.messageProcessor
      },

      // Contact manager configuration
      contactManager: {
        enableAutoMerging: config.contactManager?.enableAutoMerging !== false,
        enableAutoEnrichment: config.contactManager?.enableAutoEnrichment !== false,
        enablePhoneValidation: config.contactManager?.enablePhoneValidation !== false,
        enableDeduplication: config.contactManager?.enableDeduplication !== false,
        ...config.contactManager
      },

      // Bitrix24 configuration
      bitrix24: config.bitrix24 || {},

      // Health check configuration
      healthCheck: {
        enabled: config.healthCheck?.enabled !== false,
        interval: config.healthCheck?.interval || 60000, // 1 minute
        ...config.healthCheck
      },

      // Monitoring configuration
      monitoring: {
        enabled: config.monitoring?.enabled !== false,
        metricsInterval: config.monitoring?.metricsInterval || 300000, // 5 minutes
        ...config.monitoring
      },

      // Logging
      logger: config.logger || console,

      ...config
    };

    this.logger = this.config.logger;
    this.isInitialized = false;
    this.isShuttingDown = false;

    // Component instances
    this.queueManager = null;
    this.messageProcessor = null;
    this.contactManager = null;
    this.socketManager = null;

    // Health and monitoring
    this.healthStatus = 'unknown';
    this.lastHealthCheck = null;
    this.metrics = {
      messagesProcessed: 0,
      messagesQueued: 0,
      messagesFailed: 0,
      contactsCreated: 0,
      contactsUpdated: 0,
      bitrix24SyncsCompleted: 0,
      bitrix24SyncsFailed: 0,
      uptime: Date.now()
    };

    this.healthCheckInterval = null;
    this.metricsInterval = null;
  }

  /**
   * Initialize the message orchestrator
   */
  async initialize() {
    try {
      this.logger.info('[MessageOrchestrator] Starting initialization...');

      // Test database connection
      const dbConnected = await testConnection();
      if (!dbConnected) {
        throw new Error('Database connection failed');
      }

      // Sync database models if enabled
      if (this.config.database.syncOnStart) {
        await syncDatabase({ alter: true });
      }

      // Initialize queue manager
      this.queueManager = new QueueManager({
        ...this.config.queue,
        logger: this.logger
      });
      await this.queueManager.initialize();

      // Initialize contact manager
      this.contactManager = new ContactManager({
        ...this.config.contactManager,
        queueManager: this.queueManager,
        logger: this.logger
      });

      // Initialize message processor
      this.messageProcessor = new MessageProcessor({
        ...this.config.messageProcessor,
        queueConfig: this.config.queue,
        bitrix24Config: this.config.bitrix24,
        logger: this.logger
      });
      await this.messageProcessor.initialize();

      // Register additional queue processors for orchestrator-specific jobs
      await this._registerOrchestratorProcessors();

      // Start health checks and monitoring
      if (this.config.healthCheck.enabled) {
        this._startHealthChecks();
      }

      if (this.config.monitoring.enabled) {
        this._startMetricsCollection();
      }

      this.isInitialized = true;
      this.healthStatus = 'healthy';
      this.metrics.uptime = Date.now();

      this.logger.info('[MessageOrchestrator] Initialization completed successfully');

      return true;
    } catch (error) {
      this.logger.error('[MessageOrchestrator] Initialization failed:', error.message);
      this.healthStatus = 'unhealthy';
      throw error;
    }
  }

  /**
   * Set the Socket.io manager for real-time events
   * @param {SocketManager} socketManager - Socket.io manager instance
   */
  setSocketManager(socketManager) {
    this.socketManager = socketManager;
    
    // Pass socket manager to message processor for real-time events
    if (this.messageProcessor) {
      this.messageProcessor.setSocketManager(socketManager);
    }
    
    this.logger.info('[MessageOrchestrator] Socket.io manager connected');
  }

  /**
   * Process incoming WhatsApp webhook
   * @param {Object} webhookPayload - Raw webhook payload
   * @returns {Promise<Object>} Processing result
   */
  async processIncomingWebhook(webhookPayload) {
    try {
      if (!this.isInitialized) {
        throw new Error('MessageOrchestrator not initialized');
      }

      if (this.isShuttingDown) {
        throw new Error('MessageOrchestrator is shutting down');
      }

      this.logger.info(`[MessageOrchestrator] Processing incoming webhook: ${webhookPayload.messageId}`);

      // Validate webhook payload
      this._validateWebhookPayload(webhookPayload);

      // Process through message processor
      const result = await this.messageProcessor.processIncomingMessage(webhookPayload);

      // Update metrics
      if (result.success) {
        if (result.duplicate) {
          this.logger.debug(`[MessageOrchestrator] Duplicate message filtered: ${webhookPayload.messageId}`);
        } else {
          this.metrics.messagesQueued++;
        }
      } else {
        this.metrics.messagesFailed++;
      }

      return {
        success: true,
        messageId: webhookPayload.messageId,
        result: result,
        processedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Failed to process webhook:`, error.message);
      this.metrics.messagesFailed++;
      
      throw {
        success: false,
        error: error.message,
        messageId: webhookPayload.messageId,
        processedAt: new Date().toISOString()
      };
    }
  }

  /**
   * Send outgoing WhatsApp message
   * @param {Object} messageData - Message data to send
   * @returns {Promise<Object>} Send result
   */
  async sendOutgoingMessage(messageData) {
    try {
      if (!this.isInitialized) {
        throw new Error('MessageOrchestrator not initialized');
      }

      this.logger.info(`[MessageOrchestrator] Sending outgoing message to: ${messageData.to}`);

      // Process through message processor
      const result = await this.messageProcessor.processOutgoingMessage(messageData);

      // Update metrics
      if (result.success) {
        this.metrics.messagesQueued++;
      } else {
        this.metrics.messagesFailed++;
      }

      return {
        success: true,
        messageId: result.messageId,
        result: result,
        queuedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Failed to send message:`, error.message);
      this.metrics.messagesFailed++;
      
      throw {
        success: false,
        error: error.message,
        queuedAt: new Date().toISOString()
      };
    }
  }

  /**
   * Create or update contact
   * @param {string} phone - Phone number
   * @param {Object} contactData - Contact data
   * @param {Object} options - Creation options
   * @returns {Promise<Object>} Contact result
   */
  async createOrUpdateContact(phone, contactData = {}, options = {}) {
    try {
      if (!this.isInitialized) {
        throw new Error('MessageOrchestrator not initialized');
      }

      this.logger.info(`[MessageOrchestrator] Creating/updating contact for: ${phone}`);

      const result = await this.contactManager.createContact(phone, contactData, options);

      // Update metrics
      if (result.isNew) {
        this.metrics.contactsCreated++;
      } else if (result.updated) {
        this.metrics.contactsUpdated++;
      }

      return {
        success: true,
        contact: result.contact,
        isNew: result.isNew,
        updated: result.updated,
        processedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Failed to create/update contact for ${phone}:`, error.message);
      
      throw {
        success: false,
        error: error.message,
        phone: phone,
        processedAt: new Date().toISOString()
      };
    }
  }

  /**
   * Get contact by phone number
   * @param {string} phone - Phone number
   * @returns {Promise<Object|null>} Contact or null
   */
  async getContactByPhone(phone) {
    try {
      if (!this.isInitialized) {
        throw new Error('MessageOrchestrator not initialized');
      }

      const contact = await this.contactManager.findContact({ phone });
      
      return contact;

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Failed to get contact by phone ${phone}:`, error.message);
      throw error;
    }
  }

  /**
   * Merge contacts
   * @param {string} primaryContactId - Primary contact ID
   * @param {string} secondaryContactId - Secondary contact ID
   * @param {Object} options - Merge options
   * @returns {Promise<Object>} Merge result
   */
  async mergeContacts(primaryContactId, secondaryContactId, options = {}) {
    try {
      if (!this.isInitialized) {
        throw new Error('MessageOrchestrator not initialized');
      }

      this.logger.info(`[MessageOrchestrator] Merging contacts: ${primaryContactId} <- ${secondaryContactId}`);

      const result = await this.contactManager.mergeContacts(primaryContactId, secondaryContactId, options);

      return {
        success: true,
        result: result,
        mergedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Failed to merge contacts:`, error.message);
      
      throw {
        success: false,
        error: error.message,
        mergedAt: new Date().toISOString()
      };
    }
  }

  /**
   * Get comprehensive statistics
   * @returns {Promise<Object>} System statistics
   */
  async getStats() {
    try {
      const [
        queueStats,
        messageProcessorStats
      ] = await Promise.all([
        this.queueManager ? this.queueManager.getAllQueueStats() : {},
        this.messageProcessor ? this.messageProcessor.getStats() : {}
      ]);

      return {
        orchestrator: {
          status: this.healthStatus,
          initialized: this.isInitialized,
          uptime: Date.now() - this.metrics.uptime,
          lastHealthCheck: this.lastHealthCheck
        },
        metrics: {
          ...this.metrics,
          runtime: Date.now() - this.metrics.uptime
        },
        queues: queueStats,
        messageProcessor: messageProcessorStats,
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error('[MessageOrchestrator] Failed to get stats:', error.message);
      throw error;
    }
  }

  /**
   * Get health status
   * @returns {Promise<Object>} Health status
   */
  async getHealth() {
    try {
      const health = {
        status: this.healthStatus,
        timestamp: new Date().toISOString(),
        components: {}
      };

      // Check database
      try {
        await testConnection();
        health.components.database = 'healthy';
      } catch (error) {
        health.components.database = 'unhealthy';
        health.status = 'unhealthy';
      }

      // Check queue manager
      if (this.queueManager) {
        try {
          const queueStats = await this.queueManager.getAllQueueStats();
          const hasUnhealthyQueues = Object.values(queueStats).some(queue => queue.error);
          health.components.queues = hasUnhealthyQueues ? 'degraded' : 'healthy';
        } catch (error) {
          health.components.queues = 'unhealthy';
          health.status = 'unhealthy';
        }
      } else {
        health.components.queues = 'not_initialized';
      }

      // Check message processor
      if (this.messageProcessor) {
        health.components.messageProcessor = 'healthy';
      } else {
        health.components.messageProcessor = 'not_initialized';
      }

      // Overall status
      if (health.status !== 'unhealthy') {
        const unhealthyComponents = Object.values(health.components).filter(
          status => status === 'unhealthy'
        ).length;
        
        if (unhealthyComponents > 0) {
          health.status = 'unhealthy';
        } else {
          const degradedComponents = Object.values(health.components).filter(
            status => status === 'degraded'
          ).length;
          
          health.status = degradedComponents > 0 ? 'degraded' : 'healthy';
        }
      }

      this.lastHealthCheck = health.timestamp;
      return health;

    } catch (error) {
      this.logger.error('[MessageOrchestrator] Health check failed:', error.message);
      
      return {
        status: 'unhealthy',
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Graceful shutdown
   */
  async shutdown() {
    try {
      this.logger.info('[MessageOrchestrator] Starting graceful shutdown...');
      this.isShuttingDown = true;

      // Stop health checks and monitoring
      if (this.healthCheckInterval) {
        clearInterval(this.healthCheckInterval);
      }

      if (this.metricsInterval) {
        clearInterval(this.metricsInterval);
      }

      // Shutdown components in reverse order
      const shutdownPromises = [];

      if (this.messageProcessor) {
        shutdownPromises.push(this.messageProcessor.shutdown());
      }

      if (this.queueManager) {
        shutdownPromises.push(this.queueManager.shutdown());
      }

      await Promise.all(shutdownPromises);

      this.isInitialized = false;
      this.healthStatus = 'stopped';

      this.logger.info('[MessageOrchestrator] Shutdown completed');

    } catch (error) {
      this.logger.error('[MessageOrchestrator] Error during shutdown:', error.message);
      throw error;
    }
  }

  /**
   * Validate webhook payload
   * @private
   */
  _validateWebhookPayload(payload) {
    const required = ['messageId', 'instanceId', 'from'];
    
    for (const field of required) {
      if (!payload[field]) {
        throw new Error(`Missing required webhook field: ${field}`);
      }
    }

    // Validate message ID format
    if (typeof payload.messageId !== 'string' || payload.messageId.length === 0) {
      throw new Error('Invalid messageId format');
    }

    // Validate instance ID
    if (typeof payload.instanceId !== 'string' || payload.instanceId.length === 0) {
      throw new Error('Invalid instanceId format');
    }

    // Validate phone number
    if (!/^\+?[\d\s\-\(\)]+$/.test(payload.from)) {
      throw new Error(`Invalid phone number format: ${payload.from}`);
    }
  }

  /**
   * Register orchestrator-specific queue processors
   * @private
   */
  async _registerOrchestratorProcessors() {
    // Contact post-creation processing
    await this.queueManager.processQueue(
      'contact-processing',
      'post-creation-processing',
      this._processContactPostCreation.bind(this),
      2
    );

    // Merge candidate review
    await this.queueManager.processQueue(
      'contact-processing',
      'review-merge-candidates',
      this._processMergeCandidates.bind(this),
      1
    );

    // Webhook processing (additional validation and routing)
    await this.queueManager.processQueue(
      'webhook-processing',
      'validate-webhook',
      this._processWebhookValidation.bind(this),
      5
    );

    this.logger.info('[MessageOrchestrator] Registered orchestrator-specific processors');
  }

  /**
   * Process contact post-creation tasks
   * @private
   */
  async _processContactPostCreation(job) {
    const { contactId, phone, source } = job.data;

    try {
      // Get contact statistics
      const stats = await this.contactManager.getContactStats(contactId);

      // Log contact creation
      this.logger.info(`[MessageOrchestrator] Post-creation processing for contact ${contactId}: ${stats.messages.total} messages, ${stats.conversations} conversations`);

      // Additional enrichment or external API calls can be added here

      return {
        success: true,
        contactId: contactId,
        stats: stats
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Post-creation processing failed for contact ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Process merge candidates
   * @private
   */
  async _processMergeCandidates(job) {
    const { contactId, candidates } = job.data;

    try {
      this.logger.info(`[MessageOrchestrator] Reviewing ${candidates.length} merge candidates for contact ${contactId}`);

      // For now, just log the candidates
      // In a full implementation, this could trigger notifications or automatic merging
      for (const candidate of candidates) {
        this.logger.info(`[MessageOrchestrator] Merge candidate: ${candidate.contactId} (confidence: ${candidate.confidence}, type: ${candidate.matchType})`);
      }

      return {
        success: true,
        contactId: contactId,
        candidatesReviewed: candidates.length
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Merge candidate review failed for contact ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Process webhook validation
   * @private
   */
  async _processWebhookValidation(job) {
    const { webhook } = job.data;

    try {
      // Additional webhook validation logic can be added here
      this._validateWebhookPayload(webhook);

      return {
        success: true,
        messageId: webhook.messageId,
        valid: true
      };

    } catch (error) {
      this.logger.error(`[MessageOrchestrator] Webhook validation failed:`, error.message);
      throw error;
    }
  }

  /**
   * Start periodic health checks
   * @private
   */
  _startHealthChecks() {
    this.healthCheckInterval = setInterval(async () => {
      try {
        const health = await this.getHealth();
        this.healthStatus = health.status;
      } catch (error) {
        this.logger.error('[MessageOrchestrator] Health check failed:', error.message);
        this.healthStatus = 'unhealthy';
      }
    }, this.config.healthCheck.interval);

    this.logger.info(`[MessageOrchestrator] Health checks started (interval: ${this.config.healthCheck.interval}ms)`);
  }

  /**
   * Start metrics collection
   * @private
   */
  _startMetricsCollection() {
    this.metricsInterval = setInterval(async () => {
      try {
        // Update processed message count from queue stats
        if (this.queueManager) {
          const queueStats = await this.queueManager.getAllQueueStats();
          
          let totalProcessed = 0;
          let totalFailed = 0;
          
          for (const [queueName, stats] of Object.entries(queueStats)) {
            if (!stats.error) {
              totalProcessed += stats.completed || 0;
              totalFailed += stats.failed || 0;
            }
          }
          
          this.metrics.messagesProcessed = totalProcessed;
          this.metrics.messagesFailed = totalFailed;
        }

        this.logger.debug('[MessageOrchestrator] Metrics updated');
      } catch (error) {
        this.logger.error('[MessageOrchestrator] Metrics collection failed:', error.message);
      }
    }, this.config.monitoring.metricsInterval);

    this.logger.info(`[MessageOrchestrator] Metrics collection started (interval: ${this.config.monitoring.metricsInterval}ms)`);
  }
}

module.exports = MessageOrchestrator;