/**
 * Message Orchestrator Configuration
 * Main configuration file for the WhatsApp-Bitrix24 integration orchestrator
 */

require('dotenv').config();

const config = {
  // Environment
  environment: process.env.NODE_ENV || 'development',
  
  // Database Configuration
  database: {
    syncOnStart: process.env.DB_SYNC_ON_START === 'true',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 3306,
    username: process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'whatsapp_bitrix_integration',
    dialect: 'mysql',
    logging: process.env.DB_LOGGING === 'true',
    pool: {
      max: parseInt(process.env.DB_POOL_MAX) || 10,
      min: parseInt(process.env.DB_POOL_MIN) || 0,
      acquire: parseInt(process.env.DB_POOL_ACQUIRE) || 30000,
      idle: parseInt(process.env.DB_POOL_IDLE) || 10000
    }
  },

  // Redis Queue Configuration
  queue: {
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD || null,
      db: parseInt(process.env.REDIS_DB) || 0,
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 100,
      enableReadyCheck: false,
      maxLoadingTimeout: 1000
    },
    defaultJobOptions: {
      removeOnComplete: parseInt(process.env.QUEUE_REMOVE_ON_COMPLETE) || 100,
      removeOnFail: parseInt(process.env.QUEUE_REMOVE_ON_FAIL) || 50,
      attempts: parseInt(process.env.QUEUE_DEFAULT_ATTEMPTS) || 3,
      backoff: {
        type: 'exponential',
        delay: parseInt(process.env.QUEUE_BACKOFF_DELAY) || 2000
      }
    }
  },

  // Message Processor Configuration
  messageProcessor: {
    enableDeduplication: process.env.MSG_ENABLE_DEDUPLICATION !== 'false',
    enableAutoContactCreation: process.env.MSG_ENABLE_AUTO_CONTACT_CREATION !== 'false',
    enableBitrix24Sync: process.env.MSG_ENABLE_BITRIX24_SYNC !== 'false',
    deduplicationWindow: parseInt(process.env.MSG_DEDUPLICATION_WINDOW) || 60000, // 1 minute
  },

  // Contact Manager Configuration
  contactManager: {
    enableAutoMerging: process.env.CONTACT_ENABLE_AUTO_MERGING !== 'false',
    enableAutoEnrichment: process.env.CONTACT_ENABLE_AUTO_ENRICHMENT !== 'false',
    enablePhoneValidation: process.env.CONTACT_ENABLE_PHONE_VALIDATION !== 'false',
    enableDeduplication: process.env.CONTACT_ENABLE_DEDUPLICATION !== 'false',
    mergingConfidenceThreshold: parseFloat(process.env.CONTACT_MERGING_THRESHOLD) || 0.8
  },

  // Bitrix24 Configuration
  bitrix24: {
    portalUrl: process.env.BITRIX24_PORTAL_URL,
    clientId: process.env.BITRIX24_CLIENT_ID,
    clientSecret: process.env.BITRIX24_CLIENT_SECRET,
    accessToken: process.env.BITRIX24_ACCESS_TOKEN,
    refreshToken: process.env.BITRIX24_REFRESH_TOKEN,
    
    // Rate limiting
    enableRateLimiting: process.env.BITRIX24_ENABLE_RATE_LIMITING !== 'false',
    requestsPerSecond: parseInt(process.env.BITRIX24_REQUESTS_PER_SECOND) || 2,
    
    // Contact matching
    enableContactMatching: process.env.BITRIX24_ENABLE_CONTACT_MATCHING !== 'false',
    countryCode: process.env.BITRIX24_COUNTRY_CODE || '971',
    
    // Lead creation
    enableAutoLeadCreation: process.env.BITRIX24_ENABLE_AUTO_LEAD_CREATION !== 'false',
    defaultSource: process.env.BITRIX24_DEFAULT_SOURCE || 'WHATSAPP',
    duplicateAction: process.env.BITRIX24_DUPLICATE_ACTION || 'update'
  },

  // Health Check Configuration
  healthCheck: {
    enabled: process.env.HEALTH_CHECK_ENABLED !== 'false',
    interval: parseInt(process.env.HEALTH_CHECK_INTERVAL) || 60000, // 1 minute
    port: parseInt(process.env.HEALTH_CHECK_PORT) || 3001,
    endpoint: process.env.HEALTH_CHECK_ENDPOINT || '/health'
  },

  // Monitoring Configuration
  monitoring: {
    enabled: process.env.MONITORING_ENABLED !== 'false',
    metricsInterval: parseInt(process.env.MONITORING_METRICS_INTERVAL) || 300000, // 5 minutes
    metricsPort: parseInt(process.env.MONITORING_METRICS_PORT) || 9090,
    metricsEndpoint: process.env.MONITORING_METRICS_ENDPOINT || '/metrics'
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.LOG_FORMAT || 'json',
    enableConsole: process.env.LOG_ENABLE_CONSOLE !== 'false',
    enableFile: process.env.LOG_ENABLE_FILE !== 'false',
    enableHttp: process.env.LOG_ENABLE_HTTP === 'true',
    logDir: process.env.LOG_DIR || './logs',
    maxFileSize: process.env.LOG_MAX_FILE_SIZE || '20MB',
    maxFiles: parseInt(process.env.LOG_MAX_FILES) || 5,
    httpEndpoint: process.env.LOG_HTTP_ENDPOINT,
    service: 'whatsapp-bitrix-integration',
    environment: process.env.NODE_ENV || 'development',
    version: process.env.APP_VERSION || '1.0.0'
  },

  // Error Handling Configuration
  errorHandling: {
    enableErrorReporting: process.env.ERROR_ENABLE_REPORTING !== 'false',
    enableRecovery: process.env.ERROR_ENABLE_RECOVERY !== 'false',
    enableNotifications: process.env.ERROR_ENABLE_NOTIFICATIONS === 'true',
    maxRetryAttempts: parseInt(process.env.ERROR_MAX_RETRY_ATTEMPTS) || 3,
    retryDelay: parseInt(process.env.ERROR_RETRY_DELAY) || 1000,
    notificationThreshold: process.env.ERROR_NOTIFICATION_THRESHOLD || 'error',
    notificationEndpoint: process.env.ERROR_NOTIFICATION_ENDPOINT
  },

  // API Configuration (for webhook endpoints)
  api: {
    port: parseInt(process.env.API_PORT) || 3000,
    host: process.env.API_HOST || '0.0.0.0',
    cors: {
      enabled: process.env.API_CORS_ENABLED !== 'false',
      origin: process.env.API_CORS_ORIGIN || '*',
      credentials: process.env.API_CORS_CREDENTIALS === 'true'
    },
    rateLimit: {
      enabled: process.env.API_RATE_LIMIT_ENABLED !== 'false',
      windowMs: parseInt(process.env.API_RATE_LIMIT_WINDOW) || 900000, // 15 minutes
      max: parseInt(process.env.API_RATE_LIMIT_MAX) || 100 // requests per window
    },
    requestTimeout: parseInt(process.env.API_REQUEST_TIMEOUT) || 30000,
    bodyLimit: process.env.API_BODY_LIMIT || '10mb'
  },

  // Security Configuration
  security: {
    webhookSecret: process.env.WEBHOOK_SECRET,
    jwtSecret: process.env.JWT_SECRET,
    enableWebhookValidation: process.env.SECURITY_ENABLE_WEBHOOK_VALIDATION !== 'false',
    enableRequestLogging: process.env.SECURITY_ENABLE_REQUEST_LOGGING !== 'false',
    enableIpWhitelist: process.env.SECURITY_ENABLE_IP_WHITELIST === 'true',
    ipWhitelist: process.env.SECURITY_IP_WHITELIST ? process.env.SECURITY_IP_WHITELIST.split(',') : []
  }
};

// Environment-specific overrides
const environmentOverrides = {
  development: {
    database: {
      logging: true
    },
    logging: {
      level: 'debug',
      enableConsole: true
    },
    api: {
      cors: {
        origin: '*'
      }
    }
  },
  
  test: {
    database: {
      database: process.env.DB_NAME_TEST || 'whatsapp_bitrix_test',
      logging: false
    },
    logging: {
      level: 'error',
      enableConsole: false,
      enableFile: false
    },
    queue: {
      redis: {
        db: 1 // Use different Redis DB for tests
      }
    }
  },
  
  production: {
    database: {
      logging: false,
      pool: {
        max: 20,
        min: 5
      }
    },
    logging: {
      level: 'info',
      enableFile: true,
      enableHttp: process.env.LOG_ENABLE_HTTP === 'true'
    },
    monitoring: {
      enabled: true
    },
    security: {
      enableWebhookValidation: true,
      enableRequestLogging: true
    }
  }
};

// Apply environment-specific overrides
const environmentConfig = environmentOverrides[config.environment] || {};

function deepMerge(target, source) {
  for (const key in source) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      if (!target[key]) target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

const finalConfig = deepMerge(config, environmentConfig);

// Validation
function validateConfig(config) {
  const errors = [];

  // Required fields
  if (!config.database.host) errors.push('Database host is required');
  if (!config.database.username) errors.push('Database username is required');
  if (!config.database.database) errors.push('Database name is required');
  
  if (!config.queue.redis.host) errors.push('Redis host is required');
  
  // Bitrix24 validation (if enabled)
  if (config.bitrix24.enableRateLimiting && !config.bitrix24.portalUrl) {
    errors.push('Bitrix24 portal URL is required when Bitrix24 sync is enabled');
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }
}

// Validate configuration
validateConfig(finalConfig);

module.exports = finalConfig;