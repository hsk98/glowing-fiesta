/**
 * Conversation Routes
 * Handles conversation management, message retrieval, and conversation operations
 */

const express = require('express');
const { param, query, body, validationResult } = require('express-validator');
const { Op } = require('sequelize');

const db = require('../models');
const { Contact, Conversation, Message } = db;

const router = express.Router();

/**
 * Validation middleware
 */
const validateConversationId = [
  param('conversationId')
    .isUUID()
    .withMessage('Valid conversation ID is required')
];

const validateContactId = [
  param('contactId')
    .isUUID()
    .withMessage('Valid contact ID is required')
];

const validateSendMessage = [
  body('content')
    .isLength({ min: 1, max: 4096 })
    .withMessage('Message content is required (1-4096 characters)'),
  body('type')
    .optional()
    .isIn(['text', 'image', 'audio', 'video', 'document'])
    .withMessage('Type must be text, image, audio, video, or document'),
  body('instanceId')
    .isLength({ min: 1, max: 100 })
    .withMessage('Instance ID is required')
];

/**
 * Handle validation errors
 */
function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: errors.array()
    });
  }
  next();
}

/**
 * GET /api/conversations
 * Get all conversations with pagination and filtering
 */
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      search,
      instanceId,
      sortBy = 'updatedAt',
      sortOrder = 'DESC'
    } = req.query;

    req.logger.info('Getting conversations', {
      page,
      limit,
      status,
      search,
      instanceId,
      userId: req.user.id
    });

    // Build where clause
    const whereClause = {};
    if (status) {
      whereClause.status = status;
    }
    if (instanceId) {
      whereClause.whatsappInstanceId = instanceId;
    }

    // Build include for contact search
    const includeClause = [
      {
        model: Contact,
        as: 'contact',
        required: true,
        ...(search && {
          where: {
            [Op.or]: [
              { name: { [Op.like]: `%${search}%` } },
              { phone: { [Op.like]: `%${search}%` } },
              { email: { [Op.like]: `%${search}%` } }
            ]
          }
        })
      }
    ];

    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { count, rows: conversations } = await Conversation.findAndCountAll({
      where: whereClause,
      include: includeClause,
      limit: parseInt(limit),
      offset: offset,
      order: [[sortBy, sortOrder.toUpperCase()]],
      distinct: true
    });

    // Get latest message for each conversation
    const conversationsWithLastMessage = await Promise.all(
      conversations.map(async (conversation) => {
        const lastMessage = await Message.findOne({
          where: { conversationId: conversation.id },
          order: [['createdAt', 'DESC']],
          attributes: ['id', 'content', 'type', 'direction', 'createdAt', 'status']
        });

        return {
          ...conversation.toJSON(),
          lastMessage: lastMessage ? lastMessage.toJSON() : null
        };
      })
    );

    res.json({
      conversations: conversationsWithLastMessage,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalConversations: count,
        limit: parseInt(limit)
      }
    });

  } catch (error) {
    req.logger.error('Get conversations error:', error);
    res.status(500).json({
      error: 'Failed to get conversations',
      code: 'GET_CONVERSATIONS_ERROR'
    });
  }
});

/**
 * GET /api/conversations/:conversationId
 * Get specific conversation details
 */
router.get('/:conversationId', validateConversationId, handleValidationErrors, async (req, res) => {
  try {
    const { conversationId } = req.params;

    req.logger.info('Getting conversation details', {
      conversationId,
      userId: req.user.id
    });

    const conversation = await Conversation.findByPk(conversationId, {
      include: [
        {
          model: Contact,
          as: 'contact'
        }
      ]
    });

    if (!conversation) {
      return res.status(404).json({
        error: 'Conversation not found',
        code: 'CONVERSATION_NOT_FOUND'
      });
    }

    res.json({
      conversation: conversation.toJSON()
    });

  } catch (error) {
    req.logger.error('Get conversation details error:', error);
    res.status(500).json({
      error: 'Failed to get conversation details',
      code: 'GET_CONVERSATION_ERROR'
    });
  }
});

/**
 * GET /api/conversations/:conversationId/messages
 * Get messages for a conversation
 */
router.get('/:conversationId/messages', validateConversationId, handleValidationErrors, async (req, res) => {
  try {
    const { conversationId } = req.params;
    const {
      page = 1,
      limit = 50,
      before,
      after,
      type,
      direction
    } = req.query;

    req.logger.info('Getting conversation messages', {
      conversationId,
      page,
      limit,
      before,
      after,
      type,
      direction,
      userId: req.user.id
    });

    // Verify conversation exists
    const conversation = await Conversation.findByPk(conversationId);
    if (!conversation) {
      return res.status(404).json({
        error: 'Conversation not found',
        code: 'CONVERSATION_NOT_FOUND'
      });
    }

    // Build where clause
    const whereClause = { conversationId };
    
    if (type) {
      whereClause.type = type;
    }
    if (direction) {
      whereClause.direction = direction;
    }
    if (before) {
      whereClause.createdAt = { [Op.lt]: new Date(before) };
    }
    if (after) {
      whereClause.createdAt = { [Op.gt]: new Date(after) };
    }

    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { count, rows: messages } = await Message.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: Contact,
          as: 'contact',
          attributes: ['id', 'name', 'phone']
        },
        {
          model: Message,
          as: 'quotedMessage',
          required: false,
          attributes: ['id', 'content', 'type', 'createdAt']
        }
      ],
      limit: parseInt(limit),
      offset: offset,
      order: [['createdAt', 'DESC']]
    });

    // Mark messages as read if they're inbound
    if (messages.length > 0) {
      const inboundMessageIds = messages
        .filter(msg => msg.direction === 'inbound' && msg.status !== 'read')
        .map(msg => msg.id);

      if (inboundMessageIds.length > 0) {
        await Message.update(
          { status: 'read', readAt: new Date() },
          { where: { id: inboundMessageIds } }
        );

        // Update conversation unread count
        await conversation.updateUnreadCount();
      }
    }

    res.json({
      messages: messages.map(msg => msg.toJSON()),
      conversation: {
        id: conversation.id,
        status: conversation.status,
        messageCount: conversation.messageCount,
        unreadCount: conversation.unreadCount
      },
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalMessages: count,
        limit: parseInt(limit)
      }
    });

  } catch (error) {
    req.logger.error('Get conversation messages error:', error);
    res.status(500).json({
      error: 'Failed to get conversation messages',
      code: 'GET_MESSAGES_ERROR'
    });
  }
});

/**
 * POST /api/conversations/:conversationId/messages
 * Send message in conversation
 */
router.post('/:conversationId/messages',
  validateConversationId.concat(validateSendMessage),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { conversationId } = req.params;
      const { content, type = 'text', instanceId, mediaUrl, filename, quotedMessageId } = req.body;

      req.logger.info('Sending message in conversation', {
        conversationId,
        type,
        instanceId,
        contentLength: content.length,
        userId: req.user.id
      });

      // Verify conversation exists
      const conversation = await Conversation.findByPk(conversationId, {
        include: [{ model: Contact, as: 'contact' }]
      });

      if (!conversation) {
        return res.status(404).json({
          error: 'Conversation not found',
          code: 'CONVERSATION_NOT_FOUND'
        });
      }

      // Send through orchestrator
      const result = await req.orchestrator.sendOutgoingMessage({
        instanceId: instanceId || conversation.whatsappInstanceId,
        to: conversation.contact.phone,
        content,
        type,
        sentByUserId: req.user.id,
        sentByUserName: req.user.getFullName(),
        conversationId,
        ...(mediaUrl && { mediaUrl }),
        ...(filename && { filename }),
        ...(quotedMessageId && { quotedMessageId })
      });

      if (!result.success) {
        return res.status(400).json({
          error: result.error || 'Failed to send message',
          code: 'SEND_MESSAGE_FAILED'
        });
      }

      req.logger.info('Message sent successfully in conversation', {
        conversationId,
        messageId: result.messageId,
        userId: req.user.id
      });

      res.json({
        message: 'Message sent successfully',
        messageId: result.messageId,
        conversationId,
        status: result.status
      });

    } catch (error) {
      req.logger.error('Send conversation message error:', error);
      res.status(500).json({
        error: 'Failed to send message',
        code: 'SEND_MESSAGE_ERROR'
      });
    }
  }
);

/**
 * PATCH /api/conversations/:conversationId/status
 * Update conversation status
 */
router.patch('/:conversationId/status',
  validateConversationId,
  body('status').isIn(['active', 'closed', 'archived']).withMessage('Status must be active, closed, or archived'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { conversationId } = req.params;
      const { status } = req.body;

      req.logger.info('Updating conversation status', {
        conversationId,
        status,
        userId: req.user.id
      });

      const conversation = await Conversation.findByPk(conversationId);
      if (!conversation) {
        return res.status(404).json({
          error: 'Conversation not found',
          code: 'CONVERSATION_NOT_FOUND'
        });
      }

      await conversation.update({ status });

      req.logger.info('Conversation status updated successfully', {
        conversationId,
        oldStatus: conversation.status,
        newStatus: status,
        userId: req.user.id
      });

      res.json({
        message: 'Conversation status updated successfully',
        conversation: conversation.toJSON()
      });

    } catch (error) {
      req.logger.error('Update conversation status error:', error);
      res.status(500).json({
        error: 'Failed to update conversation status',
        code: 'UPDATE_STATUS_ERROR'
      });
    }
  }
);

/**
 * GET /api/conversations/contact/:contactId
 * Get conversations for a specific contact
 */
router.get('/contact/:contactId', validateContactId, handleValidationErrors, async (req, res) => {
  try {
    const { contactId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    req.logger.info('Getting conversations for contact', {
      contactId,
      page,
      limit,
      userId: req.user.id
    });

    // Verify contact exists
    const contact = await Contact.findByPk(contactId);
    if (!contact) {
      return res.status(404).json({
        error: 'Contact not found',
        code: 'CONTACT_NOT_FOUND'
      });
    }

    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { count, rows: conversations } = await Conversation.findAndCountAll({
      where: { contactId },
      include: [
        {
          model: Contact,
          as: 'contact'
        }
      ],
      limit: parseInt(limit),
      offset: offset,
      order: [['updatedAt', 'DESC']]
    });

    res.json({
      conversations: conversations.map(conv => conv.toJSON()),
      contact: contact.toJSON(),
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalConversations: count,
        limit: parseInt(limit)
      }
    });

  } catch (error) {
    req.logger.error('Get contact conversations error:', error);
    res.status(500).json({
      error: 'Failed to get contact conversations',
      code: 'GET_CONTACT_CONVERSATIONS_ERROR'
    });
  }
});

/**
 * POST /api/conversations/search
 * Search conversations by content
 */
router.post('/search',
  body('query').isLength({ min: 1, max: 255 }).withMessage('Search query is required (1-255 characters)'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { query, page = 1, limit = 20, dateFrom, dateTo } = req.body;

      req.logger.info('Searching conversations', {
        query,
        page,
        limit,
        dateFrom,
        dateTo,
        userId: req.user.id
      });

      // Build where clause for messages
      const messageWhere = {
        content: { [Op.like]: `%${query}%` }
      };

      if (dateFrom) {
        messageWhere.createdAt = { [Op.gte]: new Date(dateFrom) };
      }
      if (dateTo) {
        messageWhere.createdAt = {
          ...messageWhere.createdAt,
          [Op.lte]: new Date(dateTo)
        };
      }

      const offset = (parseInt(page) - 1) * parseInt(limit);

      // Find messages matching search query
      const { count, rows: messages } = await Message.findAndCountAll({
        where: messageWhere,
        include: [
          {
            model: Conversation,
            as: 'conversation',
            include: [
              {
                model: Contact,
                as: 'contact'
              }
            ]
          }
        ],
        limit: parseInt(limit),
        offset: offset,
        order: [['createdAt', 'DESC']]
      });

      res.json({
        results: messages.map(msg => ({
          message: {
            id: msg.id,
            content: msg.content,
            type: msg.type,
            direction: msg.direction,
            createdAt: msg.createdAt
          },
          conversation: msg.conversation.toJSON()
        })),
        searchQuery: query,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / parseInt(limit)),
          totalResults: count,
          limit: parseInt(limit)
        }
      });

    } catch (error) {
      req.logger.error('Search conversations error:', error);
      res.status(500).json({
        error: 'Failed to search conversations',
        code: 'SEARCH_ERROR'
      });
    }
  }
);

/**
 * GET /api/conversations/stats
 * Get conversation statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const { timeframe = '7d' } = req.query;

    req.logger.info('Getting conversation statistics', {
      timeframe,
      userId: req.user.id
    });

    // Calculate date range
    const now = new Date();
    const timeframeDays = {
      '1d': 1,
      '7d': 7,
      '30d': 30,
      '90d': 90
    };
    
    const days = timeframeDays[timeframe] || 7;
    const fromDate = new Date(now.getTime() - (days * 24 * 60 * 60 * 1000));

    // Get conversation statistics
    const [
      totalConversations,
      activeConversations,
      totalMessages,
      unreadMessages,
      recentConversations
    ] = await Promise.all([
      Conversation.count(),
      Conversation.count({ where: { status: 'active' } }),
      Message.count({ where: { createdAt: { [Op.gte]: fromDate } } }),
      Message.count({ 
        where: { 
          direction: 'inbound',
          status: { [Op.ne]: 'read' }
        }
      }),
      Conversation.count({ where: { createdAt: { [Op.gte]: fromDate } } })
    ]);

    // Get message distribution by type
    const messagesByType = await Message.findAll({
      where: { createdAt: { [Op.gte]: fromDate } },
      attributes: [
        'type',
        [db.sequelize.fn('COUNT', db.sequelize.col('id')), 'count']
      ],
      group: ['type']
    });

    res.json({
      timeframe,
      period: `${days} days`,
      statistics: {
        conversations: {
          total: totalConversations,
          active: activeConversations,
          recent: recentConversations
        },
        messages: {
          total: totalMessages,
          unread: unreadMessages,
          byType: messagesByType.map(item => ({
            type: item.type,
            count: parseInt(item.dataValues.count)
          }))
        }
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    req.logger.error('Get conversation statistics error:', error);
    res.status(500).json({
      error: 'Failed to get conversation statistics',
      code: 'STATS_ERROR'
    });
  }
});

module.exports = router;