/**
 * Bitrix24 Integration Configuration
 * Centralized configuration management for Bitrix24 service
 */

/**
 * Default configuration values
 */
const DEFAULT_CONFIG = {
    // API Configuration
    timeout: 30000, // 30 seconds
    retryAttempts: 3,
    retryDelay: 1000, // 1 second
    rateLimit: 2, // requests per second (Bitrix24 limit)
    
    // Rate Limiter Configuration
    rateLimiter: {
        requestsPerSecond: 2,
        burstLimit: 5,
        windowSizeMs: 1000,
        maxQueueSize: 1000,
        queueTimeout: 30000,
        maxRetries: 3,
        baseRetryDelay: 1000,
        maxRetryDelay: 30000,
        jitterFactor: 0.1,
        enableExponentialBackoff: true,
        backoffMultiplier: 2,
        enableJitter: true,
        enableCircuitBreaker: true,
        failureThreshold: 5,
        circuitBreakerTimeout: 60000
    },
    
    // Contact Matcher Configuration
    contactMatcher: {
        enableFuzzyMatching: true,
        countryCode: '971', // UAE default
        maxSearchResults: 10,
        cacheTimeout: 300000, // 5 minutes
        enableCaching: true,
        exactMatchScore: 100,
        formatMatchScore: 90,
        partialMatchScore: 70,
        minMatchScore: 80
    },
    
    // Lead Creator Configuration
    leadCreator: {
        defaultSource: 'WHATSAPP',
        defaultStatus: 'NEW',
        enableDeduplication: true,
        autoAssignment: false,
        defaultAssignedUser: null,
        enableFieldMapping: true,
        titleTemplate: 'WhatsApp Lead - {name}',
        fallbackTitle: 'WhatsApp Lead',
        addFirstMessageComment: true,
        addSourceComment: true,
        commentTemplate: 'Initial WhatsApp message: {message}',
        duplicateCheckWindow: 24 * 60 * 60 * 1000, // 24 hours
        duplicateAction: 'update' // 'update', 'skip', 'create'
    },
    
    // Service Configuration
    service: {
        enableRateLimiting: true,
        enableContactMatching: true,
        enableAutoLeadCreation: true,
        logLevel: 'info'
    }
};

/**
 * Environment variable mappings
 */
const ENV_MAPPINGS = {
    // Bitrix24 OAuth
    'BITRIX24_PORTAL_URL': 'portalUrl',
    'BITRIX24_CLIENT_ID': 'clientId',
    'BITRIX24_CLIENT_SECRET': 'clientSecret',
    'BITRIX24_ACCESS_TOKEN': 'accessToken',
    'BITRIX24_REFRESH_TOKEN': 'refreshToken',
    
    // API Configuration
    'BITRIX24_TIMEOUT': 'timeout',
    'BITRIX24_RETRY_ATTEMPTS': 'retryAttempts',
    'BITRIX24_RETRY_DELAY': 'retryDelay',
    'BITRIX24_RATE_LIMIT': 'rateLimit',
    
    // Feature Flags
    'BITRIX24_ENABLE_RATE_LIMITING': 'service.enableRateLimiting',
    'BITRIX24_ENABLE_CONTACT_MATCHING': 'service.enableContactMatching',
    'BITRIX24_ENABLE_AUTO_LEAD_CREATION': 'service.enableAutoLeadCreation',
    
    // Contact Matcher
    'BITRIX24_COUNTRY_CODE': 'contactMatcher.countryCode',
    'BITRIX24_ENABLE_FUZZY_MATCHING': 'contactMatcher.enableFuzzyMatching',
    'BITRIX24_MIN_MATCH_SCORE': 'contactMatcher.minMatchScore',
    
    // Lead Creator
    'BITRIX24_DEFAULT_SOURCE': 'leadCreator.defaultSource',
    'BITRIX24_DEFAULT_STATUS': 'leadCreator.defaultStatus',
    'BITRIX24_ENABLE_DEDUPLICATION': 'leadCreator.enableDeduplication',
    'BITRIX24_DUPLICATE_ACTION': 'leadCreator.duplicateAction',
    'BITRIX24_AUTO_ASSIGNMENT': 'leadCreator.autoAssignment',
    'BITRIX24_DEFAULT_ASSIGNED_USER': 'leadCreator.defaultAssignedUser',
    
    // Logging
    'BITRIX24_LOG_LEVEL': 'service.logLevel'
};

/**
 * Configuration validator
 */
class ConfigValidator {
    /**
     * Validate Bitrix24 configuration
     * @param {Object} config - Configuration object
     * @returns {Object} Validation result
     */
    static validate(config) {
        const errors = [];
        const warnings = [];
        
        // Required fields
        const requiredFields = ['portalUrl'];
        for (const field of requiredFields) {
            if (!config[field]) {
                errors.push(`Missing required field: ${field}`);
            }
        }
        
        // Validate portal URL format
        if (config.portalUrl && !this._isValidPortalUrl(config.portalUrl)) {
            errors.push('Invalid portal URL format. Expected: https://company.bitrix24.com or company.bitrix24.com');
        }
        
        // Validate authentication
        if (!config.accessToken) {
            warnings.push('No access token provided. Authentication may fail.');
        }
        
        // Validate rate limiting
        if (config.rateLimit && (config.rateLimit < 0.1 || config.rateLimit > 10)) {
            warnings.push('Rate limit should be between 0.1 and 10 requests per second');
        }
        
        // Validate timeout
        if (config.timeout && (config.timeout < 1000 || config.timeout > 300000)) {
            warnings.push('Timeout should be between 1 second and 5 minutes');
        }
        
        // Validate retry attempts
        if (config.retryAttempts && (config.retryAttempts < 0 || config.retryAttempts > 10)) {
            warnings.push('Retry attempts should be between 0 and 10');
        }
        
        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    }
    
    /**
     * Validate portal URL format
     * @private
     */
    static _isValidPortalUrl(url) {
        const patterns = [
            /^https?:\/\/[a-zA-Z0-9-]+\.bitrix24\.(com|de|eu|ru|pl|fr|br|es|it|ua|by|kz|in)$/,
            /^[a-zA-Z0-9-]+\.bitrix24\.(com|de|eu|ru|pl|fr|br|es|it|ua|by|kz|in)$/
        ];
        
        return patterns.some(pattern => pattern.test(url));
    }
}

/**
 * Configuration manager
 */
class ConfigManager {
    /**
     * Load configuration from multiple sources
     * @param {Object} userConfig - User-provided configuration
     * @returns {Object} Merged configuration
     */
    static load(userConfig = {}) {
        // Start with default configuration
        let config = this._deepClone(DEFAULT_CONFIG);
        
        // Apply environment variables
        config = this._applyEnvironmentVariables(config);
        
        // Apply user configuration (highest priority)
        config = this._deepMerge(config, userConfig);
        
        // Validate the final configuration
        const validation = ConfigValidator.validate(config);
        
        if (!validation.valid) {
            throw new Error(`Configuration validation failed: ${validation.errors.join(', ')}`);
        }
        
        if (validation.warnings.length > 0) {
            console.warn('[Bitrix24Config] Configuration warnings:', validation.warnings);
        }
        
        return config;
    }
    
    /**
     * Get configuration template for documentation
     * @returns {Object} Configuration template
     */
    static getTemplate() {
        return {
            // Required OAuth credentials
            portalUrl: 'https://company.bitrix24.com',
            clientId: 'your_client_id',
            clientSecret: 'your_client_secret',
            accessToken: 'your_access_token',
            refreshToken: 'your_refresh_token',
            
            // Optional API settings
            timeout: 30000,
            retryAttempts: 3,
            retryDelay: 1000,
            rateLimit: 2,
            
            // Feature flags
            enableRateLimiting: true,
            enableContactMatching: true,
            enableAutoLeadCreation: true,
            
            // Contact matching settings
            countryCode: '971',
            enableFuzzyMatching: true,
            minMatchScore: 80,
            
            // Lead creation settings
            defaultSource: 'WHATSAPP',
            defaultStatus: 'NEW',
            enableDeduplication: true,
            duplicateAction: 'update',
            autoAssignment: false,
            defaultAssignedUser: null,
            
            // Custom field mappings
            customFieldMappings: {
                // 'whatsappField': 'BITRIX24_FIELD'
            },
            
            // Advanced settings
            rateLimiter: {
                requestsPerSecond: 2,
                maxQueueSize: 1000,
                enableCircuitBreaker: true
            },
            
            // Logging
            logger: console, // or custom logger instance
            logLevel: 'info'
        };
    }
    
    /**
     * Apply environment variables to configuration
     * @private
     */
    static _applyEnvironmentVariables(config) {
        for (const [envVar, configPath] of Object.entries(ENV_MAPPINGS)) {
            const envValue = process.env[envVar];
            if (envValue !== undefined) {
                this._setNestedProperty(config, configPath, this._parseEnvValue(envValue));
            }
        }
        
        return config;
    }
    
    /**
     * Parse environment variable value
     * @private
     */
    static _parseEnvValue(value) {
        // Boolean values
        if (value === 'true') return true;
        if (value === 'false') return false;
        
        // Numeric values
        if (/^\d+$/.test(value)) return parseInt(value, 10);
        if (/^\d+\.\d+$/.test(value)) return parseFloat(value);
        
        // String values
        return value;
    }
    
    /**
     * Set nested property in object
     * @private
     */
    static _setNestedProperty(obj, path, value) {
        const keys = path.split('.');
        let current = obj;
        
        for (let i = 0; i < keys.length - 1; i++) {
            const key = keys[i];
            if (!(key in current)) {
                current[key] = {};
            }
            current = current[key];
        }
        
        current[keys[keys.length - 1]] = value;
    }
    
    /**
     * Deep merge objects
     * @private
     */
    static _deepMerge(target, source) {
        const result = this._deepClone(target);
        
        for (const key in source) {
            if (source.hasOwnProperty(key)) {
                if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                    result[key] = this._deepMerge(result[key] || {}, source[key]);
                } else {
                    result[key] = source[key];
                }
            }
        }
        
        return result;
    }
    
    /**
     * Deep clone object
     * @private
     */
    static _deepClone(obj) {
        if (obj === null || typeof obj !== 'object') {
            return obj;
        }
        
        if (obj instanceof Date) {
            return new Date(obj.getTime());
        }
        
        if (Array.isArray(obj)) {
            return obj.map(item => this._deepClone(item));
        }
        
        const cloned = {};
        for (const key in obj) {
            if (obj.hasOwnProperty(key)) {
                cloned[key] = this._deepClone(obj[key]);
            }
        }
        
        return cloned;
    }
}

/**
 * Create logger factory based on configuration
 */
class LoggerFactory {
    /**
     * Create logger instance
     * @param {Object} config - Logger configuration
     * @returns {Object} Logger instance
     */
    static create(config = {}) {
        const logLevel = config.logLevel || 'info';
        const prefix = config.prefix || '[Bitrix24]';
        
        const levels = {
            debug: 0,
            info: 1,
            warn: 2,
            error: 3
        };
        
        const currentLevel = levels[logLevel] || levels.info;
        
        return {
            debug: (...args) => {
                if (currentLevel <= levels.debug) {
                    console.debug(prefix, ...args);
                }
            },
            info: (...args) => {
                if (currentLevel <= levels.info) {
                    console.info(prefix, ...args);
                }
            },
            warn: (...args) => {
                if (currentLevel <= levels.warn) {
                    console.warn(prefix, ...args);
                }
            },
            error: (...args) => {
                if (currentLevel <= levels.error) {
                    console.error(prefix, ...args);
                }
            }
        };
    }
}

module.exports = {
    DEFAULT_CONFIG,
    ENV_MAPPINGS,
    ConfigValidator,
    ConfigManager,
    LoggerFactory
};