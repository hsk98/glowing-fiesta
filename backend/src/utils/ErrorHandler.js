/**
 * Enhanced Error Handler
 * Centralized error handling with classification, recovery, and reporting
 */

const { logger } = require('./Logger');

/**
 * Base application error class
 */
class AppError extends Error {
  constructor(message, code = 'UNKNOWN_ERROR', statusCode = 500, isOperational = true) {
    super(message);
    
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.timestamp = new Date().toISOString();
    
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      isOperational: this.isOperational,
      timestamp: this.timestamp,
      stack: this.stack
    };
  }
}

/**
 * Validation error
 */
class ValidationError extends AppError {
  constructor(message, field = null, value = null) {
    super(message, 'VALIDATION_ERROR', 400);
    this.field = field;
    this.value = value;
  }
}

/**
 * Database error
 */
class DatabaseError extends AppError {
  constructor(message, originalError = null) {
    super(message, 'DATABASE_ERROR', 500);
    this.originalError = originalError;
  }
}

/**
 * Queue error
 */
class QueueError extends AppError {
  constructor(message, queueName = null, jobId = null) {
    super(message, 'QUEUE_ERROR', 500);
    this.queueName = queueName;
    this.jobId = jobId;
  }
}

/**
 * External API error
 */
class ExternalApiError extends AppError {
  constructor(message, service = null, statusCode = 500, response = null) {
    super(message, 'EXTERNAL_API_ERROR', statusCode);
    this.service = service;
    this.response = response;
  }
}

/**
 * Rate limiting error
 */
class RateLimitError extends AppError {
  constructor(message, retryAfter = null) {
    super(message, 'RATE_LIMIT_ERROR', 429);
    this.retryAfter = retryAfter;
  }
}

/**
 * Authentication error
 */
class AuthenticationError extends AppError {
  constructor(message) {
    super(message, 'AUTHENTICATION_ERROR', 401);
  }
}

/**
 * Authorization error
 */
class AuthorizationError extends AppError {
  constructor(message) {
    super(message, 'AUTHORIZATION_ERROR', 403);
  }
}

/**
 * Not found error
 */
class NotFoundError extends AppError {
  constructor(resource, identifier = null) {
    const message = identifier 
      ? `${resource} with identifier '${identifier}' not found`
      : `${resource} not found`;
    super(message, 'NOT_FOUND_ERROR', 404);
    this.resource = resource;
    this.identifier = identifier;
  }
}

/**
 * Conflict error
 */
class ConflictError extends AppError {
  constructor(message, resource = null) {
    super(message, 'CONFLICT_ERROR', 409);
    this.resource = resource;
  }
}

/**
 * Business logic error
 */
class BusinessLogicError extends AppError {
  constructor(message, context = null) {
    super(message, 'BUSINESS_LOGIC_ERROR', 422);
    this.context = context;
  }
}

/**
 * Error handler class
 */
class ErrorHandler {
  constructor(config = {}) {
    this.config = {
      enableErrorReporting: config.enableErrorReporting !== false,
      enableRecovery: config.enableRecovery !== false,
      enableNotifications: config.enableNotifications || false,
      
      // Recovery settings
      maxRetryAttempts: config.maxRetryAttempts || 3,
      retryDelay: config.retryDelay || 1000,
      
      // Notification settings
      notificationThreshold: config.notificationThreshold || 'error',
      notificationEndpoint: config.notificationEndpoint,
      
      // Error classification
      operationalErrors: config.operationalErrors || [
        'VALIDATION_ERROR',
        'NOT_FOUND_ERROR',
        'AUTHENTICATION_ERROR',
        'AUTHORIZATION_ERROR',
        'RATE_LIMIT_ERROR',
        'BUSINESS_LOGIC_ERROR'
      ],
      
      // Recovery strategies
      retryableErrors: config.retryableErrors || [
        'NETWORK_ERROR',
        'TIMEOUT_ERROR',
        'DATABASE_ERROR',
        'EXTERNAL_API_ERROR',
        'QUEUE_ERROR'
      ],
      
      ...config
    };

    this.logger = config.logger || logger;
    this.errorStats = {
      total: 0,
      byType: {},
      byCode: {},
      operational: 0,
      programming: 0
    };
  }

  /**
   * Handle error with classification and recovery
   */
  async handle(error, context = {}) {
    try {
      // Normalize error
      const normalizedError = this._normalizeError(error);
      
      // Update statistics
      this._updateStats(normalizedError);
      
      // Log error
      this._logError(normalizedError, context);
      
      // Attempt recovery if enabled
      if (this.config.enableRecovery && this._isRecoverable(normalizedError)) {
        const recovered = await this._attemptRecovery(normalizedError, context);
        if (recovered) {
          this.logger.info('Error recovery successful', {
            error: normalizedError.code,
            context: context
          });
          return { recovered: true, error: normalizedError };
        }
      }
      
      // Send notifications if configured
      if (this.config.enableNotifications && this._shouldNotify(normalizedError)) {
        await this._sendNotification(normalizedError, context);
      }
      
      return { recovered: false, error: normalizedError };
      
    } catch (handlingError) {
      this.logger.error('Error handler failed', handlingError, {
        originalError: error.message,
        context: context
      });
      
      // Return original error if handling fails
      return { recovered: false, error: this._normalizeError(error) };
    }
  }

  /**
   * Handle async function with automatic error handling
   */
  async handleAsync(asyncFunction, context = {}, retries = 0) {
    try {
      return await asyncFunction();
    } catch (error) {
      const handled = await this.handle(error, context);
      
      if (handled.recovered) {
        return await asyncFunction();
      }
      
      // Retry if configured and error is retryable
      if (retries < this.config.maxRetryAttempts && this._isRetryable(handled.error)) {
        this.logger.info(`Retrying operation (attempt ${retries + 1}/${this.config.maxRetryAttempts})`, {
          error: handled.error.code,
          context: context
        });
        
        await this._delay(this.config.retryDelay * Math.pow(2, retries));
        return await this.handleAsync(asyncFunction, context, retries + 1);
      }
      
      throw handled.error;
    }
  }

  /**
   * Create API error response
   */
  createApiResponse(error, requestId = null) {
    const normalizedError = this._normalizeError(error);
    
    const response = {
      success: false,
      error: {
        code: normalizedError.code,
        message: normalizedError.message,
        timestamp: normalizedError.timestamp
      }
    };
    
    if (requestId) {
      response.requestId = requestId;
    }
    
    // Add additional fields for development environment
    if (process.env.NODE_ENV === 'development') {
      response.error.stack = normalizedError.stack;
    }
    
    // Add retry information for retryable errors
    if (this._isRetryable(normalizedError)) {
      response.error.retryable = true;
      if (normalizedError.retryAfter) {
        response.error.retryAfter = normalizedError.retryAfter;
      }
    }
    
    return response;
  }

  /**
   * Wrap Express middleware with error handling
   */
  wrapMiddleware(middleware) {
    return async (req, res, next) => {
      try {
        await middleware(req, res, next);
      } catch (error) {
        const handled = await this.handle(error, {
          url: req.url,
          method: req.method,
          userAgent: req.get('User-Agent'),
          ip: req.ip
        });
        
        const response = this.createApiResponse(handled.error, req.id);
        res.status(handled.error.statusCode || 500).json(response);
      }
    };
  }

  /**
   * Get error statistics
   */
  getStats() {
    return {
      ...this.errorStats,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Reset error statistics
   */
  resetStats() {
    this.errorStats = {
      total: 0,
      byType: {},
      byCode: {},
      operational: 0,
      programming: 0
    };
  }

  /**
   * Normalize error to AppError instance
   * @private
   */
  _normalizeError(error) {
    if (error instanceof AppError) {
      return error;
    }
    
    // Handle specific error types
    if (error.name === 'ValidationError' || error.name === 'SequelizeValidationError') {
      return new ValidationError(error.message, error.path, error.value);
    }
    
    if (error.name === 'SequelizeDatabaseError' || error.name === 'SequelizeConnectionError') {
      return new DatabaseError(error.message, error);
    }
    
    if (error.response && error.response.status) {
      // HTTP error from external API
      return new ExternalApiError(
        error.message,
        error.config?.baseURL,
        error.response.status,
        error.response.data
      );
    }
    
    if (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND' || error.code === 'ETIMEDOUT') {
      return new ExternalApiError(error.message, null, 500, { code: error.code });
    }
    
    // Generic application error
    return new AppError(
      error.message || 'Unknown error occurred',
      error.code || 'UNKNOWN_ERROR',
      error.statusCode || 500,
      false // Assume programming error for unclassified errors
    );
  }

  /**
   * Update error statistics
   * @private
   */
  _updateStats(error) {
    this.errorStats.total++;
    
    // By type
    const type = error.constructor.name;
    this.errorStats.byType[type] = (this.errorStats.byType[type] || 0) + 1;
    
    // By code
    this.errorStats.byCode[error.code] = (this.errorStats.byCode[error.code] || 0) + 1;
    
    // Operational vs programming errors
    if (error.isOperational) {
      this.errorStats.operational++;
    } else {
      this.errorStats.programming++;
    }
  }

  /**
   * Log error with appropriate level and context
   * @private
   */
  _logError(error, context) {
    const meta = {
      error: error.toJSON(),
      context: context
    };
    
    if (error.isOperational) {
      // Operational errors are expected and logged at warn level
      this.logger.warn(`Operational error: ${error.message}`, meta);
    } else {
      // Programming errors are unexpected and logged at error level
      this.logger.error(`Programming error: ${error.message}`, error, meta);
    }
  }

  /**
   * Check if error is recoverable
   * @private
   */
  _isRecoverable(error) {
    // Add recovery logic based on error type
    if (error instanceof DatabaseError) {
      // Database connection issues might be recoverable
      return error.originalError && error.originalError.code === 'ECONNRESET';
    }
    
    if (error instanceof ExternalApiError) {
      // Temporary API issues might be recoverable
      return error.statusCode >= 500 || error.statusCode === 429;
    }
    
    return false;
  }

  /**
   * Attempt error recovery
   * @private
   */
  async _attemptRecovery(error, context) {
    try {
      if (error instanceof DatabaseError) {
        // Attempt database reconnection
        this.logger.info('Attempting database recovery');
        // Add database recovery logic here
        return false;
      }
      
      if (error instanceof ExternalApiError && error.statusCode === 429) {
        // Rate limited - wait and retry
        const retryAfter = error.retryAfter || 5000;
        this.logger.info(`Rate limited, waiting ${retryAfter}ms`);
        await this._delay(retryAfter);
        return true;
      }
      
      return false;
    } catch (recoveryError) {
      this.logger.error('Recovery attempt failed', recoveryError);
      return false;
    }
  }

  /**
   * Check if error should trigger notification
   * @private
   */
  _shouldNotify(error) {
    const levels = ['debug', 'info', 'warn', 'error'];
    const errorLevel = error.isOperational ? 'warn' : 'error';
    const thresholdIndex = levels.indexOf(this.config.notificationThreshold);
    const errorIndex = levels.indexOf(errorLevel);
    
    return errorIndex >= thresholdIndex;
  }

  /**
   * Send error notification
   * @private
   */
  async _sendNotification(error, context) {
    try {
      // Implement notification logic (email, Slack, webhook, etc.)
      this.logger.info('Error notification sent', {
        error: error.code,
        context: context
      });
    } catch (notificationError) {
      this.logger.error('Failed to send error notification', notificationError);
    }
  }

  /**
   * Check if error is retryable
   * @private
   */
  _isRetryable(error) {
    return this.config.retryableErrors.includes(error.code);
  }

  /**
   * Delay execution
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Export error classes and handler
module.exports = {
  // Error classes
  AppError,
  ValidationError,
  DatabaseError,
  QueueError,
  ExternalApiError,
  RateLimitError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  BusinessLogicError,
  
  // Error handler
  ErrorHandler,
  
  // Create singleton instance
  errorHandler: new ErrorHandler()
};