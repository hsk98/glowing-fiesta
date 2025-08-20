/**
 * Bitrix24 Rate Limiter
 * Implements advanced rate limiting and retry logic for Bitrix24 API
 */

const EventEmitter = require('events');

class RateLimiter extends EventEmitter {
    constructor(options = {}) {
        super();
        
        this.config = {
            // Rate limiting settings (Bitrix24 allows 2 requests per second)
            requestsPerSecond: options.requestsPerSecond || 2,
            burstLimit: options.burstLimit || 5, // Allow short bursts
            windowSizeMs: options.windowSizeMs || 1000,
            
            // Queue settings
            maxQueueSize: options.maxQueueSize || 1000,
            queueTimeout: options.queueTimeout || 30000, // 30 seconds
            
            // Retry settings
            maxRetries: options.maxRetries || 3,
            baseRetryDelay: options.baseRetryDelay || 1000, // 1 second
            maxRetryDelay: options.maxRetryDelay || 30000, // 30 seconds
            jitterFactor: options.jitterFactor || 0.1,
            
            // Backoff settings
            enableExponentialBackoff: options.enableExponentialBackoff !== false,
            backoffMultiplier: options.backoffMultiplier || 2,
            enableJitter: options.enableJitter !== false,
            
            // Circuit breaker settings
            enableCircuitBreaker: options.enableCircuitBreaker !== false,
            failureThreshold: options.failureThreshold || 5,
            circuitBreakerTimeout: options.circuitBreakerTimeout || 60000, // 1 minute
            
            ...options
        };

        // Rate limiting state
        this.requestHistory = [];
        this.requestQueue = [];
        this.isProcessingQueue = false;
        this.lastRequestTime = 0;
        
        // Retry state
        this.retryQueue = [];
        this.isProcessingRetries = false;
        
        // Circuit breaker state
        this.circuitState = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
        this.failureCount = 0;
        this.lastFailureTime = 0;
        this.nextRetryTime = 0;
        
        // Statistics
        this.stats = {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            retriedRequests: 0,
            queuedRequests: 0,
            circuitBreakerTrips: 0,
            averageResponseTime: 0,
            maxQueueLength: 0
        };

        this.logger = options.logger || console;
        
        // Start background cleanup
        this._startCleanupInterval();
    }

    /**
     * Execute request with rate limiting and retry logic
     * @param {Function} requestFunction - Function that makes the actual request
     * @param {Object} context - Request context for logging and retry
     * @returns {Promise} Request result
     */
    async executeRequest(requestFunction, context = {}) {
        return new Promise((resolve, reject) => {
            const requestWrapper = {
                id: this._generateRequestId(),
                requestFunction,
                context,
                resolve,
                reject,
                createdAt: Date.now(),
                retryCount: 0,
                priority: context.priority || 0
            };

            this._enqueueRequest(requestWrapper);
        });
    }

    /**
     * Execute high priority request (bypasses normal queue)
     * @param {Function} requestFunction - Function that makes the actual request
     * @param {Object} context - Request context
     * @returns {Promise} Request result
     */
    async executeHighPriorityRequest(requestFunction, context = {}) {
        context.priority = 100;
        return this.executeRequest(requestFunction, context);
    }

    /**
     * Get current rate limiter statistics
     * @returns {Object} Statistics object
     */
    getStats() {
        return {
            ...this.stats,
            queueLength: this.requestQueue.length,
            retryQueueLength: this.retryQueue.length,
            circuitState: this.circuitState,
            failureCount: this.failureCount,
            requestsInLastSecond: this._getRequestsInWindow(1000),
            requestsInLastMinute: this._getRequestsInWindow(60000)
        };
    }

    /**
     * Reset circuit breaker manually
     */
    resetCircuitBreaker() {
        this.circuitState = 'CLOSED';
        this.failureCount = 0;
        this.lastFailureTime = 0;
        this.nextRetryTime = 0;
        this.logger.info('[RateLimiter] Circuit breaker manually reset');
        this.emit('circuitBreakerReset');
    }

    /**
     * Clear all queues
     */
    clearQueues() {
        const queuedCount = this.requestQueue.length + this.retryQueue.length;
        
        // Reject all pending requests
        [...this.requestQueue, ...this.retryQueue].forEach(request => {
            if (request.reject) {
                request.reject(new Error('Request cancelled - queues cleared'));
            }
        });

        this.requestQueue = [];
        this.retryQueue = [];
        
        this.logger.info(`[RateLimiter] Cleared ${queuedCount} queued requests`);
        this.emit('queuesCleared', { clearedCount: queuedCount });
    }

    /**
     * Shutdown rate limiter gracefully
     */
    async shutdown() {
        this.logger.info('[RateLimiter] Shutting down...');
        
        // Wait for current requests to complete
        const maxWaitTime = 30000; // 30 seconds
        const startTime = Date.now();
        
        while (this.isProcessingQueue || this.isProcessingRetries) {
            if (Date.now() - startTime > maxWaitTime) {
                this.logger.warn('[RateLimiter] Shutdown timeout - force stopping');
                break;
            }
            await this._delay(100);
        }
        
        // Clear remaining queues
        this.clearQueues();
        
        this.logger.info('[RateLimiter] Shutdown complete');
        this.emit('shutdown');
    }

    /**
     * Enqueue request for processing
     * @private
     */
    _enqueueRequest(requestWrapper) {
        // Check queue size limit
        if (this.requestQueue.length >= this.config.maxQueueSize) {
            const error = new Error(`Request queue full (${this.config.maxQueueSize} requests)`);
            error.code = 'QUEUE_FULL';
            requestWrapper.reject(error);
            return;
        }

        // Check circuit breaker
        if (this.circuitState === 'OPEN') {
            if (Date.now() < this.nextRetryTime) {
                const error = new Error('Circuit breaker is OPEN - requests temporarily blocked');
                error.code = 'CIRCUIT_BREAKER_OPEN';
                requestWrapper.reject(error);
                return;
            } else {
                // Try to half-open the circuit
                this.circuitState = 'HALF_OPEN';
                this.logger.info('[RateLimiter] Circuit breaker moving to HALF_OPEN state');
            }
        }

        // Add to queue with priority sorting
        this.requestQueue.push(requestWrapper);
        this.requestQueue.sort((a, b) => b.priority - a.priority);
        
        // Update stats
        this.stats.queuedRequests++;
        this.stats.maxQueueLength = Math.max(this.stats.maxQueueLength, this.requestQueue.length);

        // Start processing if not already running
        if (!this.isProcessingQueue) {
            this._processRequestQueue();
        }

        // Set timeout for queued request
        setTimeout(() => {
            const index = this.requestQueue.findIndex(req => req.id === requestWrapper.id);
            if (index !== -1) {
                this.requestQueue.splice(index, 1);
                const error = new Error('Request timeout in queue');
                error.code = 'QUEUE_TIMEOUT';
                requestWrapper.reject(error);
            }
        }, this.config.queueTimeout);
    }

    /**
     * Process request queue with rate limiting
     * @private
     */
    async _processRequestQueue() {
        if (this.isProcessingQueue) {
            return;
        }

        this.isProcessingQueue = true;

        try {
            while (this.requestQueue.length > 0) {
                // Check if we can make a request based on rate limits
                if (!this._canMakeRequest()) {
                    const waitTime = this._getWaitTime();
                    if (waitTime > 0) {
                        await this._delay(waitTime);
                        continue;
                    }
                }

                const request = this.requestQueue.shift();
                if (!request) continue;

                try {
                    await this._executeRequestWithRetry(request);
                } catch (error) {
                    // Request failed - it will be handled by retry logic if applicable
                    this.logger.debug('[RateLimiter] Request failed in queue processing');
                }
            }
        } finally {
            this.isProcessingQueue = false;
        }
    }

    /**
     * Execute request with retry logic
     * @private
     */
    async _executeRequestWithRetry(requestWrapper) {
        const startTime = Date.now();
        
        try {
            this.stats.totalRequests++;
            
            // Record request time for rate limiting
            this.requestHistory.push(Date.now());
            this.lastRequestTime = Date.now();

            // Execute the actual request
            const result = await requestWrapper.requestFunction();
            
            // Request succeeded
            const duration = Date.now() - startTime;
            this._handleRequestSuccess(requestWrapper, result, duration);
            
        } catch (error) {
            const duration = Date.now() - startTime;
            this._handleRequestFailure(requestWrapper, error, duration);
        }
    }

    /**
     * Handle successful request
     * @private
     */
    _handleRequestSuccess(requestWrapper, result, duration) {
        this.stats.successfulRequests++;
        this._updateAverageResponseTime(duration);
        
        // Update circuit breaker
        if (this.circuitState === 'HALF_OPEN') {
            this.circuitState = 'CLOSED';
            this.failureCount = 0;
            this.logger.info('[RateLimiter] Circuit breaker closed after successful request');
            this.emit('circuitBreakerClosed');
        }

        requestWrapper.resolve(result);
        this.emit('requestSuccess', {
            requestId: requestWrapper.id,
            duration,
            context: requestWrapper.context
        });
    }

    /**
     * Handle failed request
     * @private
     */
    _handleRequestFailure(requestWrapper, error, duration) {
        this.stats.failedRequests++;
        this._updateAverageResponseTime(duration);

        // Determine if we should retry
        const shouldRetry = this._shouldRetryRequest(requestWrapper, error);
        
        if (shouldRetry) {
            requestWrapper.retryCount++;
            this.stats.retriedRequests++;
            
            // Calculate retry delay
            const retryDelay = this._calculateRetryDelay(requestWrapper.retryCount, error);
            
            // Add to retry queue
            this.retryQueue.push({
                ...requestWrapper,
                retryAt: Date.now() + retryDelay,
                lastError: error
            });

            this.logger.info(`[RateLimiter] Scheduling retry ${requestWrapper.retryCount}/${this.config.maxRetries} for request ${requestWrapper.id} after ${retryDelay}ms`);
            
            // Start retry processor
            if (!this.isProcessingRetries) {
                this._processRetryQueue();
            }
            
        } else {
            // No more retries - update circuit breaker and fail request
            this._updateCircuitBreaker(error);
            requestWrapper.reject(error);
            
            this.emit('requestFailed', {
                requestId: requestWrapper.id,
                error: error.message,
                retryCount: requestWrapper.retryCount,
                context: requestWrapper.context
            });
        }
    }

    /**
     * Process retry queue
     * @private
     */
    async _processRetryQueue() {
        if (this.isProcessingRetries) {
            return;
        }

        this.isProcessingRetries = true;

        try {
            while (this.retryQueue.length > 0) {
                const now = Date.now();
                const readyRequests = this.retryQueue.filter(req => req.retryAt <= now);
                
                if (readyRequests.length === 0) {
                    // Wait for next retry time
                    const nextRetryTime = Math.min(...this.retryQueue.map(req => req.retryAt));
                    const waitTime = Math.min(nextRetryTime - now, 5000); // Max 5 second wait
                    
                    if (waitTime > 0) {
                        await this._delay(waitTime);
                        continue;
                    }
                }

                // Process ready retries
                for (const retryRequest of readyRequests) {
                    // Remove from retry queue
                    const index = this.retryQueue.findIndex(req => req.id === retryRequest.id);
                    if (index !== -1) {
                        this.retryQueue.splice(index, 1);
                    }

                    // Add back to main queue for processing
                    this._enqueueRequest(retryRequest);
                }
            }
        } finally {
            this.isProcessingRetries = false;
        }
    }

    /**
     * Check if we can make a request based on rate limits
     * @private
     */
    _canMakeRequest() {
        const now = Date.now();
        const windowStart = now - this.config.windowSizeMs;
        
        // Clean old requests from history
        this.requestHistory = this.requestHistory.filter(time => time > windowStart);
        
        // Check against rate limit
        const requestsInWindow = this.requestHistory.length;
        const maxRequestsInWindow = this.config.requestsPerSecond * (this.config.windowSizeMs / 1000);
        
        // Allow burst up to burst limit
        if (requestsInWindow < this.config.burstLimit) {
            return true;
        }
        
        return requestsInWindow < maxRequestsInWindow;
    }

    /**
     * Get wait time before next request can be made
     * @private
     */
    _getWaitTime() {
        if (this._canMakeRequest()) {
            return 0;
        }

        const now = Date.now();
        const windowStart = now - this.config.windowSizeMs;
        const oldestRequestInWindow = this.requestHistory.find(time => time > windowStart);
        
        if (oldestRequestInWindow) {
            // Wait until oldest request falls out of window
            return (oldestRequestInWindow + this.config.windowSizeMs) - now;
        }

        // Default minimum wait time
        return Math.ceil(this.config.windowSizeMs / this.config.requestsPerSecond);
    }

    /**
     * Determine if request should be retried
     * @private
     */
    _shouldRetryRequest(requestWrapper, error) {
        // Check retry count
        if (requestWrapper.retryCount >= this.config.maxRetries) {
            return false;
        }

        // Check if error is retryable
        if (this._isRetryableError(error)) {
            return true;
        }

        return false;
    }

    /**
     * Check if error is retryable
     * @private
     */
    _isRetryableError(error) {
        // Network errors are retryable
        if (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND' || error.code === 'ETIMEDOUT') {
            return true;
        }

        // HTTP status codes that are retryable
        if (error.response && error.response.status) {
            const status = error.response.status;
            return status >= 500 || status === 429 || status === 408 || status === 423;
        }

        // Bitrix24 specific errors that are retryable
        if (error.response && error.response.data && error.response.data.error) {
            const errorCode = error.response.data.error;
            return errorCode === 'quota_exceeded' || errorCode === 'server_error' || errorCode === 'timeout';
        }

        return false;
    }

    /**
     * Calculate retry delay with exponential backoff and jitter
     * @private
     */
    _calculateRetryDelay(retryCount, error) {
        let delay = this.config.baseRetryDelay;

        // Exponential backoff
        if (this.config.enableExponentialBackoff) {
            delay = this.config.baseRetryDelay * Math.pow(this.config.backoffMultiplier, retryCount - 1);
        }

        // Special handling for rate limit errors
        if (error.response && error.response.status === 429) {
            const retryAfter = error.response.headers['retry-after'];
            if (retryAfter) {
                delay = Math.max(delay, parseInt(retryAfter) * 1000);
            } else {
                delay = Math.max(delay, 5000); // Default 5 second delay for rate limits
            }
        }

        // Apply jitter
        if (this.config.enableJitter) {
            const jitter = delay * this.config.jitterFactor * (Math.random() - 0.5);
            delay += jitter;
        }

        // Cap at maximum delay
        delay = Math.min(delay, this.config.maxRetryDelay);

        return Math.round(delay);
    }

    /**
     * Update circuit breaker state
     * @private
     */
    _updateCircuitBreaker(error) {
        if (!this.config.enableCircuitBreaker) {
            return;
        }

        this.failureCount++;
        this.lastFailureTime = Date.now();

        if (this.failureCount >= this.config.failureThreshold) {
            this.circuitState = 'OPEN';
            this.nextRetryTime = Date.now() + this.config.circuitBreakerTimeout;
            this.stats.circuitBreakerTrips++;
            
            this.logger.warn(`[RateLimiter] Circuit breaker OPEN after ${this.failureCount} failures`);
            this.emit('circuitBreakerOpen', {
                failureCount: this.failureCount,
                nextRetryTime: this.nextRetryTime
            });
        }
    }

    /**
     * Update average response time
     * @private
     */
    _updateAverageResponseTime(duration) {
        if (this.stats.averageResponseTime === 0) {
            this.stats.averageResponseTime = duration;
        } else {
            // Simple exponential moving average
            this.stats.averageResponseTime = (this.stats.averageResponseTime * 0.9) + (duration * 0.1);
        }
    }

    /**
     * Get number of requests in time window
     * @private
     */
    _getRequestsInWindow(windowMs) {
        const now = Date.now();
        const windowStart = now - windowMs;
        return this.requestHistory.filter(time => time > windowStart).length;
    }

    /**
     * Generate unique request ID
     * @private
     */
    _generateRequestId() {
        return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * Start cleanup interval for old request history
     * @private
     */
    _startCleanupInterval() {
        setInterval(() => {
            const now = Date.now();
            const cutoff = now - (this.config.windowSizeMs * 2); // Keep 2 windows worth
            this.requestHistory = this.requestHistory.filter(time => time > cutoff);
            
            // Reset circuit breaker if it's been open too long
            if (this.circuitState === 'OPEN' && now > this.nextRetryTime) {
                this.circuitState = 'HALF_OPEN';
                this.logger.info('[RateLimiter] Circuit breaker moved to HALF_OPEN after timeout');
            }
        }, 60000); // Clean every minute
    }

    /**
     * Delay execution
     * @private
     */
    _delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = RateLimiter;