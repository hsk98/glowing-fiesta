/**
 * Enhanced Logger for Evolution API Integration
 * Provides structured logging with different levels and optional external logging integration
 */

const fs = require('fs');
const path = require('path');

class EvolutionLogger {
    constructor(options = {}) {
        this.config = {
            level: options.level || process.env.LOG_LEVEL || 'info',
            enableConsole: options.enableConsole !== false,
            enableFile: options.enableFile || false,
            logDir: options.logDir || './logs',
            logFile: options.logFile || 'evolution-api.log',
            maxFileSize: options.maxFileSize || 10 * 1024 * 1024, // 10MB
            maxFiles: options.maxFiles || 5,
            enableJSON: options.enableJSON || false,
            ...options
        };

        this.levels = {
            error: 0,
            warn: 1,
            info: 2,
            debug: 3,
            trace: 4
        };

        this.currentLevel = this.levels[this.config.level] || this.levels.info;

        // Initialize file logging if enabled
        if (this.config.enableFile) {
            this._initializeFileLogging();
        }
    }

    /**
     * Log error messages
     * @param {string} message - Log message
     * @param {Object} meta - Additional metadata
     */
    error(message, meta = {}) {
        this._log('error', message, meta);
    }

    /**
     * Log warning messages
     * @param {string} message - Log message
     * @param {Object} meta - Additional metadata
     */
    warn(message, meta = {}) {
        this._log('warn', message, meta);
    }

    /**
     * Log info messages
     * @param {string} message - Log message
     * @param {Object} meta - Additional metadata
     */
    info(message, meta = {}) {
        this._log('info', message, meta);
    }

    /**
     * Log debug messages
     * @param {string} message - Log message
     * @param {Object} meta - Additional metadata
     */
    debug(message, meta = {}) {
        this._log('debug', message, meta);
    }

    /**
     * Log trace messages
     * @param {string} message - Log message
     * @param {Object} meta - Additional metadata
     */
    trace(message, meta = {}) {
        this._log('trace', message, meta);
    }

    /**
     * Log Evolution API request
     * @param {string} method - HTTP method
     * @param {string} url - Request URL
     * @param {Object} data - Request data
     * @param {string} instanceName - Instance name
     */
    logRequest(method, url, data = null, instanceName = null) {
        this.debug('Evolution API Request', {
            type: 'api_request',
            method,
            url,
            instanceName,
            dataSize: data ? JSON.stringify(data).length : 0,
            timestamp: Date.now()
        });
    }

    /**
     * Log Evolution API response
     * @param {string} method - HTTP method
     * @param {string} url - Request URL
     * @param {number} status - Response status
     * @param {number} duration - Request duration in ms
     * @param {string} instanceName - Instance name
     */
    logResponse(method, url, status, duration, instanceName = null) {
        const level = status >= 400 ? 'error' : status >= 300 ? 'warn' : 'debug';
        this[level]('Evolution API Response', {
            type: 'api_response',
            method,
            url,
            status,
            duration,
            instanceName,
            timestamp: Date.now()
        });
    }

    /**
     * Log webhook event
     * @param {string} event - Webhook event type
     * @param {string} instanceName - Instance name
     * @param {Object} data - Event data
     */
    logWebhook(event, instanceName, data = {}) {
        this.info('Webhook Event Received', {
            type: 'webhook_event',
            event,
            instanceName,
            dataKeys: Object.keys(data),
            timestamp: Date.now()
        });
    }

    /**
     * Log instance state change
     * @param {string} instanceName - Instance name
     * @param {string} oldState - Previous state
     * @param {string} newState - New state
     * @param {Object} details - Additional details
     */
    logStateChange(instanceName, oldState, newState, details = {}) {
        this.info('Instance State Changed', {
            type: 'state_change',
            instanceName,
            oldState,
            newState,
            ...details,
            timestamp: Date.now()
        });
    }

    /**
     * Log message processing
     * @param {string} instanceName - Instance name
     * @param {string} messageId - Message ID
     * @param {string} action - Action performed (received, sent, processed)
     * @param {Object} details - Additional details
     */
    logMessage(instanceName, messageId, action, details = {}) {
        this.info('Message Processing', {
            type: 'message_processing',
            instanceName,
            messageId,
            action,
            ...details,
            timestamp: Date.now()
        });
    }

    /**
     * Log error with stack trace
     * @param {Error} error - Error object
     * @param {Object} context - Error context
     */
    logError(error, context = {}) {
        this.error('Error Occurred', {
            type: 'error',
            message: error.message,
            stack: error.stack,
            code: error.code,
            ...context,
            timestamp: Date.now()
        });
    }

    /**
     * Log performance metrics
     * @param {string} operation - Operation name
     * @param {number} duration - Duration in milliseconds
     * @param {Object} metrics - Additional metrics
     */
    logPerformance(operation, duration, metrics = {}) {
        this.debug('Performance Metrics', {
            type: 'performance',
            operation,
            duration,
            ...metrics,
            timestamp: Date.now()
        });
    }

    /**
     * Core logging function
     * @private
     */
    _log(level, message, meta = {}) {
        const levelNum = this.levels[level];
        if (levelNum > this.currentLevel) {
            return; // Skip if below current log level
        }

        const logEntry = {
            timestamp: new Date().toISOString(),
            level: level.toUpperCase(),
            message,
            ...meta
        };

        // Console logging
        if (this.config.enableConsole) {
            this._logToConsole(level, logEntry);
        }

        // File logging
        if (this.config.enableFile) {
            this._logToFile(logEntry);
        }

        // External logging integration
        if (this.config.externalLogger) {
            this.config.externalLogger(level, message, meta);
        }
    }

    /**
     * Log to console with colors
     * @private
     */
    _logToConsole(level, logEntry) {
        const colors = {
            error: '\x1b[31m', // Red
            warn: '\x1b[33m',  // Yellow
            info: '\x1b[36m',  // Cyan
            debug: '\x1b[37m', // White
            trace: '\x1b[90m'  // Gray
        };

        const reset = '\x1b[0m';
        const color = colors[level] || colors.info;

        if (this.config.enableJSON) {
            console.log(JSON.stringify(logEntry));
        } else {
            const timestamp = logEntry.timestamp;
            const levelStr = logEntry.level.padEnd(5);
            const message = logEntry.message;
            
            console.log(`${color}[${timestamp}] ${levelStr}${reset} ${message}`);
            
            // Log metadata if present
            const { timestamp: _, level: __, message: ___, ...meta } = logEntry;
            if (Object.keys(meta).length > 0) {
                console.log(`${color}  Meta:${reset}`, meta);
            }
        }
    }

    /**
     * Log to file
     * @private
     */
    _logToFile(logEntry) {
        try {
            const logLine = JSON.stringify(logEntry) + '\n';
            
            // Check file size and rotate if necessary
            this._rotateLogFile();
            
            // Append to log file
            fs.appendFileSync(this.logFilePath, logLine);
        } catch (error) {
            console.error('Failed to write to log file:', error.message);
        }
    }

    /**
     * Initialize file logging
     * @private
     */
    _initializeFileLogging() {
        try {
            // Create log directory if it doesn't exist
            if (!fs.existsSync(this.config.logDir)) {
                fs.mkdirSync(this.config.logDir, { recursive: true });
            }

            this.logFilePath = path.join(this.config.logDir, this.config.logFile);
        } catch (error) {
            console.error('Failed to initialize file logging:', error.message);
            this.config.enableFile = false;
        }
    }

    /**
     * Rotate log file if it's too large
     * @private
     */
    _rotateLogFile() {
        try {
            if (!fs.existsSync(this.logFilePath)) {
                return;
            }

            const stats = fs.statSync(this.logFilePath);
            if (stats.size < this.config.maxFileSize) {
                return;
            }

            // Rotate existing files
            for (let i = this.config.maxFiles - 1; i > 0; i--) {
                const oldFile = `${this.logFilePath}.${i}`;
                const newFile = `${this.logFilePath}.${i + 1}`;
                
                if (fs.existsSync(oldFile)) {
                    if (i === this.config.maxFiles - 1) {
                        fs.unlinkSync(oldFile); // Delete oldest file
                    } else {
                        fs.renameSync(oldFile, newFile);
                    }
                }
            }

            // Move current file to .1
            fs.renameSync(this.logFilePath, `${this.logFilePath}.1`);
        } catch (error) {
            console.error('Failed to rotate log file:', error.message);
        }
    }

    /**
     * Create a child logger with additional context
     * @param {Object} context - Additional context to include in all logs
     * @returns {EvolutionLogger} Child logger instance
     */
    child(context = {}) {
        const childLogger = new EvolutionLogger(this.config);
        
        // Override _log to include context
        const originalLog = childLogger._log.bind(childLogger);
        childLogger._log = (level, message, meta = {}) => {
            originalLog(level, message, { ...context, ...meta });
        };

        return childLogger;
    }

    /**
     * Set log level dynamically
     * @param {string} level - New log level
     */
    setLevel(level) {
        if (this.levels.hasOwnProperty(level)) {
            this.config.level = level;
            this.currentLevel = this.levels[level];
            this.info(`Log level changed to: ${level}`);
        } else {
            this.warn(`Invalid log level: ${level}`);
        }
    }

    /**
     * Get current log level
     * @returns {string} Current log level
     */
    getLevel() {
        return this.config.level;
    }

    /**
     * Flush any pending log writes
     */
    flush() {
        // For future implementation if using buffered logging
    }

    /**
     * Close logger and cleanup resources
     */
    close() {
        this.info('Logger shutting down');
        this.flush();
    }
}

// Create default logger instance
const defaultLogger = new EvolutionLogger({
    level: process.env.LOG_LEVEL || 'info',
    enableConsole: true,
    enableFile: process.env.NODE_ENV === 'production',
    logDir: process.env.LOG_DIR || './logs'
});

module.exports = {
    EvolutionLogger,
    logger: defaultLogger,
    createLogger: (options) => new EvolutionLogger(options)
};