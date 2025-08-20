/**
 * Express.js API Server for WhatsApp-Bitrix24 Integration
 * Main server file with authentication and route setup
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

// Local imports
const config = require('./config/orchestrator');
const { createLogger } = require('./utils/Logger');
const { ErrorHandler } = require('./utils/ErrorHandler');
const MessageOrchestrator = require('./services/orchestrator/MessageOrchestrator');
const SocketManager = require('./services/socket/SocketManager');

// Database models
const db = require('./models');
const { User, Contact, Conversation, Message } = db;

// Route imports (will be created)
const authRoutes = require('./routes/auth');
const whatsappRoutes = require('./routes/whatsapp');
const bitrix24Routes = require('./routes/bitrix24');
const webhookRoutes = require('./routes/webhooks');
const conversationRoutes = require('./routes/conversations');

class APIServer {
  constructor(options = {}) {
    this.config = { ...config, ...options };
    this.logger = createLogger(this.config.logging);
    this.errorHandler = new ErrorHandler({
      logger: this.logger,
      ...this.config.errorHandling
    });
    
    this.app = express();
    this.orchestrator = null;
    this.socketManager = null;
    this.server = null;
  }

  /**
   * Initialize the API server
   */
  async initialize() {
    try {
      this.logger.info('🚀 Initializing API server...');

      // Initialize database
      await this.initializeDatabase();

      // Initialize message orchestrator
      await this.initializeOrchestrator();

      // Setup Express middleware
      this.setupMiddleware();

      // Setup routes
      this.setupRoutes();

      // Setup error handling
      this.setupErrorHandling();

      this.logger.info('✅ API server initialized successfully');
    } catch (error) {
      this.logger.error('❌ Failed to initialize API server:', error);
      throw error;
    }
  }

  /**
   * Initialize database connection
   */
  async initializeDatabase() {
    try {
      this.logger.info('🗄️ Initializing database connection...');
      
      // Test database connection
      await db.sequelize.authenticate();
      this.logger.info('✅ Database connection established');

      // Sync models if configured
      if (this.config.database.syncOnStart) {
        await db.sequelize.sync({ alter: true });
        this.logger.info('✅ Database models synchronized');
      }
    } catch (error) {
      this.logger.error('❌ Database initialization failed:', error);
      throw error;
    }
  }

  /**
   * Initialize message orchestrator
   */
  async initializeOrchestrator() {
    try {
      this.logger.info('🎼 Initializing message orchestrator...');
      
      this.orchestrator = new MessageOrchestrator({
        ...this.config,
        logger: this.logger
      });

      await this.orchestrator.initialize();
      this.logger.info('✅ Message orchestrator initialized');
    } catch (error) {
      this.logger.error('❌ Message orchestrator initialization failed:', error);
      throw error;
    }
  }

  /**
   * Initialize Socket.io server
   */
  async initializeSocket() {
    try {
      this.logger.info('🔌 Initializing Socket.io server...');
      
      this.socketManager = new SocketManager({
        config: this.config,
        logger: this.logger,
        server: this.server,
        db: db
      });

      this.socketManager.initialize();
      
      // Connect orchestrator to socket manager for real-time events
      if (this.orchestrator) {
        this.orchestrator.setSocketManager(this.socketManager);
      }

      this.logger.info('✅ Socket.io server initialized');
    } catch (error) {
      this.logger.error('❌ Socket.io initialization failed:', error);
      throw error;
    }
  }

  /**
   * Setup Express middleware
   */
  setupMiddleware() {
    this.logger.info('⚙️ Setting up middleware...');

    // Security headers
    this.app.use(helmet());

    // CORS configuration
    if (this.config.api.cors.enabled) {
      this.app.use(cors({
        origin: this.config.api.cors.origin,
        credentials: this.config.api.cors.credentials
      }));
    }

    // Request logging
    if (this.config.security.enableRequestLogging) {
      this.app.use(morgan('combined', {
        stream: {
          write: (message) => this.logger.info(message.trim(), { service: 'http' })
        }
      }));
    }

    // Rate limiting
    if (this.config.api.rateLimit.enabled) {
      const limiter = rateLimit({
        windowMs: this.config.api.rateLimit.windowMs,
        max: this.config.api.rateLimit.max,
        message: {
          error: 'Too many requests from this IP, please try again later.',
          code: 'RATE_LIMIT_EXCEEDED'
        }
      });
      this.app.use(limiter);
    }

    // Body parsing
    this.app.use(express.json({ limit: this.config.api.bodyLimit }));
    this.app.use(express.urlencoded({ extended: true, limit: this.config.api.bodyLimit }));

    // Add orchestrator to request context
    this.app.use((req, res, next) => {
      req.orchestrator = this.orchestrator;
      req.logger = this.logger;
      next();
    });
  }

  /**
   * Setup API routes
   */
  setupRoutes() {
    this.logger.info('🛣️ Setting up routes...');

    // Health check endpoint
    this.app.get('/health', async (req, res) => {
      try {
        const health = await this.getHealthStatus();
        res.status(health.status === 'healthy' ? 200 : 503).json(health);
      } catch (error) {
        res.status(503).json({
          status: 'unhealthy',
          timestamp: new Date().toISOString(),
          error: error.message
        });
      }
    });

    // API routes
    this.app.use('/api/auth', authRoutes);
    this.app.use('/api/whatsapp', this.authenticateToken, whatsappRoutes);
    this.app.use('/api/bitrix24', this.authenticateToken, bitrix24Routes);
    this.app.use('/api/webhooks', webhookRoutes);
    this.app.use('/api/conversations', this.authenticateToken, conversationRoutes);

    // Stats endpoint
    this.app.get('/api/stats', this.authenticateToken, async (req, res) => {
      try {
        const stats = await this.orchestrator.getStats();
        res.json(stats);
      } catch (error) {
        this.logger.error('Stats endpoint error:', error);
        res.status(500).json({
          error: 'Failed to get statistics',
          code: 'STATS_ERROR'
        });
      }
    });

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Endpoint not found',
        code: 'NOT_FOUND',
        path: req.originalUrl
      });
    });
  }

  /**
   * JWT Authentication Middleware
   */
  authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({
        error: 'Access token required',
        code: 'TOKEN_REQUIRED'
      });
    }

    jwt.verify(token, this.config.security.jwtSecret, async (err, decoded) => {
      if (err) {
        this.logger.warn('JWT verification failed:', { error: err.message, token: token.substring(0, 20) + '...' });
        return res.status(403).json({
          error: 'Invalid or expired token',
          code: 'TOKEN_INVALID'
        });
      }

      try {
        // Get user from database
        const user = await User.findByPk(decoded.userId);
        if (!user) {
          return res.status(403).json({
            error: 'User not found',
            code: 'USER_NOT_FOUND'
          });
        }

        req.user = user;
        next();
      } catch (error) {
        this.logger.error('Authentication error:', error);
        res.status(500).json({
          error: 'Authentication failed',
          code: 'AUTH_ERROR'
        });
      }
    });
  };

  /**
   * Setup error handling
   */
  setupErrorHandling() {
    // Global error handler
    this.app.use(async (err, req, res, next) => {
      try {
        const handled = await this.errorHandler.handle(err);
        
        this.logger.error('API Error:', {
          error: handled.error.message,
          path: req.path,
          method: req.method,
          userId: req.user?.id,
          stack: handled.error.stack
        });

        res.status(handled.statusCode || 500).json({
          error: handled.error.message,
          code: handled.error.code || 'INTERNAL_ERROR',
          ...(this.config.environment === 'development' && { stack: handled.error.stack })
        });
      } catch (handlingError) {
        this.logger.error('Error handling failed:', handlingError);
        res.status(500).json({
          error: 'Internal server error',
          code: 'ERROR_HANDLING_FAILED'
        });
      }
    });
  }

  /**
   * Get health status
   */
  async getHealthStatus() {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: this.config.logging.version,
      environment: this.config.environment,
      components: {}
    };

    try {
      // Check database
      await db.sequelize.authenticate();
      health.components.database = 'healthy';
    } catch (error) {
      health.components.database = 'unhealthy';
      health.status = 'unhealthy';
    }

    try {
      // Check orchestrator
      if (this.orchestrator) {
        const orchestratorHealth = await this.orchestrator.getHealth();
        health.components.orchestrator = orchestratorHealth.status;
        if (orchestratorHealth.status !== 'healthy') {
          health.status = 'unhealthy';
        }
      } else {
        health.components.orchestrator = 'not_initialized';
        health.status = 'unhealthy';
      }
    } catch (error) {
      health.components.orchestrator = 'unhealthy';
      health.status = 'unhealthy';
    }

    return health;
  }

  /**
   * Start the server
   */
  async start() {
    try {
      await this.initialize();

      const port = this.config.api.port;
      const host = this.config.api.host;

      this.server = this.app.listen(port, host, () => {
        this.logger.info(`🚀 API server running on http://${host}:${port}`);
        this.logger.info(`📋 Health check: http://${host}:${port}/health`);
        this.logger.info(`📊 Stats: http://${host}:${port}/api/stats`);
      });

      // Initialize Socket.io after server is created
      await this.initializeSocket();

      // Handle server errors
      this.server.on('error', (error) => {
        this.logger.error('Server error:', error);
      });

      return this.server;
    } catch (error) {
      this.logger.error('Failed to start server:', error);
      throw error;
    }
  }

  /**
   * Stop the server
   */
  async stop() {
    this.logger.info('🛑 Stopping API server...');

    try {
      // Shutdown Socket.io server
      if (this.socketManager) {
        await this.socketManager.shutdown();
      }

      // Close HTTP server
      if (this.server) {
        await new Promise((resolve, reject) => {
          this.server.close((err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      }

      // Shutdown orchestrator
      if (this.orchestrator) {
        await this.orchestrator.shutdown();
      }

      // Close database connection
      await db.sequelize.close();

      this.logger.info('✅ API server stopped successfully');
    } catch (error) {
      this.logger.error('❌ Error stopping server:', error);
      throw error;
    }
  }
}

module.exports = APIServer;