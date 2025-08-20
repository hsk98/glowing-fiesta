/**
 * Message Processor
 * Core service for processing WhatsApp messages and orchestrating business logic
 */

const { Contact, Conversation, Message } = require('../../models');
const { Bitrix24Service } = require('../bitrix24');
const QueueManager = require('../queues/QueueManager');
const crypto = require('crypto');

class MessageProcessor {
  constructor(config = {}) {
    this.config = {
      // Processing options
      enableDeduplication: config.enableDeduplication !== false,
      enableAutoContactCreation: config.enableAutoContactCreation !== false,
      enableBitrix24Sync: config.enableBitrix24Sync !== false,
      
      // Deduplication settings
      deduplicationWindow: config.deduplicationWindow || 60000, // 1 minute
      
      // Contact creation settings
      defaultContactStatus: config.defaultContactStatus || 'active',
      
      // Queue settings
      queueConfig: config.queueConfig || {},
      
      // Bitrix24 integration
      bitrix24Config: config.bitrix24Config || {},
      
      // Logging
      logger: config.logger || console,
      
      ...config
    };

    this.logger = this.config.logger;
    this.bitrix24Service = null;
    this.queueManager = null;
    this.socketManager = null;
    
    // Message processing cache for deduplication
    this.processingCache = new Map();
    this.cacheCleanupInterval = null;
  }

  /**
   * Initialize the message processor
   */
  async initialize() {
    try {
      this.logger.info('[MessageProcessor] Initializing...');

      // Initialize queue manager
      this.queueManager = new QueueManager({
        ...this.config.queueConfig,
        logger: this.logger
      });
      await this.queueManager.initialize();

      // Initialize Bitrix24 service if enabled
      if (this.config.enableBitrix24Sync) {
        this.bitrix24Service = new Bitrix24Service(this.config.bitrix24Config);
        await this.bitrix24Service.initialize();
      }

      // Register queue processors
      await this._registerQueueProcessors();

      // Start cache cleanup
      this._startCacheCleanup();

      this.logger.info('[MessageProcessor] Initialized successfully');
      return true;
    } catch (error) {
      this.logger.error('[MessageProcessor] Initialization failed:', error.message);
      throw error;
    }
  }

  /**
   * Set the Socket.io manager for real-time events
   * @param {SocketManager} socketManager - Socket.io manager instance
   */
  setSocketManager(socketManager) {
    this.socketManager = socketManager;
    this.logger.info('[MessageProcessor] Socket.io manager connected');
  }

  /**
   * Process incoming WhatsApp message
   * @param {Object} webhookPayload - Raw webhook payload from WhatsApp
   * @returns {Promise<Object>} Processing result
   */
  async processIncomingMessage(webhookPayload) {
    const messageId = webhookPayload.messageId;
    const instanceId = webhookPayload.instanceId;
    
    try {
      this.logger.info(`[MessageProcessor] Processing incoming message: ${messageId}`);

      // Validate webhook payload
      this._validateWebhookPayload(webhookPayload);

      // Check for duplicate processing
      if (this.config.enableDeduplication) {
        const isDuplicate = await this._checkDuplicateMessage(messageId);
        if (isDuplicate) {
          this.logger.info(`[MessageProcessor] Duplicate message detected: ${messageId}`);
          return {
            success: true,
            duplicate: true,
            messageId: messageId
          };
        }
      }

      // Mark message as being processed
      this._markMessageProcessing(messageId);

      // Add to incoming message queue
      const job = await this.queueManager.addJob(
        'incoming-messages',
        'process-incoming',
        {
          webhookPayload,
          receivedAt: new Date().toISOString()
        },
        {
          priority: 1,
          attempts: 3
        }
      );

      this.logger.info(`[MessageProcessor] Queued incoming message ${messageId} as job ${job.id}`);

      return {
        success: true,
        duplicate: false,
        messageId: messageId,
        jobId: job.id,
        queuedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageProcessor] Failed to process incoming message ${messageId}:`, error.message);
      this._unmarkMessageProcessing(messageId);
      throw error;
    }
  }

  /**
   * Process outgoing WhatsApp message
   * @param {Object} messageData - Message data to send
   * @returns {Promise<Object>} Processing result
   */
  async processOutgoingMessage(messageData) {
    try {
      this.logger.info(`[MessageProcessor] Processing outgoing message to: ${messageData.to}`);

      // Validate message data
      this._validateOutgoingMessageData(messageData);

      // Generate message ID if not provided
      if (!messageData.messageId) {
        messageData.messageId = this._generateMessageId('out');
      }

      // Add to outgoing message queue
      const job = await this.queueManager.addJob(
        'outgoing-messages',
        'send-message',
        {
          messageData,
          createdAt: new Date().toISOString()
        },
        {
          priority: 2,
          attempts: 3
        }
      );

      this.logger.info(`[MessageProcessor] Queued outgoing message ${messageData.messageId} as job ${job.id}`);

      return {
        success: true,
        messageId: messageData.messageId,
        jobId: job.id,
        queuedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageProcessor] Failed to process outgoing message:`, error.message);
      throw error;
    }
  }

  /**
   * Sync message data to Bitrix24
   * @param {Object} messageData - Message data to sync
   * @returns {Promise<Object>} Sync result
   */
  async syncToBitrix24(messageData) {
    try {
      if (!this.config.enableBitrix24Sync || !this.bitrix24Service) {
        this.logger.debug('[MessageProcessor] Bitrix24 sync disabled, skipping');
        return {
          success: true,
          skipped: true,
          reason: 'Bitrix24 sync disabled'
        };
      }

      this.logger.info(`[MessageProcessor] Syncing to Bitrix24: ${messageData.messageId || 'unknown'}`);

      // Add to Bitrix24 sync queue
      const job = await this.queueManager.addJob(
        'bitrix24-sync',
        'sync-message',
        {
          messageData,
          syncRequestedAt: new Date().toISOString()
        },
        {
          priority: 3,
          attempts: 5,
          delay: 1000 // Small delay to batch operations
        }
      );

      this.logger.info(`[MessageProcessor] Queued Bitrix24 sync as job ${job.id}`);

      return {
        success: true,
        jobId: job.id,
        queuedAt: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`[MessageProcessor] Failed to queue Bitrix24 sync:`, error.message);
      throw error;
    }
  }

  /**
   * Get processing statistics
   */
  async getStats() {
    try {
      const queueStats = await this.queueManager.getAllQueueStats();
      
      const processingStats = {
        cacheSize: this.processingCache.size,
        queues: queueStats,
        bitrix24Enabled: this.config.enableBitrix24Sync,
        deduplicationEnabled: this.config.enableDeduplication
      };

      return processingStats;
    } catch (error) {
      this.logger.error('[MessageProcessor] Failed to get stats:', error.message);
      throw error;
    }
  }

  /**
   * Shutdown the message processor
   */
  async shutdown() {
    try {
      this.logger.info('[MessageProcessor] Shutting down...');

      // Stop cache cleanup
      if (this.cacheCleanupInterval) {
        clearInterval(this.cacheCleanupInterval);
      }

      // Shutdown queue manager
      if (this.queueManager) {
        await this.queueManager.shutdown();
      }

      // Shutdown Bitrix24 service
      if (this.bitrix24Service) {
        await this.bitrix24Service.shutdown();
      }

      this.logger.info('[MessageProcessor] Shutdown complete');
    } catch (error) {
      this.logger.error('[MessageProcessor] Error during shutdown:', error.message);
      throw error;
    }
  }

  /**
   * Register queue processors
   * @private
   */
  async _registerQueueProcessors() {
    // Process incoming messages
    await this.queueManager.processQueue(
      'incoming-messages',
      'process-incoming',
      this._processIncomingMessageJob.bind(this),
      5 // Process up to 5 messages concurrently
    );

    // Process outgoing messages
    await this.queueManager.processQueue(
      'outgoing-messages',
      'send-message',
      this._processOutgoingMessageJob.bind(this),
      3 // Process up to 3 outgoing messages concurrently
    );

    // Process Bitrix24 sync
    await this.queueManager.processQueue(
      'bitrix24-sync',
      'sync-message',
      this._processBitrix24SyncJob.bind(this),
      2 // Respect Bitrix24 rate limits
    );

    // Process contact operations
    await this.queueManager.processQueue(
      'contact-processing',
      'create-contact',
      this._processContactCreationJob.bind(this),
      3
    );

    await this.queueManager.processQueue(
      'contact-processing',
      'update-contact',
      this._processContactUpdateJob.bind(this),
      3
    );

    // Process retry operations
    await this.queueManager.processQueue(
      'retry-failed',
      'retry-job',
      this._processRetryJob.bind(this),
      1
    );

    this.logger.info('[MessageProcessor] All queue processors registered');
  }

  /**
   * Process incoming message job
   * @private
   */
  async _processIncomingMessageJob(job) {
    const { webhookPayload } = job.data;
    const messageId = webhookPayload.messageId;

    try {
      await job.progress(10);

      // Find or create contact
      const contact = await this._findOrCreateContact(webhookPayload);
      await job.progress(30);

      // Find or create conversation
      const conversation = await this._findOrCreateConversation(webhookPayload, contact);
      await job.progress(50);

      // Check for existing message (additional deduplication)
      const existingMessage = await Message.findByWhatsAppId(messageId);
      if (existingMessage) {
        this.logger.info(`[MessageProcessor] Message ${messageId} already exists in database`);
        this._unmarkMessageProcessing(messageId);
        return {
          success: true,
          duplicate: true,
          messageId: messageId,
          existingId: existingMessage.id
        };
      }

      // Create message record
      const message = await Message.createFromWebhook(webhookPayload, conversation.id, contact.id);
      await job.progress(70);

      // Emit real-time message event
      if (this.socketManager) {
        this.socketManager.broadcastMessage(message);
        this.logger.debug(`[MessageProcessor] Broadcast message to conversation: ${conversation.id}`);
      }

      // Update conversation statistics
      await conversation.incrementMessageCount();
      await conversation.updateLastMessageTime(true); // Customer message
      if (webhookPayload.direction === 'inbound') {
        await conversation.incrementUnreadCount();
      }

      // Update contact statistics
      if (!contact.firstMessageAt) {
        contact.firstMessageAt = new Date();
      }
      contact.lastMessageAt = new Date();
      contact.lastSeenAt = new Date();
      await contact.save();

      await job.progress(80);

      // Queue Bitrix24 sync if enabled
      if (this.config.enableBitrix24Sync && message.needsBitrix24Sync) {
        await this.syncToBitrix24({
          messageId: message.id,
          whatsappMessageId: messageId,
          contactId: contact.id,
          conversationId: conversation.id,
          content: message.content,
          type: message.type,
          direction: message.direction,
          from: message.fromNumber,
          timestamp: message.whatsappTimestamp
        });
      }

      await job.progress(90);

      // Mark message as processed
      await message.markAsProcessed();
      this._unmarkMessageProcessing(messageId);

      await job.progress(100);

      this.logger.info(`[MessageProcessor] Successfully processed incoming message ${messageId}`);

      return {
        success: true,
        messageId: messageId,
        dbMessageId: message.id,
        contactId: contact.id,
        conversationId: conversation.id,
        isNewContact: conversation.messageCount === 1,
        isNewConversation: conversation.messageCount === 1
      };

    } catch (error) {
      this._unmarkMessageProcessing(messageId);
      this.logger.error(`[MessageProcessor] Failed to process incoming message ${messageId}:`, error.message);
      throw error;
    }
  }

  /**
   * Process outgoing message job
   * @private
   */
  async _processOutgoingMessageJob(job) {
    const { messageData } = job.data;

    try {
      await job.progress(10);

      // Here you would integrate with your WhatsApp API client
      // For now, we'll simulate the process
      
      // Find or create contact for outgoing message
      const contact = await this._findOrCreateContact({
        from: messageData.to, // to becomes from for contact perspective
        metadata: messageData.contactMetadata || {}
      });

      await job.progress(30);

      // Find or create conversation
      const conversation = await this._findOrCreateConversation({
        instanceId: messageData.instanceId,
        from: messageData.to
      }, contact);

      await job.progress(50);

      // Create message record for outgoing message
      const message = await Message.create({
        conversationId: conversation.id,
        contactId: contact.id,
        whatsappMessageId: messageData.messageId,
        whatsappInstanceId: messageData.instanceId,
        type: messageData.type || 'text',
        content: messageData.content,
        direction: 'outbound',
        fromNumber: messageData.from,
        toNumber: messageData.to,
        status: 'pending',
        sentByUserId: messageData.sentByUserId,
        sentByUserName: messageData.sentByUserName,
        mediaUrl: messageData.mediaUrl,
        mediaFileName: messageData.mediaFileName,
        mediaMimeType: messageData.mediaMimeType
      });

      await job.progress(70);

      // Emit real-time message event for outbound message
      if (this.socketManager) {
        this.socketManager.broadcastMessage(message);
        this.logger.debug(`[MessageProcessor] Broadcast outbound message to conversation: ${conversation.id}`);
      }

      // TODO: Integrate with actual WhatsApp API to send message
      // const sendResult = await whatsappAPI.sendMessage(messageData);
      
      // Simulate successful send
      await message.updateStatus('sent', 'sent');
      await message.save();

      // Emit message status update
      if (this.socketManager) {
        this.socketManager.broadcastMessageStatus(message.id, 'sent', conversation.id);
      }

      await job.progress(80);

      // Update conversation
      await conversation.incrementMessageCount();
      await conversation.updateLastMessageTime(false); // Agent message
      await conversation.markAsRead(); // Agent messages don't create unread count

      await job.progress(90);

      // Queue Bitrix24 sync if enabled
      if (this.config.enableBitrix24Sync && message.needsBitrix24Sync) {
        await this.syncToBitrix24({
          messageId: message.id,
          whatsappMessageId: messageData.messageId,
          contactId: contact.id,
          conversationId: conversation.id,
          content: message.content,
          type: message.type,
          direction: 'outbound',
          to: messageData.to,
          timestamp: new Date()
        });
      }

      await job.progress(100);

      this.logger.info(`[MessageProcessor] Successfully processed outgoing message ${messageData.messageId}`);

      return {
        success: true,
        messageId: messageData.messageId,
        dbMessageId: message.id,
        status: 'sent'
      };

    } catch (error) {
      this.logger.error(`[MessageProcessor] Failed to process outgoing message:`, error.message);
      throw error;
    }
  }

  /**
   * Process Bitrix24 sync job
   * @private
   */
  async _processBitrix24SyncJob(job) {
    const { messageData } = job.data;

    try {
      if (!this.bitrix24Service) {
        throw new Error('Bitrix24 service not initialized');
      }

      await job.progress(10);

      // Get the message record
      const message = await Message.findByPk(messageData.messageId, {
        include: ['Contact', 'Conversation']
      });

      if (!message) {
        throw new Error(`Message ${messageData.messageId} not found`);
      }

      await job.progress(30);

      // Process WhatsApp message in Bitrix24
      const result = await this.bitrix24Service.processWhatsAppMessage({
        messageId: message.whatsappMessageId,
        from: message.fromNumber,
        content: message.content,
        type: message.type,
        timestamp: message.whatsappTimestamp,
        metadata: {
          conversationId: message.conversationId,
          direction: message.direction
        }
      });

      await job.progress(70);

      // Mark message as synced
      if (result.actions && result.actions.length > 0) {
        await message.markSyncSuccess();
        
        // Update contact with Bitrix24 IDs if available
        if (result.newLead && result.newLead.leadId) {
          message.Contact.bitrix24LeadId = result.newLead.leadId;
          await message.Contact.save();
        }
        
        if (result.existingContact && result.existingContact.ID) {
          message.Contact.bitrix24ContactId = result.existingContact.ID;
          await message.Contact.save();
        }
      } else {
        await message.skipSync('No actions taken in Bitrix24');
      }

      await job.progress(100);

      this.logger.info(`[MessageProcessor] Successfully synced message ${message.whatsappMessageId} to Bitrix24`);

      return {
        success: true,
        messageId: message.whatsappMessageId,
        bitrix24Result: result
      };

    } catch (error) {
      // Mark message sync as failed
      if (messageData.messageId) {
        try {
          const message = await Message.findByPk(messageData.messageId);
          if (message) {
            await message.markSyncFailure(error);
          }
        } catch (dbError) {
          this.logger.error('[MessageProcessor] Failed to mark sync failure:', dbError.message);
        }
      }

      this.logger.error(`[MessageProcessor] Failed to sync to Bitrix24:`, error.message);
      throw error;
    }
  }

  /**
   * Process contact creation job
   * @private
   */
  async _processContactCreationJob(job) {
    const { contactData } = job.data;

    try {
      const [contact, created] = await Contact.findOrCreateByPhone(
        contactData.phone,
        contactData
      );

      return {
        success: true,
        contactId: contact.id,
        isNew: created,
        phone: contact.phone
      };
    } catch (error) {
      this.logger.error('[MessageProcessor] Failed to create contact:', error.message);
      throw error;
    }
  }

  /**
   * Process contact update job
   * @private
   */
  async _processContactUpdateJob(job) {
    const { contactId, updateData } = job.data;

    try {
      const contact = await Contact.findByPk(contactId);
      if (!contact) {
        throw new Error(`Contact ${contactId} not found`);
      }

      await contact.update(updateData);

      return {
        success: true,
        contactId: contact.id,
        updated: true
      };
    } catch (error) {
      this.logger.error('[MessageProcessor] Failed to update contact:', error.message);
      throw error;
    }
  }

  /**
   * Process retry job
   * @private
   */
  async _processRetryJob(job) {
    const { originalQueue, originalJobType, originalData, error, attempt } = job.data;

    try {
      this.logger.info(`[MessageProcessor] Retrying failed job: ${originalQueue}:${originalJobType} (attempt ${attempt})`);

      // Add the original job back to its queue with higher delay
      const retryJob = await this.queueManager.addJob(
        originalQueue,
        originalJobType,
        originalData,
        {
          delay: this._calculateRetryDelay(attempt),
          attempts: Math.max(1, 5 - attempt) // Reduce attempts on retry
        }
      );

      return {
        success: true,
        originalJobType,
        retryJobId: retryJob.id,
        attempt
      };
    } catch (error) {
      this.logger.error('[MessageProcessor] Failed to retry job:', error.message);
      throw error;
    }
  }

  /**
   * Find or create contact from webhook payload
   * @private
   */
  async _findOrCreateContact(webhookPayload) {
    const phone = webhookPayload.from;
    const metadata = webhookPayload.metadata || {};

    const contactData = {
      name: metadata.pushName || null,
      whatsappName: metadata.pushName || null,
      isActive: true
    };

    // Add additional metadata if available
    if (metadata.profilePictureUrl) {
      contactData.profilePictureUrl = metadata.profilePictureUrl;
    }

    if (metadata.businessName) {
      contactData.whatsappBusinessName = metadata.businessName;
    }

    const [contact, created] = await Contact.findOrCreateByPhone(phone, contactData);

    if (created) {
      this.logger.info(`[MessageProcessor] Created new contact: ${contact.id} (${phone})`);
    }

    return contact;
  }

  /**
   * Find or create conversation
   * @private
   */
  async _findOrCreateConversation(webhookPayload, contact) {
    const instanceId = webhookPayload.instanceId;
    const chatId = webhookPayload.from.replace('+', '').replace(/\D/g, '') + '@c.us';

    const [conversation, created] = await Conversation.findOrCreateByWhatsAppChat(
      instanceId,
      chatId,
      contact.id
    );

    if (created) {
      this.logger.info(`[MessageProcessor] Created new conversation: ${conversation.id}`);
    }

    return conversation;
  }

  /**
   * Validate webhook payload
   * @private
   */
  _validateWebhookPayload(payload) {
    const required = ['messageId', 'instanceId', 'from'];
    
    for (const field of required) {
      if (!payload[field]) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    // Validate phone number format
    if (!/^\+?[\d\s\-\(\)]+$/.test(payload.from)) {
      throw new Error(`Invalid phone number format: ${payload.from}`);
    }
  }

  /**
   * Validate outgoing message data
   * @private
   */
  _validateOutgoingMessageData(messageData) {
    const required = ['to', 'instanceId'];
    
    for (const field of required) {
      if (!messageData[field]) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    // Must have content or media
    if (!messageData.content && !messageData.mediaUrl) {
      throw new Error('Message must have content or media');
    }
  }

  /**
   * Check for duplicate message processing
   * @private
   */
  async _checkDuplicateMessage(messageId) {
    // Check processing cache
    if (this.processingCache.has(messageId)) {
      return true;
    }

    // Check database
    const existingMessage = await Message.findByWhatsAppId(messageId);
    return !!existingMessage;
  }

  /**
   * Mark message as being processed
   * @private
   */
  _markMessageProcessing(messageId) {
    this.processingCache.set(messageId, {
      startedAt: Date.now(),
      status: 'processing'
    });
  }

  /**
   * Unmark message processing
   * @private
   */
  _unmarkMessageProcessing(messageId) {
    this.processingCache.delete(messageId);
  }

  /**
   * Generate unique message ID
   * @private
   */
  _generateMessageId(prefix = 'msg') {
    const timestamp = Date.now();
    const random = crypto.randomBytes(4).toString('hex');
    return `${prefix}_${timestamp}_${random}`;
  }

  /**
   * Calculate retry delay
   * @private
   */
  _calculateRetryDelay(attempt) {
    const baseDelay = 5000; // 5 seconds
    const maxDelay = 300000; // 5 minutes
    const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
    
    // Add jitter
    const jitter = delay * 0.1 * Math.random();
    return Math.round(delay + jitter);
  }

  /**
   * Start cache cleanup interval
   * @private
   */
  _startCacheCleanup() {
    this.cacheCleanupInterval = setInterval(() => {
      const now = Date.now();
      const maxAge = this.config.deduplicationWindow;

      for (const [messageId, data] of this.processingCache) {
        if (now - data.startedAt > maxAge) {
          this.processingCache.delete(messageId);
        }
      }
    }, 30000); // Clean every 30 seconds
  }
}

module.exports = MessageProcessor;