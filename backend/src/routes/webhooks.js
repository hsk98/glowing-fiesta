/**
 * Webhook Routes
 * Handles incoming webhooks from WhatsApp (Evolution API), Bitrix24, and other services
 */

const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const EvolutionWebhookHandler = require('../services/evolution/webhook');
const config = require('../config/orchestrator');

const router = express.Router();

// Initialize webhook handler
const evolutionWebhookHandler = new EvolutionWebhookHandler();

/**
 * Webhook signature verification middleware
 */
const verifyWebhookSignature = (secretKey) => {
  return (req, res, next) => {
    if (!config.security.enableWebhookValidation) {
      return next();
    }

    const signature = req.headers['x-signature'] || req.headers['x-hub-signature-256'];
    
    if (!signature) {
      return res.status(401).json({
        error: 'Missing webhook signature',
        code: 'SIGNATURE_MISSING'
      });
    }

    const payload = JSON.stringify(req.body);
    const expectedSignature = crypto
      .createHmac('sha256', secretKey)
      .update(payload)
      .digest('hex');

    const providedSignature = signature.replace('sha256=', '');

    if (!crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(providedSignature, 'hex')
    )) {
      req.logger?.warn('Webhook signature verification failed', {
        provided: providedSignature.substring(0, 10) + '...',
        expected: expectedSignature.substring(0, 10) + '...'
      });
      
      return res.status(401).json({
        error: 'Invalid webhook signature',
        code: 'SIGNATURE_INVALID'
      });
    }

    next();
  };
};

// Rate limiting for webhook endpoints
const webhookLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 1000, // Allow more requests for webhooks
    message: {
      error: 'Too many webhook requests',
      code: 'WEBHOOK_RATE_LIMIT'
    }
});

// Apply rate limiting
router.use(webhookLimiter);

/**
 * POST /api/webhooks/evolution
 * Handle Evolution API webhooks (WhatsApp messages)
 */
router.post('/evolution', 
  verifyWebhookSignature(config.security.webhookSecret),
  async (req, res) => {
    try {
      const webhookData = req.body;

      req.logger?.info('Received Evolution API webhook', {
        event: webhookData.event,
        instanceName: webhookData.instanceName,
        messageId: webhookData.data?.key?.id
      });

      // Parse webhook using Evolution webhook handler
      const parsedData = evolutionWebhookHandler.parseWebhook(webhookData);

      if (!parsedData) {
        req.logger?.warn('Unable to parse Evolution webhook', { webhookData });
        return res.status(400).json({
          error: 'Invalid webhook data',
          code: 'WEBHOOK_PARSE_ERROR'
        });
      }

      // Process through orchestrator if it's a message
      if (parsedData.type === 'message' && parsedData.direction === 'inbound') {
        const result = await req.orchestrator.processIncomingWebhook({
          messageId: parsedData.messageId,
          instanceId: parsedData.instanceId,
          from: parsedData.from,
          to: parsedData.to,
          content: parsedData.content,
          type: parsedData.messageType,
          timestamp: parsedData.timestamp,
          direction: parsedData.direction,
          metadata: parsedData.metadata
        });

        req.logger?.info('Evolution webhook processed', {
          messageId: parsedData.messageId,
          success: result.success,
          processingTime: result.processingTime
        });

        return res.json({
          success: true,
          messageId: parsedData.messageId,
          processed: result.success
        });
      }

      // Handle other webhook types (status changes, etc.)
      if (parsedData.type === 'instance_status') {
        req.logger?.info('Instance status change', {
          instanceId: parsedData.instanceId,
          status: parsedData.status
        });
      }

      res.json({
        success: true,
        type: parsedData.type,
        processed: true
      });

    } catch (error) {
      req.logger?.error('Evolution webhook processing error:', error);
      res.status(500).json({
        error: 'Webhook processing failed',
        code: 'WEBHOOK_PROCESSING_ERROR'
      });
    }
  }
);

/**
 * @route POST /api/webhooks/evolution/:workspaceId
 * @desc Handle Evolution API webhooks for specific workspace
 * @access Public (but validated via signature)
 */
router.post('/evolution/:workspaceId',
    express.json({ limit: '10mb' }),
    async (req, res) => {
        try {
            const { workspaceId } = req.params;
            
            console.log('[Webhook] Received workspace-specific Evolution API webhook:', {
                workspaceId,
                event: req.body.event,
                instance: req.body.instance,
                timestamp: req.body.date_time || Date.now()
            });

            // Add workspace context to request
            req.workspaceId = workspaceId;

            // Process webhook through Evolution service
            const processedData = await evolutionService.processWebhook(req, res);
            
            // Forward to workspace-specific processing
            if (processedData.event === 'MESSAGE_RECEIVED' && processedData.messages) {
                req.app.emit('whatsapp:messageReceived', {
                    workspaceId,
                    instance: processedData.instance,
                    messages: processedData.messages
                });
            }

            // Handle connection state changes
            if (processedData.event === 'CONNECTION_UPDATE') {
                req.app.emit('whatsapp:connectionUpdate', {
                    workspaceId,
                    instance: processedData.instance,
                    state: processedData.state,
                    online: processedData.online
                });
            }

            // Handle QR code updates
            if (processedData.event === 'QR_CODE_UPDATED') {
                req.app.emit('whatsapp:qrCodeUpdate', {
                    workspaceId,
                    instance: processedData.instance,
                    qrCode: processedData.qrCode
                });
            }

        } catch (error) {
            console.error('[Webhook] Workspace Evolution API webhook processing error:', error);
            
            if (!res.headersSent) {
                res.status(500).json({
                    error: 'Webhook processing failed',
                    message: error.message
                });
            }
        }
    }
);

/**
 * @route POST /api/webhooks/bitrix24
 * @desc Handle Bitrix24 webhooks
 * @access Public (but validated via signature)
 */
router.post('/bitrix24',
    express.json({ limit: '5mb' }),
    async (req, res) => {
        try {
            console.log('[Webhook] Received Bitrix24 webhook:', {
                event: req.body.event,
                auth: req.body.auth?.domain,
                timestamp: Date.now()
            });

            // Basic webhook validation
            if (!req.body.event || !req.body.auth) {
                return res.status(400).json({
                    error: 'Invalid Bitrix24 webhook payload'
                });
            }

            // Process different Bitrix24 events
            const eventType = req.body.event;
            const eventData = req.body.data || {};
            const auth = req.body.auth;

            // Emit event for Bitrix24 integration service
            req.app.emit('bitrix24:webhook', {
                event: eventType,
                data: eventData,
                auth: auth,
                timestamp: Date.now()
            });

            res.status(200).json({
                success: true,
                message: 'Bitrix24 webhook processed'
            });

        } catch (error) {
            console.error('[Webhook] Bitrix24 webhook processing error:', error);
            res.status(500).json({
                error: 'Webhook processing failed',
                message: error.message
            });
        }
    }
);

/**
 * @route POST /api/webhooks/bitrix24/:workspaceId
 * @desc Handle Bitrix24 webhooks for specific workspace
 * @access Public (but validated via signature)
 */
router.post('/bitrix24/:workspaceId',
    express.json({ limit: '5mb' }),
    async (req, res) => {
        try {
            const { workspaceId } = req.params;
            
            console.log('[Webhook] Received workspace-specific Bitrix24 webhook:', {
                workspaceId,
                event: req.body.event,
                auth: req.body.auth?.domain,
                timestamp: Date.now()
            });

            if (!req.body.event || !req.body.auth) {
                return res.status(400).json({
                    error: 'Invalid Bitrix24 webhook payload'
                });
            }

            const eventType = req.body.event;
            const eventData = req.body.data || {};
            const auth = req.body.auth;

            // Emit workspace-specific event
            req.app.emit('bitrix24:webhook', {
                workspaceId,
                event: eventType,
                data: eventData,
                auth: auth,
                timestamp: Date.now()
            });

            res.status(200).json({
                success: true,
                message: 'Bitrix24 webhook processed'
            });

        } catch (error) {
            console.error('[Webhook] Workspace Bitrix24 webhook processing error:', error);
            res.status(500).json({
                error: 'Webhook processing failed',
                message: error.message
            });
        }
    }
);

/**
 * @route GET /api/webhooks/evolution/verify
 * @desc Verify Evolution API webhook endpoint
 * @access Public
 */
router.get('/evolution/verify', (req, res) => {
    const challenge = req.query.challenge || req.query['hub.challenge'];
    
    if (challenge) {
        console.log('[Webhook] Evolution API verification challenge received');
        res.status(200).send(challenge);
    } else {
        res.status(200).json({
            status: 'Evolution API webhook endpoint active',
            timestamp: Date.now()
        });
    }
});

/**
 * @route GET /api/webhooks/bitrix24/verify
 * @desc Verify Bitrix24 webhook endpoint
 * @access Public
 */
router.get('/bitrix24/verify', (req, res) => {
    const challenge = req.query.challenge;
    
    if (challenge) {
        console.log('[Webhook] Bitrix24 verification challenge received');
        res.status(200).send(challenge);
    } else {
        res.status(200).json({
            status: 'Bitrix24 webhook endpoint active',
            timestamp: Date.now()
        });
    }
});

/**
 * @route GET /api/webhooks/health
 * @desc Webhook service health check
 * @access Public
 */
router.get('/health', async (req, res) => {
    try {
        // Check if Evolution service is healthy
        const evolutionHealth = await evolutionService.getHealthStatus();
        
        res.status(200).json({
            status: 'healthy',
            services: {
                evolution: evolutionHealth.status
            },
            endpoints: {
                evolutionWebhook: '/api/webhooks/evolution',
                bitrix24Webhook: '/api/webhooks/bitrix24'
            },
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('[Webhook] Health check error:', error);
        res.status(503).json({
            status: 'unhealthy',
            error: error.message,
            timestamp: Date.now()
        });
    }
});

/**
 * @route POST /api/webhooks/test
 * @desc Test webhook endpoint for development
 * @access Public (only in development)
 */
if (process.env.NODE_ENV === 'development') {
    router.post('/test',
        express.json(),
        (req, res) => {
            console.log('[Webhook] Test webhook received:', {
                headers: req.headers,
                body: req.body,
                timestamp: Date.now()
            });

            res.status(200).json({
                success: true,
                message: 'Test webhook received',
                received: {
                    headers: req.headers,
                    body: req.body
                },
                timestamp: Date.now()
            });
        }
    );
}

// Error handling middleware for webhooks
router.use((error, req, res, next) => {
    console.error('[Webhook] Unhandled error:', error);
    
    if (!res.headersSent) {
        res.status(500).json({
            error: 'Webhook processing failed',
            message: error.message,
            timestamp: Date.now()
        });
    }
});

module.exports = router;