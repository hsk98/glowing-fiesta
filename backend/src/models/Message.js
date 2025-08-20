/**
 * Message Model
 * Represents individual messages in conversations with WhatsApp integration
 */

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Message = sequelize.define('Message', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    
    // Foreign keys
    conversationId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'conversations',
        key: 'id'
      },
      onDelete: 'CASCADE'
    },
    
    contactId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'contacts',
        key: 'id'
      },
      onDelete: 'CASCADE'
    },
    
    // WhatsApp message identification
    whatsappMessageId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
      comment: 'Unique WhatsApp message ID'
    },
    
    whatsappInstanceId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: 'WhatsApp instance/connection identifier'
    },
    
    // Message content
    type: {
      type: DataTypes.ENUM(
        'text', 
        'image', 
        'audio', 
        'video', 
        'document', 
        'location', 
        'contact', 
        'sticker',
        'voice',
        'template',
        'interactive',
        'system'
      ),
      allowNull: false,
      defaultValue: 'text'
    },
    
    content: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: 'Text content of the message'
    },
    
    mediaUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: 'URL to media file (image, audio, video, document)'
    },
    
    mediaFileName: {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: 'Original filename for media'
    },
    
    mediaMimeType: {
      type: DataTypes.STRING(100),
      allowNull: true,
      comment: 'MIME type of media file'
    },
    
    mediaSize: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Size of media file in bytes'
    },
    
    thumbnailUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: 'Thumbnail URL for media'
    },
    
    // Message direction and status
    direction: {
      type: DataTypes.ENUM('inbound', 'outbound'),
      allowNull: false,
      comment: 'Message direction relative to our system'
    },
    
    status: {
      type: DataTypes.ENUM('pending', 'sent', 'delivered', 'read', 'failed'),
      defaultValue: 'pending',
      allowNull: false
    },
    
    // WhatsApp specific fields
    whatsappStatus: {
      type: DataTypes.ENUM('sending', 'sent', 'received', 'read'),
      allowNull: true,
      comment: 'Status from WhatsApp API'
    },
    
    whatsappTimestamp: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Timestamp from WhatsApp (when message was sent/received)'
    },
    
    fromNumber: {
      type: DataTypes.STRING(20),
      allowNull: false,
      comment: 'Phone number that sent the message'
    },
    
    toNumber: {
      type: DataTypes.STRING(20),
      allowNull: false,
      comment: 'Phone number that received the message'
    },
    
    // Message context and replies
    quotedMessageId: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'messages',
        key: 'id'
      },
      comment: 'Message being replied to'
    },
    
    forwardedFrom: {
      type: DataTypes.STRING(100),
      allowNull: true,
      comment: 'Original sender if message was forwarded'
    },
    
    isForwarded: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    // User and agent information
    sentByUserId: {
      type: DataTypes.UUID,
      allowNull: true,
      comment: 'User ID who sent the message (for outbound messages)'
    },
    
    sentByUserName: {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: 'Name of user who sent the message'
    },
    
    // Processing flags
    isProcessed: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false,
      comment: 'Whether message has been processed by business logic'
    },
    
    needsBitrix24Sync: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false,
      comment: 'Whether message should be synced to Bitrix24'
    },
    
    bitrix24SyncStatus: {
      type: DataTypes.ENUM('pending', 'synced', 'failed', 'skipped'),
      defaultValue: 'pending',
      allowNull: false
    },
    
    bitrix24SyncedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    bitrix24CommentId: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Timeline comment ID in Bitrix24'
    },
    
    bitrix24SyncError: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    
    // AI and automation
    aiProcessed: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    aiIntentDetected: {
      type: DataTypes.STRING(100),
      allowNull: true,
      comment: 'Detected customer intent'
    },
    
    aiSentiment: {
      type: DataTypes.ENUM('positive', 'neutral', 'negative'),
      allowNull: true
    },
    
    aiConfidence: {
      type: DataTypes.FLOAT,
      allowNull: true,
      validate: {
        min: 0,
        max: 1
      }
    },
    
    // Business logic flags
    isImportant: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    requiresResponse: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    isSpam: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    // Metadata and additional data
    metadata: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: {},
      comment: 'Additional message metadata and custom fields'
    },
    
    rawWebhookData: {
      type: DataTypes.JSON,
      allowNull: true,
      comment: 'Original webhook payload for debugging'
    },
    
    // Error handling
    errorMessage: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    
    retryCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      allowNull: false
    },
    
    // Scheduling for outbound messages
    scheduledAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'When message should be sent (for scheduled messages)'
    },
    
    sentAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'When message was actually sent'
    },
    
    deliveredAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    readAt: {
      type: DataTypes.DATE,
      allowNull: true
    }
  }, {
    tableName: 'messages',
    timestamps: true,
    indexes: [
      {
        fields: ['whatsappMessageId'],
        unique: true
      },
      {
        fields: ['conversationId']
      },
      {
        fields: ['contactId']
      },
      {
        fields: ['whatsappInstanceId']
      },
      {
        fields: ['direction']
      },
      {
        fields: ['status']
      },
      {
        fields: ['whatsappTimestamp']
      },
      {
        fields: ['isProcessed']
      },
      {
        fields: ['bitrix24SyncStatus']
      },
      {
        fields: ['needsBitrix24Sync']
      },
      {
        fields: ['fromNumber']
      },
      {
        fields: ['toNumber']
      },
      {
        fields: ['type']
      },
      {
        fields: ['createdAt']
      },
      {
        fields: ['sentAt']
      }
    ]
  });

  // Instance methods
  Message.prototype.isInbound = function() {
    return this.direction === 'inbound';
  };

  Message.prototype.isOutbound = function() {
    return this.direction === 'outbound';
  };

  Message.prototype.hasMedia = function() {
    return ['image', 'audio', 'video', 'document', 'voice', 'sticker'].includes(this.type);
  };

  Message.prototype.isText = function() {
    return this.type === 'text';
  };

  Message.prototype.needsSync = function() {
    return this.needsBitrix24Sync && this.bitrix24SyncStatus === 'pending';
  };

  Message.prototype.markAsProcessed = async function() {
    this.isProcessed = true;
    await this.save();
  };

  Message.prototype.markSyncSuccess = async function(commentId = null) {
    this.bitrix24SyncStatus = 'synced';
    this.bitrix24SyncedAt = new Date();
    this.bitrix24SyncError = null;
    
    if (commentId) {
      this.bitrix24CommentId = commentId;
    }
    
    await this.save();
  };

  Message.prototype.markSyncFailure = async function(error) {
    this.bitrix24SyncStatus = 'failed';
    this.bitrix24SyncError = error.message || error.toString();
    this.retryCount += 1;
    await this.save();
  };

  Message.prototype.skipSync = async function(reason = null) {
    this.bitrix24SyncStatus = 'skipped';
    this.needsBitrix24Sync = false;
    
    if (reason) {
      this.bitrix24SyncError = `Skipped: ${reason}`;
    }
    
    await this.save();
  };

  Message.prototype.updateStatus = async function(status, whatsappStatus = null) {
    this.status = status;
    
    if (whatsappStatus) {
      this.whatsappStatus = whatsappStatus;
    }
    
    const now = new Date();
    
    switch (status) {
      case 'sent':
        this.sentAt = now;
        break;
      case 'delivered':
        this.deliveredAt = now;
        break;
      case 'read':
        this.readAt = now;
        break;
    }
    
    await this.save();
  };

  Message.prototype.getDisplayText = function(maxLength = 100) {
    if (this.type === 'text' && this.content) {
      return this.content.length > maxLength 
        ? this.content.substring(0, maxLength) + '...'
        : this.content;
    }
    
    const typeLabels = {
      image: '📷 Image',
      audio: '🎵 Audio',
      video: '🎥 Video',
      document: '📄 Document',
      location: '📍 Location',
      contact: '👤 Contact',
      sticker: '😀 Sticker',
      voice: '🎤 Voice message'
    };
    
    return typeLabels[this.type] || `${this.type} message`;
  };

  // Class methods
  Message.findByWhatsAppId = async function(whatsappMessageId) {
    return await this.findOne({
      where: {
        whatsappMessageId: whatsappMessageId
      }
    });
  };

  Message.createFromWebhook = async function(webhookData, conversationId, contactId) {
    const messageData = {
      conversationId: conversationId,
      contactId: contactId,
      whatsappMessageId: webhookData.messageId,
      whatsappInstanceId: webhookData.instanceId,
      type: webhookData.type || 'text',
      content: webhookData.content,
      direction: webhookData.direction || 'inbound',
      fromNumber: webhookData.from,
      toNumber: webhookData.to,
      whatsappTimestamp: webhookData.timestamp ? new Date(webhookData.timestamp * 1000) : new Date(),
      rawWebhookData: webhookData
    };

    // Handle media messages
    if (webhookData.mediaUrl) {
      messageData.mediaUrl = webhookData.mediaUrl;
      messageData.mediaFileName = webhookData.mediaFileName;
      messageData.mediaMimeType = webhookData.mediaMimeType;
      messageData.mediaSize = webhookData.mediaSize;
      messageData.thumbnailUrl = webhookData.thumbnailUrl;
    }

    // Handle quoted messages
    if (webhookData.quotedMessageId) {
      const quotedMessage = await this.findByWhatsAppId(webhookData.quotedMessageId);
      if (quotedMessage) {
        messageData.quotedMessageId = quotedMessage.id;
      }
    }

    // Handle forwarded messages
    if (webhookData.isForwarded) {
      messageData.isForwarded = true;
      messageData.forwardedFrom = webhookData.forwardedFrom;
    }

    return await this.create(messageData);
  };

  Message.getConversationMessages = async function(conversationId, options = {}) {
    const {
      limit = 50,
      offset = 0,
      before = null,
      after = null,
      type = null,
      direction = null
    } = options;

    const where = {
      conversationId: conversationId
    };

    if (before) {
      where.createdAt = {
        [sequelize.Sequelize.Op.lt]: before
      };
    }

    if (after) {
      where.createdAt = {
        ...(where.createdAt || {}),
        [sequelize.Sequelize.Op.gt]: after
      };
    }

    if (type) {
      where.type = type;
    }

    if (direction) {
      where.direction = direction;
    }

    return await this.findAndCountAll({
      where,
      order: [['whatsappTimestamp', 'DESC']],
      limit,
      offset,
      include: [
        {
          model: sequelize.models.Message,
          as: 'QuotedMessage',
          required: false
        }
      ]
    });
  };

  Message.getPendingSyncMessages = async function(limit = 100) {
    return await this.findAll({
      where: {
        needsBitrix24Sync: true,
        bitrix24SyncStatus: ['pending', 'failed'],
        retryCount: {
          [sequelize.Sequelize.Op.lt]: 5
        }
      },
      order: [['createdAt', 'ASC']],
      limit,
      include: ['Conversation', 'Contact']
    });
  };

  Message.getMessageStats = async function(options = {}) {
    const {
      conversationId,
      contactId,
      startDate,
      endDate,
      direction
    } = options;

    const where = {};

    if (conversationId) {
      where.conversationId = conversationId;
    }

    if (contactId) {
      where.contactId = contactId;
    }

    if (direction) {
      where.direction = direction;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt[sequelize.Sequelize.Op.gte] = startDate;
      }
      if (endDate) {
        where.createdAt[sequelize.Sequelize.Op.lte] = endDate;
      }
    }

    const [
      totalCount,
      inboundCount,
      outboundCount,
      mediaCount,
      pendingSyncCount
    ] = await Promise.all([
      this.count({ where }),
      this.count({ where: { ...where, direction: 'inbound' } }),
      this.count({ where: { ...where, direction: 'outbound' } }),
      this.count({ where: { ...where, type: { [sequelize.Sequelize.Op.ne]: 'text' } } }),
      this.count({ where: { ...where, bitrix24SyncStatus: 'pending' } })
    ]);

    return {
      total: totalCount,
      inbound: inboundCount,
      outbound: outboundCount,
      media: mediaCount,
      pendingSync: pendingSyncCount
    };
  };

  return Message;
};