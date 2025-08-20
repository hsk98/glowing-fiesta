/**
 * Enhanced Logger Utility
 * Provides structured logging with different levels and output formats
 */

const winston = require('winston');
const path = require('path');

class Logger {
  constructor(config = {}) {
    this.config = {
      level: config.level || process.env.LOG_LEVEL || 'info',
      format: config.format || 'json', // 'json', 'simple', 'detailed'
      enableConsole: config.enableConsole !== false,
      enableFile: config.enableFile !== false,
      enableHttp: config.enableHttp || false,
      
      // File logging configuration
      logDir: config.logDir || path.join(process.cwd(), 'logs'),
      maxFileSize: config.maxFileSize || '20MB',
      maxFiles: config.maxFiles || 5,
      
      // HTTP logging configuration
      httpEndpoint: config.httpEndpoint,
      httpHeaders: config.httpHeaders || {},
      
      // Context information
      service: config.service || 'whatsapp-bitrix-integration',
      environment: config.environment || process.env.NODE_ENV || 'development',
      version: config.version || process.env.APP_VERSION || '1.0.0',
      
      // Performance logging
      enablePerformanceLogging: config.enablePerformanceLogging !== false,
      slowQueryThreshold: config.slowQueryThreshold || 1000, // ms
      
      ...config
    };

    this.winston = this._createWinstonLogger();
    this.performanceTimers = new Map();
  }

  /**
   * Create Winston logger instance
   * @private
   */
  _createWinstonLogger() {
    const formats = {
      timestamp: winston.format.timestamp(),
      errors: winston.format.errors({ stack: true }),
      json: winston.format.json(),
      simple: winston.format.simple(),
      detailed: winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `${timestamp} [${level.toUpperCase()}] ${message}${metaStr}`;
      })
    };

    // Create base format
    let format = winston.format.combine(
      formats.timestamp,
      formats.errors,
      winston.format.splat(),
      winston.format.json()
    );

    // Apply custom format
    switch (this.config.format) {
      case 'simple':
        format = winston.format.combine(
          formats.timestamp,
          formats.errors,
          formats.simple
        );
        break;
      case 'detailed':
        format = winston.format.combine(
          formats.timestamp,
          formats.errors,
          formats.detailed
        );
        break;
      case 'json':
      default:
        format = winston.format.combine(
          formats.timestamp,
          formats.errors,
          winston.format.splat(),
          winston.format.metadata({
            fillExcept: ['message', 'level', 'timestamp']
          }),
          winston.format.printf(({ timestamp, level, message, metadata }) => {
            const logEntry = {
              timestamp,
              level,
              message,
              service: this.config.service,
              environment: this.config.environment,
              version: this.config.version,
              ...metadata
            };
            return JSON.stringify(logEntry);
          })
        );
        break;
    }

    const transports = [];

    // Console transport
    if (this.config.enableConsole) {
      transports.push(new winston.transports.Console({
        level: this.config.level,
        format: this.config.format === 'json' ? 
          winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          ) : format
      }));
    }

    // File transports
    if (this.config.enableFile) {
      // Ensure log directory exists
      const fs = require('fs');
      if (!fs.existsSync(this.config.logDir)) {
        fs.mkdirSync(this.config.logDir, { recursive: true });
      }

      // Combined log file
      transports.push(new winston.transports.File({
        filename: path.join(this.config.logDir, 'combined.log'),
        level: this.config.level,
        format: format,
        maxsize: this.config.maxFileSize,
        maxFiles: this.config.maxFiles,
        tailable: true
      }));

      // Error log file
      transports.push(new winston.transports.File({
        filename: path.join(this.config.logDir, 'error.log'),
        level: 'error',
        format: format,
        maxsize: this.config.maxFileSize,
        maxFiles: this.config.maxFiles,
        tailable: true
      }));

      // Access log file for HTTP-like logs
      transports.push(new winston.transports.File({
        filename: path.join(this.config.logDir, 'access.log'),
        level: 'http',
        format: format,
        maxsize: this.config.maxFileSize,
        maxFiles: this.config.maxFiles,
        tailable: true
      }));
    }

    // HTTP transport
    if (this.config.enableHttp && this.config.httpEndpoint) {
      transports.push(new winston.transports.Http({
        host: this.config.httpEndpoint,
        level: this.config.level,
        format: format,
        headers: this.config.httpHeaders
      }));
    }

    return winston.createLogger({
      level: this.config.level,
      format: format,
      transports: transports,
      exitOnError: false,
      handleExceptions: true,
      handleRejections: true
    });
  }

  /**
   * Debug level logging
   */
  debug(message, meta = {}) {
    this.winston.debug(message, this._enrichMeta(meta));
  }

  /**
   * Info level logging
   */
  info(message, meta = {}) {
    this.winston.info(message, this._enrichMeta(meta));
  }

  /**
   * Warning level logging
   */
  warn(message, meta = {}) {
    this.winston.warn(message, this._enrichMeta(meta));
  }

  /**
   * Error level logging
   */
  error(message, error = null, meta = {}) {
    const enrichedMeta = this._enrichMeta(meta);
    
    if (error) {
      if (error instanceof Error) {
        enrichedMeta.error = {
          name: error.name,
          message: error.message,
          stack: error.stack,
          code: error.code,
          status: error.status
        };
      } else {
        enrichedMeta.error = error;
      }
    }
    
    this.winston.error(message, enrichedMeta);
  }

  /**
   * HTTP/Access level logging
   */
  http(message, meta = {}) {
    this.winston.http(message, this._enrichMeta(meta));
  }

  /**
   * Performance logging - start timer
   */
  startTimer(label, meta = {}) {
    if (!this.config.enablePerformanceLogging) return;

    const timerId = `${label}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.performanceTimers.set(timerId, {
      label,
      startTime: process.hrtime.bigint(),
      meta: this._enrichMeta(meta)
    });
    
    return timerId;
  }

  /**
   * Performance logging - end timer
   */
  endTimer(timerId, additionalMeta = {}) {
    if (!this.config.enablePerformanceLogging || !timerId) return;

    const timer = this.performanceTimers.get(timerId);
    if (!timer) return;

    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - timer.startTime) / 1000000; // Convert to milliseconds

    const meta = {
      ...timer.meta,
      ...additionalMeta,
      performance: {
        duration: duration,
        label: timer.label,
        slow: duration > this.config.slowQueryThreshold
      }
    };

    const level = duration > this.config.slowQueryThreshold ? 'warn' : 'debug';
    this.winston[level](`Performance: ${timer.label} completed in ${duration.toFixed(2)}ms`, meta);

    this.performanceTimers.delete(timerId);
    return duration;
  }

  /**
   * Log database query performance
   */
  logQuery(query, duration, meta = {}) {
    const enrichedMeta = this._enrichMeta({
      ...meta,
      database: {
        query: query.length > 1000 ? query.substring(0, 1000) + '...' : query,
        duration: duration,
        slow: duration > this.config.slowQueryThreshold
      }
    });

    const level = duration > this.config.slowQueryThreshold ? 'warn' : 'debug';
    this.winston[level](`Database query completed in ${duration}ms`, enrichedMeta);
  }

  /**
   * Log HTTP request/response
   */
  logRequest(req, res, meta = {}) {
    const enrichedMeta = this._enrichMeta({
      ...meta,
      request: {
        method: req.method,
        url: req.url,
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        requestId: req.id || req.requestId
      },
      response: {
        statusCode: res.statusCode,
        contentLength: res.get('Content-Length')
      }
    });

    this.http(`${req.method} ${req.url} ${res.statusCode}`, enrichedMeta);
  }

  /**
   * Log queue job processing
   */
  logJob(jobName, jobId, status, duration = null, meta = {}) {
    const enrichedMeta = this._enrichMeta({
      ...meta,
      job: {
        name: jobName,
        id: jobId,
        status: status,
        duration: duration
      }
    });

    const level = status === 'failed' ? 'error' : status === 'completed' ? 'info' : 'debug';
    this.winston[level](`Job ${jobName}:${jobId} ${status}`, enrichedMeta);
  }

  /**
   * Log API call (external services)
   */
  logApiCall(service, endpoint, method, statusCode, duration, meta = {}) {
    const enrichedMeta = this._enrichMeta({
      ...meta,
      api: {
        service: service,
        endpoint: endpoint,
        method: method,
        statusCode: statusCode,
        duration: duration,
        success: statusCode >= 200 && statusCode < 300
      }
    });

    const level = statusCode >= 400 ? 'error' : statusCode >= 300 ? 'warn' : 'debug';
    this.winston[level](`API call ${service} ${method} ${endpoint} ${statusCode}`, enrichedMeta);
  }

  /**
   * Log security events
   */
  logSecurity(event, severity = 'info', meta = {}) {
    const enrichedMeta = this._enrichMeta({
      ...meta,
      security: {
        event: event,
        severity: severity,
        timestamp: new Date().toISOString()
      }
    });

    const level = severity === 'critical' ? 'error' : severity === 'high' ? 'warn' : 'info';
    this.winston[level](`Security: ${event}`, enrichedMeta);
  }

  /**
   * Log business events
   */
  logBusiness(event, entity, action, meta = {}) {
    const enrichedMeta = this._enrichMeta({
      ...meta,
      business: {
        event: event,
        entity: entity,
        action: action,
        timestamp: new Date().toISOString()
      }
    });

    this.info(`Business: ${event} - ${entity} ${action}`, enrichedMeta);
  }

  /**
   * Create child logger with additional context
   */
  child(context) {
    const childLogger = Object.create(this);
    childLogger._childContext = { ...this._childContext, ...context };
    return childLogger;
  }

  /**
   * Get current log level
   */
  getLevel() {
    return this.winston.level;
  }

  /**
   * Set log level
   */
  setLevel(level) {
    this.winston.level = level;
    this.winston.transports.forEach(transport => {
      transport.level = level;
    });
  }

  /**
   * Enrich metadata with context information
   * @private
   */
  _enrichMeta(meta = {}) {
    return {
      ...meta,
      ...this._childContext,
      pid: process.pid,
      hostname: require('os').hostname(),
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Close logger and clean up resources
   */
  async close() {
    return new Promise((resolve) => {
      this.winston.close(() => {
        // Clear performance timers
        this.performanceTimers.clear();
        resolve();
      });
    });
  }
}

// Export singleton instance and class
const defaultLogger = new Logger();

module.exports = {
  Logger,
  logger: defaultLogger,
  createLogger: (config) => new Logger(config)
};