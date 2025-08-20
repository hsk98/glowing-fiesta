/**
 * WhatsApp Routes
 * Handles WhatsApp instance management, QR codes, message sending, and status checks
 */

const express = require('express');
const { body, param, query, validationResult } = require('express-validator');

const EvolutionAPIClient = require('../services/evolution/client');
const EvolutionConnectionManager = require('../services/evolution/manager');
const config = require('../config/orchestrator');

const router = express.Router();

// Initialize Evolution API client
const evolutionClient = new EvolutionAPIClient({
  baseURL: process.env.EVOLUTION_API_URL || 'http://localhost:8080',
  apiKey: process.env.EVOLUTION_API_KEY
});

// Initialize connection manager
const connectionManager = new EvolutionConnectionManager({
  client: evolutionClient
});

/**
 * Validation middleware
 */
const validateInstanceName = [
  param('instanceName')
    .isLength({ min: 1, max: 50 })
    .matches(/^[a-zA-Z0-9_-]+$/)
    .withMessage('Instance name must be 1-50 characters, alphanumeric with - and _')
];

const validateSendMessage = [
  body('to')
    .isMobilePhone()
    .withMessage('Valid phone number is required'),
  body('message')
    .isLength({ min: 1, max: 4096 })
    .withMessage('Message must be 1-4096 characters'),
  body('type')
    .optional()
    .isIn(['text', 'image', 'audio', 'video', 'document'])
    .withMessage('Type must be text, image, audio, video, or document')
];

const validateCreateInstance = [
  body('instanceName')
    .isLength({ min: 1, max: 50 })
    .matches(/^[a-zA-Z0-9_-]+$/)
    .withMessage('Instance name must be 1-50 characters, alphanumeric with - and _'),
  body('webhookUrl')
    .optional()
    .isURL()
    .withMessage('Webhook URL must be valid'),
  body('qrcode')
    .optional()
    .isBoolean()
    .withMessage('QR code must be boolean')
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
 * POST /api/whatsapp/instances
 * Create a new WhatsApp instance
 */
router.post('/instances', validateCreateInstance, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName, webhookUrl, qrcode = true } = req.body;

    req.logger.info('Creating WhatsApp instance', {
      instanceName,
      webhookUrl,
      userId: req.user.id
    });

    // Create instance
    const result = await evolutionClient.createInstance(instanceName, {
      webhook: webhookUrl || process.env.EVOLUTION_WEBHOOK_URL,
      qrcode
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to create instance',
        code: 'INSTANCE_CREATION_FAILED'
      });
    }

    req.logger.info('WhatsApp instance created successfully', {
      instanceName,
      instanceId: result.instance?.id,
      userId: req.user.id
    });

    res.status(201).json({
      message: 'Instance created successfully',
      instance: result.instance
    });

  } catch (error) {
    req.logger.error('WhatsApp instance creation error:', error);
    res.status(500).json({
      error: 'Failed to create instance',
      code: 'INSTANCE_CREATION_ERROR'
    });
  }
});

/**
 * GET /api/whatsapp/instances
 * Get all WhatsApp instances
 */
router.get('/instances', async (req, res) => {
  try {
    req.logger.info('Getting WhatsApp instances', { userId: req.user.id });

    const instances = await connectionManager.getAllInstances();

    res.json({
      instances: instances || []
    });

  } catch (error) {
    req.logger.error('Get WhatsApp instances error:', error);
    res.status(500).json({
      error: 'Failed to get instances',
      code: 'GET_INSTANCES_ERROR'
    });
  }
});

/**
 * GET /api/whatsapp/instances/:instanceName/status
 * Get instance connection status
 */
router.get('/instances/:instanceName/status', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;

    req.logger.info('Getting instance status', {
      instanceName,
      userId: req.user.id
    });

    const status = await evolutionClient.getConnectionStatus(instanceName);

    if (!status.success) {
      return res.status(404).json({
        error: status.error || 'Instance not found',
        code: 'INSTANCE_NOT_FOUND'
      });
    }

    res.json({
      instanceName,
      status: status.connectionStatus
    });

  } catch (error) {
    req.logger.error('Get instance status error:', error);
    res.status(500).json({
      error: 'Failed to get instance status',
      code: 'STATUS_ERROR'
    });
  }
});

/**
 * GET /api/whatsapp/instances/:instanceName/qr
 * Get QR code for instance connection
 */
router.get('/instances/:instanceName/qr', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;

    req.logger.info('Getting QR code', {
      instanceName,
      userId: req.user.id
    });

    const qrResult = await evolutionClient.getQRCode(instanceName);

    if (!qrResult.success) {
      return res.status(400).json({
        error: qrResult.error || 'Failed to get QR code',
        code: 'QR_CODE_ERROR'
      });
    }

    res.json({
      instanceName,
      qrCode: qrResult.qrCode,
      status: qrResult.status
    });

  } catch (error) {
    req.logger.error('Get QR code error:', error);
    res.status(500).json({
      error: 'Failed to get QR code',
      code: 'QR_CODE_ERROR'
    });
  }
});

/**
 * POST /api/whatsapp/instances/:instanceName/connect
 * Connect instance to WhatsApp
 */
router.post('/instances/:instanceName/connect', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;

    req.logger.info('Connecting WhatsApp instance', {
      instanceName,
      userId: req.user.id
    });

    const result = await evolutionClient.connectBaileys(instanceName);

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to connect instance',
        code: 'CONNECTION_FAILED'
      });
    }

    // Add to connection manager
    await connectionManager.addInstance(instanceName);

    req.logger.info('WhatsApp instance connected successfully', {
      instanceName,
      userId: req.user.id
    });

    res.json({
      message: 'Instance connected successfully',
      instanceName,
      status: result.connectionStatus
    });

  } catch (error) {
    req.logger.error('WhatsApp connection error:', error);
    res.status(500).json({
      error: 'Failed to connect instance',
      code: 'CONNECTION_ERROR'
    });
  }
});

/**
 * DELETE /api/whatsapp/instances/:instanceName
 * Delete WhatsApp instance
 */
router.delete('/instances/:instanceName', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;

    req.logger.info('Deleting WhatsApp instance', {
      instanceName,
      userId: req.user.id
    });

    // Remove from connection manager first
    await connectionManager.removeInstance(instanceName);

    const result = await evolutionClient.deleteInstance(instanceName);

    if (!result.success) {
      req.logger.warn('Failed to delete instance from Evolution API', {
        instanceName,
        error: result.error
      });
    }

    req.logger.info('WhatsApp instance deleted successfully', {
      instanceName,
      userId: req.user.id
    });

    res.json({
      message: 'Instance deleted successfully',
      instanceName
    });

  } catch (error) {
    req.logger.error('Delete WhatsApp instance error:', error);
    res.status(500).json({
      error: 'Failed to delete instance',
      code: 'DELETE_INSTANCE_ERROR'
    });
  }
});

/**
 * POST /api/whatsapp/instances/:instanceName/send
 * Send message through WhatsApp instance
 */
router.post('/instances/:instanceName/send', 
  validateInstanceName.concat(validateSendMessage), 
  handleValidationErrors, 
  async (req, res) => {
    try {
      const { instanceName } = req.params;
      const { to, message, type = 'text', mediaUrl, filename } = req.body;

      req.logger.info('Sending WhatsApp message', {
        instanceName,
        to,
        type,
        messageLength: message.length,
        userId: req.user.id
      });

      // Prepare message data
      const messageData = {
        to,
        message,
        type,
        ...(mediaUrl && { mediaUrl }),
        ...(filename && { filename })
      };

      // Send through orchestrator for proper handling
      const result = await req.orchestrator.sendOutgoingMessage({
        instanceId: instanceName,
        to,
        content: message,
        type,
        sentByUserId: req.user.id,
        sentByUserName: req.user.getFullName(),
        ...(mediaUrl && { mediaUrl }),
        ...(filename && { filename })
      });

      if (!result.success) {
        return res.status(400).json({
          error: result.error || 'Failed to send message',
          code: 'MESSAGE_SEND_FAILED'
        });
      }

      req.logger.info('WhatsApp message sent successfully', {
        instanceName,
        to,
        messageId: result.messageId,
        userId: req.user.id
      });

      res.json({
        message: 'Message sent successfully',
        messageId: result.messageId,
        status: result.status
      });

    } catch (error) {
      req.logger.error('Send WhatsApp message error:', error);
      res.status(500).json({
        error: 'Failed to send message',
        code: 'SEND_MESSAGE_ERROR'
      });
    }
  }
);

/**
 * GET /api/whatsapp/instances/:instanceName/chats
 * Get chats for instance
 */
router.get('/instances/:instanceName/chats', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;
    const { page = 1, limit = 20 } = req.query;

    req.logger.info('Getting WhatsApp chats', {
      instanceName,
      page,
      limit,
      userId: req.user.id
    });

    // Get chats through Evolution API
    const chatsResult = await evolutionClient.getChats(instanceName, {
      page: parseInt(page),
      limit: parseInt(limit)
    });

    if (!chatsResult.success) {
      return res.status(400).json({
        error: chatsResult.error || 'Failed to get chats',
        code: 'GET_CHATS_FAILED'
      });
    }

    res.json({
      instanceName,
      chats: chatsResult.chats || [],
      pagination: {
        currentPage: parseInt(page),
        limit: parseInt(limit)
      }
    });

  } catch (error) {
    req.logger.error('Get WhatsApp chats error:', error);
    res.status(500).json({
      error: 'Failed to get chats',
      code: 'GET_CHATS_ERROR'
    });
  }
});

/**
 * GET /api/whatsapp/instances/:instanceName/profile
 * Get WhatsApp profile information
 */
router.get('/instances/:instanceName/profile', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;

    req.logger.info('Getting WhatsApp profile', {
      instanceName,
      userId: req.user.id
    });

    const profileResult = await evolutionClient.getProfile(instanceName);

    if (!profileResult.success) {
      return res.status(400).json({
        error: profileResult.error || 'Failed to get profile',
        code: 'GET_PROFILE_FAILED'
      });
    }

    res.json({
      instanceName,
      profile: profileResult.profile
    });

  } catch (error) {
    req.logger.error('Get WhatsApp profile error:', error);
    res.status(500).json({
      error: 'Failed to get profile',
      code: 'GET_PROFILE_ERROR'
    });
  }
});

/**
 * POST /api/whatsapp/instances/:instanceName/restart
 * Restart WhatsApp instance
 */
router.post('/instances/:instanceName/restart', validateInstanceName, handleValidationErrors, async (req, res) => {
  try {
    const { instanceName } = req.params;

    req.logger.info('Restarting WhatsApp instance', {
      instanceName,
      userId: req.user.id
    });

    // Restart through connection manager
    const result = await connectionManager.restartInstance(instanceName);

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to restart instance',
        code: 'RESTART_FAILED'
      });
    }

    req.logger.info('WhatsApp instance restarted successfully', {
      instanceName,
      userId: req.user.id
    });

    res.json({
      message: 'Instance restarted successfully',
      instanceName,
      status: result.status
    });

  } catch (error) {
    req.logger.error('Restart WhatsApp instance error:', error);
    res.status(500).json({
      error: 'Failed to restart instance',
      code: 'RESTART_ERROR'
    });
  }
});

module.exports = router;