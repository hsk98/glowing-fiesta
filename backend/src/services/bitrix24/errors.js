/**
 * Bitrix24 Integration Error Handling
 * Comprehensive error management and custom error classes
 */

const { ERROR_CODES } = require('./types');

/**
 * Base error class for Bitrix24 integration
 */
class Bitrix24Error extends Error {
    constructor(message, code = ERROR_CODES.UNKNOWN_ERROR, details = null) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.details = details;
        this.timestamp = new Date().toISOString();
        
        // Capture stack trace
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
    
    /**
     * Convert error to JSON for logging/serialization
     */
    toJSON() {
        return {
            name: this.name,
            message: this.message,
            code: this.code,
            details: this.details,
            timestamp: this.timestamp,
            stack: this.stack
        };
    }
    
    /**
     * Check if error is retryable
     */
    isRetryable() {
        const retryableCodes = [
            ERROR_CODES.NETWORK_ERROR,
            ERROR_CODES.TIMEOUT_ERROR,
            ERROR_CODES.SERVER_ERROR,
            ERROR_CODES.RATE_LIMITED,
            ERROR_CODES.QUOTA_EXCEEDED
        ];
        
        return retryableCodes.includes(this.code);
    }
    
    /**
     * Get human-readable error description
     */
    getDescription() {
        const descriptions = {
            [ERROR_CODES.INVALID_TOKEN]: 'The access token is invalid or malformed',
            [ERROR_CODES.EXPIRED_TOKEN]: 'The access token has expired and needs to be refreshed',
            [ERROR_CODES.INSUFFICIENT_SCOPE]: 'The access token does not have sufficient permissions',
            [ERROR_CODES.INVALID_GRANT]: 'The authorization grant is invalid or expired',
            [ERROR_CODES.AUTHORIZATION_ERROR]: 'Authentication or authorization failed',
            [ERROR_CODES.INVALID_REQUEST]: 'The request format or parameters are invalid',
            [ERROR_CODES.ACCESS_DENIED]: 'Access to the requested resource is denied',
            [ERROR_CODES.METHOD_NOT_FOUND]: 'The requested API method does not exist',
            [ERROR_CODES.INVALID_PARAMETER]: 'One or more request parameters are invalid',
            [ERROR_CODES.ENTITY_NOT_FOUND]: 'The requested entity was not found',
            [ERROR_CODES.DUPLICATE_ENTRY]: 'A duplicate entry already exists',
            [ERROR_CODES.QUOTA_EXCEEDED]: 'API quota limit has been exceeded',
            [ERROR_CODES.RATE_LIMITED]: 'Request rate limit has been exceeded',
            [ERROR_CODES.NETWORK_ERROR]: 'Network connectivity issue occurred',
            [ERROR_CODES.SERVER_ERROR]: 'Internal server error occurred',
            [ERROR_CODES.TIMEOUT_ERROR]: 'Request timeout exceeded',
            [ERROR_CODES.UNKNOWN_ERROR]: 'An unknown error occurred'
        };
        
        return descriptions[this.code] || this.message;
    }
}

/**
 * Authentication-related errors
 */
class AuthenticationError extends Bitrix24Error {
    constructor(message, code = ERROR_CODES.AUTHORIZATION_ERROR, details = null) {
        super(message, code, details);
    }
}

/**
 * API request errors
 */
class ApiError extends Bitrix24Error {
    constructor(message, code = ERROR_CODES.SERVER_ERROR, details = null, response = null) {
        super(message, code, details);
        this.response = response;
        this.status = response?.status || 500;
    }
    
    /**
     * Create ApiError from HTTP response
     */
    static fromResponse(response, message = null) {
        const status = response.status;
        const data = response.data;
        
        let code = ERROR_CODES.SERVER_ERROR;
        let errorMessage = message || 'API request failed';
        
        // Map HTTP status codes to error codes
        switch (status) {
            case 400:
                code = ERROR_CODES.INVALID_REQUEST;
                errorMessage = 'Bad request';
                break;
            case 401:
                code = ERROR_CODES.INVALID_TOKEN;
                errorMessage = 'Authentication failed';
                break;
            case 403:
                code = ERROR_CODES.ACCESS_DENIED;
                errorMessage = 'Access denied';
                break;
            case 404:
                code = ERROR_CODES.METHOD_NOT_FOUND;
                errorMessage = 'API method not found';
                break;
            case 429:
                code = ERROR_CODES.RATE_LIMITED;
                errorMessage = 'Rate limit exceeded';
                break;
            case 500:
            case 502:
            case 503:
            case 504:
                code = ERROR_CODES.SERVER_ERROR;
                errorMessage = 'Server error';
                break;
        }
        
        // Use error message from response if available
        if (data?.error_description) {
            errorMessage = data.error_description;
        } else if (data?.error) {
            errorMessage = data.error;
        }
        
        return new ApiError(errorMessage, code, data, response);
    }
}

/**
 * Network-related errors
 */
class NetworkError extends Bitrix24Error {
    constructor(message, originalError = null) {
        super(message, ERROR_CODES.NETWORK_ERROR, originalError);
        this.originalError = originalError;
    }
}

/**
 * Rate limiting errors
 */
class RateLimitError extends Bitrix24Error {
    constructor(message, retryAfter = null) {
        super(message, ERROR_CODES.RATE_LIMITED, { retryAfter });
        this.retryAfter = retryAfter;
    }
}

/**
 * Validation errors
 */
class ValidationError extends Bitrix24Error {
    constructor(message, field = null, value = null) {
        super(message, ERROR_CODES.INVALID_PARAMETER, { field, value });
        this.field = field;
        this.value = value;
    }
}

/**
 * Configuration errors
 */
class ConfigurationError extends Bitrix24Error {
    constructor(message, configPath = null) {
        super(message, ERROR_CODES.INVALID_REQUEST, { configPath });
        this.configPath = configPath;
    }
}

/**
 * Circuit breaker errors
 */
class CircuitBreakerError extends Bitrix24Error {
    constructor(message, state = 'OPEN') {
        super(message, ERROR_CODES.SERVER_ERROR, { circuitState: state });
        this.circuitState = state;
    }
}

/**
 * Entity-related errors
 */
class EntityError extends Bitrix24Error {
    constructor(message, entityType = null, entityId = null) {
        super(message, ERROR_CODES.ENTITY_NOT_FOUND, { entityType, entityId });
        this.entityType = entityType;
        this.entityId = entityId;
    }
}

/**
 * Error handler utility class
 */
class ErrorHandler {
    /**
     * Handle and classify errors
     * @param {Error} error - Original error
     * @param {string} context - Context where error occurred
     * @returns {Bitrix24Error} Standardized error
     */
    static handle(error, context = 'unknown') {
        // Already a Bitrix24Error
        if (error instanceof Bitrix24Error) {
            return error;
        }
        
        // HTTP/Axios errors
        if (error.response) {
            return ApiError.fromResponse(error.response, error.message);
        }
        
        // Network errors
        if (error.request || error.code === 'ECONNRESET' || error.code === 'ENOTFOUND') {
            return new NetworkError(`Network error in ${context}: ${error.message}`, error);
        }
        
        // Timeout errors
        if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
            return new Bitrix24Error(`Timeout error in ${context}: ${error.message}`, ERROR_CODES.TIMEOUT_ERROR, error);
        }
        
        // Generic error
        return new Bitrix24Error(`Error in ${context}: ${error.message}`, ERROR_CODES.UNKNOWN_ERROR, error);
    }
    
    /**
     * Log error with appropriate level
     * @param {Error} error - Error to log
     * @param {Object} logger - Logger instance
     * @param {string} context - Context information
     */
    static log(error, logger = console, context = '') {
        const contextStr = context ? `[${context}] ` : '';
        
        if (error instanceof Bitrix24Error) {
            if (error.isRetryable()) {
                logger.warn(`${contextStr}Retryable error:`, error.toJSON());
            } else {
                logger.error(`${contextStr}Non-retryable error:`, error.toJSON());
            }
        } else {
            logger.error(`${contextStr}Unhandled error:`, error);
        }
    }
    
    /**
     * Create error response for API endpoints
     * @param {Error} error - Error to format
     * @returns {Object} API error response
     */
    static toApiResponse(error) {
        if (error instanceof Bitrix24Error) {
            return {
                success: false,
                error: {
                    code: error.code,
                    message: error.message,
                    description: error.getDescription(),
                    timestamp: error.timestamp,
                    retryable: error.isRetryable()
                }
            };
        }
        
        return {
            success: false,
            error: {
                code: ERROR_CODES.UNKNOWN_ERROR,
                message: error.message || 'Unknown error occurred',
                timestamp: new Date().toISOString(),
                retryable: false
            }
        };
    }
    
    /**
     * Check if error should trigger circuit breaker
     * @param {Error} error - Error to check
     * @returns {boolean} Should trigger circuit breaker
     */
    static shouldTriggerCircuitBreaker(error) {
        if (!(error instanceof Bitrix24Error)) {
            return true; // Unknown errors should trigger circuit breaker
        }
        
        const triggerCodes = [
            ERROR_CODES.SERVER_ERROR,
            ERROR_CODES.NETWORK_ERROR,
            ERROR_CODES.TIMEOUT_ERROR
        ];
        
        return triggerCodes.includes(error.code);
    }
    
    /**
     * Get retry delay for error
     * @param {Error} error - Error that occurred
     * @param {number} attempt - Retry attempt number
     * @param {number} baseDelay - Base delay in milliseconds
     * @returns {number} Retry delay in milliseconds
     */
    static getRetryDelay(error, attempt, baseDelay = 1000) {
        if (error instanceof RateLimitError && error.retryAfter) {
            return error.retryAfter * 1000; // Convert to milliseconds
        }
        
        // Exponential backoff with jitter
        const delay = baseDelay * Math.pow(2, attempt - 1);
        const jitter = delay * 0.1 * (Math.random() - 0.5);
        
        return Math.round(delay + jitter);
    }
}

/**
 * Error recovery strategies
 */
class ErrorRecovery {
    /**
     * Attempt to recover from authentication error
     * @param {AuthenticationError} error - Authentication error
     * @param {Object} client - Bitrix24 client instance
     * @returns {Promise<boolean>} Recovery success
     */
    static async recoverFromAuthError(error, client) {
        if (error.code === ERROR_CODES.EXPIRED_TOKEN && client.refreshToken) {
            try {
                await client.refreshToken();
                return true;
            } catch (refreshError) {
                return false;
            }
        }
        
        return false;
    }
    
    /**
     * Handle rate limit error
     * @param {RateLimitError} error - Rate limit error
     * @returns {Promise<void>} Wait promise
     */
    static async handleRateLimit(error) {
        const waitTime = error.retryAfter ? error.retryAfter * 1000 : 60000; // Default 1 minute
        await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    
    /**
     * Implement exponential backoff strategy
     * @param {number} attempt - Current attempt number
     * @param {number} maxAttempts - Maximum attempts
     * @param {number} baseDelay - Base delay in milliseconds
     * @returns {Promise<void>} Backoff delay
     */
    static async exponentialBackoff(attempt, maxAttempts, baseDelay = 1000) {
        if (attempt >= maxAttempts) {
            throw new Bitrix24Error('Maximum retry attempts exceeded', ERROR_CODES.SERVER_ERROR);
        }
        
        const delay = baseDelay * Math.pow(2, attempt);
        const jitter = delay * 0.1 * (Math.random() - 0.5);
        const totalDelay = Math.min(delay + jitter, 60000); // Max 1 minute
        
        await new Promise(resolve => setTimeout(resolve, totalDelay));
    }
}

module.exports = {
    // Error classes
    Bitrix24Error,
    AuthenticationError,
    ApiError,
    NetworkError,
    RateLimitError,
    ValidationError,
    ConfigurationError,
    CircuitBreakerError,
    EntityError,
    
    // Utilities
    ErrorHandler,
    ErrorRecovery,
    
    // Constants
    ERROR_CODES
};