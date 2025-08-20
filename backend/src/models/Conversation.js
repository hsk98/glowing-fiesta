/**
 * Conversation Model
 * Represents a conversation thread between a contact and the business
 */

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Conversation = sequelize.define('Conversation', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    
    // Foreign keys
    contactId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'contacts',
        key: 'id'
      },
      onDelete: 'CASCADE'
    },
    
    // WhatsApp integration
    whatsappInstanceId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: 'WhatsApp instance/connection identifier'
    },
    
    whatsappChatId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: 'WhatsApp chat ID (phone@c.us format)'
    },
    
    // Conversation properties
    title: {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: 'Custom conversation title'
    },
    
    status: {
      type: DataTypes.ENUM('active', 'closed', 'archived', 'spam'),
      defaultValue: 'active',
      allowNull: false
    },
    
    priority: {
      type: DataTypes.ENUM('low', 'normal', 'high', 'urgent'),
      defaultValue: 'normal',
      allowNull: false
    },
    
    // Assignment and management
    assignedToUserId: {
      type: DataTypes.UUID,
      allowNull: true,
      comment: 'User ID assigned to handle this conversation'
    },
    
    assignedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    departmentId: {
      type: DataTypes.UUID,
      allowNull: true,
      comment: 'Department handling this conversation'
    },
    
    // Conversation statistics
    messageCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      allowNull: false
    },
    
    unreadCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      allowNull: false
    },
    
    // Timestamps
    firstMessageAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    lastMessageAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    lastCustomerMessageAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    lastAgentMessageAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    closedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    // Bitrix24 integration
    bitrix24DealId: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Related Bitrix24 deal ID'
    },
    
    bitrix24TaskId: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Related Bitrix24 task ID'
    },
    
    // Metadata and tags
    tags: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: []
    },
    
    metadata: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: {}
    },
    
    // Customer satisfaction
    rating: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 1,
        max: 5
      }
    },
    
    feedback: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    
    // Automation flags
    isAutoAssigned: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    isBotHandled: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    hasAttachments: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    }
  }, {
    tableName: 'conversations',
    timestamps: true,
    indexes: [
      {
        fields: ['contactId']
      },
      {
        fields: ['whatsappInstanceId', 'whatsappChatId'],
        unique: true
      },
      {
        fields: ['status']
      },
      {
        fields: ['priority']
      },
      {
        fields: ['assignedToUserId']
      },
      {
        fields: ['lastMessageAt']
      },
      {
        fields: ['createdAt']
      },
      {
        fields: ['unreadCount']
      }
    ]
  });

  // Instance methods
  Conversation.prototype.isActive = function() {
    return this.status === 'active';
  };

  Conversation.prototype.isClosed = function() {
    return this.status === 'closed';
  };

  Conversation.prototype.hasUnreadMessages = function() {
    return this.unreadCount > 0;
  };

  Conversation.prototype.isAssigned = function() {
    return !!this.assignedToUserId;
  };

  Conversation.prototype.close = async function(reason = null) {
    this.status = 'closed';
    this.closedAt = new Date();
    this.unreadCount = 0;
    
    if (reason) {
      this.metadata = {
        ...this.metadata,
        closeReason: reason,
        closedBy: 'system' // or user ID
      };
    }
    
    await this.save();
  };

  Conversation.prototype.reopen = async function() {
    this.status = 'active';
    this.closedAt = null;
    
    this.metadata = {
      ...this.metadata,
      reopenedAt: new Date(),
      reopenedBy: 'system' // or user ID
    };
    
    await this.save();
  };

  Conversation.prototype.assignTo = async function(userId) {
    this.assignedToUserId = userId;
    this.assignedAt = new Date();
    this.isAutoAssigned = false;
    
    this.metadata = {
      ...this.metadata,
      assignmentHistory: [
        ...(this.metadata.assignmentHistory || []),
        {
          userId: userId,
          assignedAt: new Date(),
          assignedBy: 'manual'
        }
      ]
    };
    
    await this.save();
  };

  Conversation.prototype.incrementMessageCount = async function() {
    this.messageCount += 1;
    this.lastMessageAt = new Date();
    await this.save();
  };

  Conversation.prototype.incrementUnreadCount = async function() {
    this.unreadCount += 1;
    await this.save();
  };

  Conversation.prototype.markAsRead = async function() {
    if (this.unreadCount > 0) {
      this.unreadCount = 0;
      await this.save();
    }
  };

  Conversation.prototype.updateLastMessageTime = async function(isCustomer = true) {
    this.lastMessageAt = new Date();
    
    if (isCustomer) {
      this.lastCustomerMessageAt = new Date();
    } else {
      this.lastAgentMessageAt = new Date();
    }
    
    await this.save();
  };

  // Class methods
  Conversation.findByWhatsAppChat = async function(instanceId, chatId) {
    return await this.findOne({
      where: {
        whatsappInstanceId: instanceId,
        whatsappChatId: chatId
      },
      include: ['Contact']
    });
  };

  Conversation.findOrCreateByWhatsAppChat = async function(instanceId, chatId, contactId, additionalData = {}) {
    const [conversation, created] = await this.findOrCreate({
      where: {
        whatsappInstanceId: instanceId,
        whatsappChatId: chatId
      },
      defaults: {
        contactId: contactId,
        whatsappInstanceId: instanceId,
        whatsappChatId: chatId,
        firstMessageAt: new Date(),
        lastMessageAt: new Date(),
        ...additionalData
      }
    });

    return [conversation, created];
  };

  Conversation.getActiveConversations = async function(options = {}) {
    const {
      assignedToUserId,
      departmentId,
      priority,
      hasUnread = false,
      limit = 50,
      offset = 0
    } = options;

    const where = {
      status: 'active'
    };

    if (assignedToUserId) {
      where.assignedToUserId = assignedToUserId;
    }

    if (departmentId) {
      where.departmentId = departmentId;
    }

    if (priority) {
      where.priority = priority;
    }

    if (hasUnread) {
      where.unreadCount = {
        [sequelize.Sequelize.Op.gt]: 0
      };
    }

    return await this.findAndCountAll({
      where,
      include: ['Contact'],
      order: [
        ['priority', 'DESC'],
        ['lastMessageAt', 'DESC']
      ],
      limit,
      offset
    });
  };

  Conversation.getConversationStats = async function(options = {}) {
    const {
      assignedToUserId,
      departmentId,
      startDate,
      endDate
    } = options;

    const where = {};

    if (assignedToUserId) {
      where.assignedToUserId = assignedToUserId;
    }

    if (departmentId) {
      where.departmentId = departmentId;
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
      activeCount,
      closedCount,
      unreadCount,
      avgRating
    ] = await Promise.all([
      this.count({ where }),
      this.count({ where: { ...where, status: 'active' } }),
      this.count({ where: { ...where, status: 'closed' } }),
      this.count({ where: { ...where, unreadCount: { [sequelize.Sequelize.Op.gt]: 0 } } }),
      this.aggregate('rating', 'AVG', { where: { ...where, rating: { [sequelize.Sequelize.Op.not]: null } } })
    ]);

    return {
      total: totalCount,
      active: activeCount,
      closed: closedCount,
      unread: unreadCount,
      averageRating: avgRating ? parseFloat(avgRating).toFixed(2) : null
    };
  };

  return Conversation;
};