/**
 * Evolution API Routes
 * Express routes for Evolution API WhatsApp integration
 */

const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const rateLimit = require('express-rate-limit');
const { EvolutionAPIService } = require('../services/evolution');
const { requireAuth, requireWorkspaceAccess } = require('../middleware/auth');

const router = express.Router();

// Initialize Evolution API service
const evolutionService = new EvolutionAPIService();

// Rate limiting for API endpoints
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // limit each IP to 1000 requests per windowMs
    message: 'Too many requests from this IP, please try again later.'
});

// Apply rate limiting to all routes
router.use(apiLimiter);

// Validation middleware
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            error: 'Validation failed',
            details: errors.array()
        });
    }
    next();
};

// Phone number validation
const phoneValidator = body('phone')
    .matches(/^\+\d{1,15}$/)
    .withMessage('Phone number must be in E.164 format (+1234567890)');

// Instance name validation
const instanceNameValidator = param('instanceName')
    .isLength({ min: 1, max: 50 })
    .matches(/^[a-zA-Z0-9_-]+$/)
    .withMessage('Instance name must be alphanumeric with hyphens and underscores only');

/**
 * @route POST /api/evolution/instances
 * @desc Create a new WhatsApp instance
 * @access Private
 */
router.post('/instances',
    requireAuth,
    [
        body('instanceName')
            .isLength({ min: 1, max: 50 })
            .matches(/^[a-zA-Z0-9_-]+$/)
            .withMessage('Instance name must be alphanumeric with hyphens and underscores only'),
        body('workspaceId').isUUID().withMessage('Workspace ID must be a valid UUID'),
        body('settings').optional().isObject().withMessage('Settings must be an object')
    ],
    handleValidationErrors,
    requireWorkspaceAccess('admin'),
    async (req, res) => {
        try {
            const { instanceName, workspaceId, settings = {} } = req.body;

            // Create instance with workspace-specific webhook URL
            const webhookUrl = `${process.env.WEBHOOK_BASE_URL}/api/webhooks/evolution/${workspaceId}`;
            
            const result = await evolutionService.createInstance(instanceName, {
                ...settings,
                webhookUrl,
                workspaceId
            });

            res.status(201).json({
                success: true,
                message: 'Instance created successfully',
                data: result
            });
        } catch (error) {
            console.error('Create instance error:', error);
            res.status(500).json({
                error: 'Failed to create instance',
                message: error.message
            });
        }
    }
);

/**
 * @route GET /api/evolution/instances
 * @desc Get all instances for user's workspaces
 * @access Private
 */
router.get('/instances',
    requireAuth,
    async (req, res) => {
        try {
            const instances = evolutionService.getAllInstanceStatuses();
            
            // Filter instances by user's workspace access
            // This would require database integration to check workspace permissions
            
            res.json({
                success: true,
                data: instances
            });
        } catch (error) {
            console.error('Get instances error:', error);
            res.status(500).json({
                error: 'Failed to get instances',
                message: error.message
            });
        }
    }
);

/**
 * @route GET /api/evolution/instances/:instanceName
 * @desc Get specific instance status
 * @access Private
 */
router.get('/instances/:instanceName',
    requireAuth,
    instanceNameValidator,
    handleValidationErrors,
    async (req, res) => {
        try {
            const { instanceName } = req.params;
            const instance = evolutionService.getInstanceStatus(instanceName);
            
            if (!instance) {
                return res.status(404).json({
                    error: 'Instance not found'
                });
            }

            res.json({
                success: true,
                data: instance
            });
        } catch (error) {
            console.error('Get instance error:', error);
            res.status(500).json({
                error: 'Failed to get instance status',
                message: error.message
            });
        }
    }
);

/**
 * @route POST /api/evolution/instances/:instanceName/connect
 * @desc Connect an instance
 * @access Private
 */
router.post('/instances/:instanceName/connect',
    requireAuth,
    instanceNameValidator,
    handleValidationErrors,
    requireWorkspaceAccess('member'),
    async (req, res) => {
        try {
            const { instanceName } = req.params;
            const result = await evolutionService.connectInstance(instanceName);

            res.json({
                success: true,
                message: 'Instance connection initiated',
                data: result
            });
        } catch (error) {
            console.error('Connect instance error:', error);
            res.status(500).json({
                error: 'Failed to connect instance',
                message: error.message
            });
        }
    }
);

/**
 * @route POST /api/evolution/instances/:instanceName/disconnect
 * @desc Disconnect an instance
 * @access Private
 */
router.post('/instances/:instanceName/disconnect',
    requireAuth,
    instanceNameValidator,
    handleValidationErrors,
    requireWorkspaceAccess('member'),
    async (req, res) => {
        try {
            const { instanceName } = req.params;
            const result = await evolutionService.disconnectInstance(instanceName);

            res.json({
                success: true,
                message: 'Instance disconnected',
                data: { disconnected: result }
            });
        } catch (error) {
            console.error('Disconnect instance error:', error);
            res.status(500).json({
                error: 'Failed to disconnect instance',
                message: error.message
            });
        }
    }
);

/**
 * @route DELETE /api/evolution/instances/:instanceName
 * @desc Delete an instance
 * @access Private
 */
router.delete('/instances/:instanceName',
    requireAuth,
    instanceNameValidator,
    handleValidationErrors,
    requireWorkspaceAccess('admin'),
    async (req, res) => {
        try {
            const { instanceName } = req.params;
            const result = await evolutionService.deleteInstance(instanceName);

            res.json({
                success: true,
                message: 'Instance deleted successfully',
                data: { deleted: result }
            });
        } catch (error) {
            console.error('Delete instance error:', error);
            res.status(500).json({
                error: 'Failed to delete instance',
                message: error.message
            });
        }
    }
);

/**
 * @route GET /api/evolution/instances/:instanceName/qrcode
 * @desc Get QR code for instance connection
 * @access Private
 */
router.get('/instances/:instanceName/qrcode',
    requireAuth,
    instanceNameValidator,
    handleValidationErrors,
    requireWorkspaceAccess('member'),
    async (req, res) => {
        try {
            const { instanceName } = req.params;
            const qrData = await evolutionService.getQRCode(instanceName);

            res.json({
                success: true,
                data: qrData
            });
        } catch (error) {
            console.error('Get QR code error:', error);
            res.status(500).json({
                error: 'Failed to get QR code',
                message: error.message
            });
        }
    }
);

/**
 * @route POST /api/evolution/instances/:instanceName/messages
 * @desc Send a message via instance
 * @access Private
 */
router.post('/instances/:instanceName/messages',
    requireAuth,
    [
        instanceNameValidator,
        phoneValidator,
        body('message').notEmpty().withMessage('Message is required'),
        body('type').optional().isIn(['text', 'media']).withMessage('Type must be text or media')
    ],
    handleValidationErrors,
    requireWorkspaceAccess('member'),
    async (req, res) => {
        try {
            const { instanceName } = req.params;
            const { phone, message, type = 'text', mediaData, options = {} } = req.body;

            let result;
            if (type === 'media' && mediaData) {
                result = await evolutionService.sendMediaMessage(instanceName, phone, mediaData);
            } else {
                result = await evolutionService.sendMessage(instanceName, phone, message, options);
            }

            res.json({
                success: true,
                message: 'Message sent successfully',
                data: result
            });
        } catch (error) {
            console.error('Send message error:', error);
            res.status(500).json({
                error: 'Failed to send message',
                message: error.message
            });
        }
    }
);

/**
 * @route GET /api/evolution/health
 * @desc Get service health status
 * @access Public (for monitoring)
 */
router.get('/health', async (req, res) => {
    try {
        const health = await evolutionService.getHealthStatus();
        const statusCode = health.status === 'healthy' ? 200 : 503;
        
        res.status(statusCode).json(health);
    } catch (error) {
        console.error('Health check error:', error);
        res.status(503).json({
            status: 'unhealthy',
            error: error.message,
            timestamp: Date.now()
        });
    }
});

/**
 * @route GET /api/evolution/metrics
 * @desc Get service metrics
 * @access Private
 */
router.get('/metrics',
    requireAuth,
    async (req, res) => {
        try {
            const metrics = evolutionService.getMetrics();
            res.json({
                success: true,
                data: metrics
            });
        } catch (error) {
            console.error('Get metrics error:', error);
            res.status(500).json({
                error: 'Failed to get metrics',
                message: error.message
            });
        }
    }
);

// Initialize service on startup
evolutionService.initialize().catch(error => {
    console.error('Failed to initialize Evolution API service:', error);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
    console.log('Shutting down Evolution API service...');
    try {
        await evolutionService.shutdown();
        console.log('Evolution API service stopped gracefully');
    } catch (error) {
        console.error('Error during Evolution API service shutdown:', error);
    }
});

module.exports = router;