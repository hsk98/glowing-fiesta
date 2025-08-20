/**
 * Evolution API Configuration Manager
 * Centralized configuration management for Evolution API integration
 */

const path = require('path');
const fs = require('fs');

class EvolutionConfig {
    constructor(options = {}) {
        this.configFile = options.configFile || process.env.EVOLUTION_CONFIG_FILE;
        this.environment = options.environment || process.env.NODE_ENV || 'development';
        
        // Default configuration
        this.defaults = {
            // Evolution API settings
            evolutionApi: {
                baseUrl: 'http://localhost:8080',
                globalApiKey: null,
                timeout: 30000,
                retryAttempts: 3,
                retryDelay: 1000,
                healthCheckInterval: 60000
            },

            // Webhook settings
            webhook: {
                secret: null,
                validateSignature: true,
                baseUrl: 'http://localhost:3001',
                path: '/api/webhooks/evolution',
                timeout: 30000
            },

            // Instance management
            instances: {
                statusCheckInterval: 30000,
                reconnectInterval: 60000,
                maxReconnectAttempts: 5,
                qrCodeTimeout: 300000,
                heartbeatInterval: 120000,
                autoReconnect: true,
                maxInstances: 100
            },

            // Default instance settings
            defaultInstanceSettings: {
                rejectCall: true,
                msgCall: 'I cannot answer calls at the moment.',
                groupsIgnore: false,
                alwaysOnline: true,
                readMessages: false,
                readStatus: false,
                syncFullHistory: false,
                webhookByEvents: true,
                webhookBase64: false,
                events: [
                    'APPLICATION_STARTUP',
                    'QRCODE_UPDATED',
                    'CONNECTION_UPDATE',
                    'MESSAGES_UPSERT',
                    'MESSAGES_UPDATE',
                    'SEND_MESSAGE',
                    'CALL_RECEIVED'
                ]
            },

            // Message handling
            messages: {
                maxRetries: 3,
                retryDelay: 2000,
                timeout: 15000,
                maxMediaSize: 64 * 1024 * 1024, // 64MB
                allowedMediaTypes: [
                    'image/jpeg',
                    'image/png',
                    'image/gif',
                    'video/mp4',
                    'video/quicktime',
                    'audio/mpeg',
                    'audio/wav',
                    'audio/ogg',
                    'application/pdf',
                    'application/msword',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'text/plain'
                ]
            },

            // Security settings
            security: {
                rateLimiting: {
                    windowMs: 15 * 60 * 1000, // 15 minutes
                    maxRequests: 1000,
                    skipSuccessfulRequests: false
                },
                ipWhitelist: [],
                enableEncryption: false,
                encryptionKey: null
            },

            // Logging configuration
            logging: {
                level: 'info',
                enableConsole: true,
                enableFile: false,
                logDir: './logs',
                logFile: 'evolution-api.log',
                maxFileSize: 10 * 1024 * 1024, // 10MB
                maxFiles: 5,
                enableJSON: false
            },

            // Performance settings
            performance: {
                enableMetrics: true,
                metricsInterval: 60000,
                enableProfiling: false,
                maxMemoryUsage: 512 * 1024 * 1024, // 512MB
                maxCpuUsage: 80 // 80%
            },

            // Database settings (if applicable)
            database: {
                enableCaching: true,
                cacheTimeout: 300000, // 5 minutes
                maxCacheSize: 1000
            }
        };

        // Load configuration
        this.config = this._loadConfig();
        
        // Validate configuration
        this._validateConfig();
    }

    /**
     * Get configuration value by path
     * @param {string} path - Configuration path (e.g., 'evolutionApi.baseUrl')
     * @param {*} defaultValue - Default value if not found
     * @returns {*} Configuration value
     */
    get(path, defaultValue = null) {
        return this._getNestedValue(this.config, path, defaultValue);
    }

    /**
     * Set configuration value by path
     * @param {string} path - Configuration path
     * @param {*} value - Value to set
     */
    set(path, value) {
        this._setNestedValue(this.config, path, value);
    }

    /**
     * Get Evolution API configuration
     * @returns {Object} Evolution API config
     */
    getEvolutionApiConfig() {
        return {
            baseUrl: this.get('evolutionApi.baseUrl'),
            globalApiKey: this.get('evolutionApi.globalApiKey'),
            timeout: this.get('evolutionApi.timeout'),
            retryAttempts: this.get('evolutionApi.retryAttempts'),
            retryDelay: this.get('evolutionApi.retryDelay')
        };
    }

    /**
     * Get webhook configuration
     * @returns {Object} Webhook config
     */
    getWebhookConfig() {
        return {
            secret: this.get('webhook.secret'),
            validateSignature: this.get('webhook.validateSignature'),
            baseUrl: this.get('webhook.baseUrl'),
            path: this.get('webhook.path'),
            timeout: this.get('webhook.timeout'),
            fullUrl: this.get('webhook.baseUrl') + this.get('webhook.path')
        };
    }

    /**
     * Get instance management configuration
     * @returns {Object} Instance management config
     */
    getInstanceConfig() {
        return {
            statusCheckInterval: this.get('instances.statusCheckInterval'),
            reconnectInterval: this.get('instances.reconnectInterval'),
            maxReconnectAttempts: this.get('instances.maxReconnectAttempts'),
            qrCodeTimeout: this.get('instances.qrCodeTimeout'),
            heartbeatInterval: this.get('instances.heartbeatInterval'),
            autoReconnect: this.get('instances.autoReconnect'),
            maxInstances: this.get('instances.maxInstances')
        };
    }

    /**
     * Get default instance settings
     * @returns {Object} Default instance settings
     */
    getDefaultInstanceSettings() {
        return { ...this.get('defaultInstanceSettings') };
    }

    /**
     * Get message configuration
     * @returns {Object} Message config
     */
    getMessageConfig() {
        return {
            maxRetries: this.get('messages.maxRetries'),
            retryDelay: this.get('messages.retryDelay'),
            timeout: this.get('messages.timeout'),
            maxMediaSize: this.get('messages.maxMediaSize'),
            allowedMediaTypes: this.get('messages.allowedMediaTypes')
        };
    }

    /**
     * Get logging configuration
     * @returns {Object} Logging config
     */
    getLoggingConfig() {
        return {
            level: this.get('logging.level'),
            enableConsole: this.get('logging.enableConsole'),
            enableFile: this.get('logging.enableFile'),
            logDir: this.get('logging.logDir'),
            logFile: this.get('logging.logFile'),
            maxFileSize: this.get('logging.maxFileSize'),
            maxFiles: this.get('logging.maxFiles'),
            enableJSON: this.get('logging.enableJSON')
        };
    }

    /**
     * Get security configuration
     * @returns {Object} Security config
     */
    getSecurityConfig() {
        return {
            rateLimiting: this.get('security.rateLimiting'),
            ipWhitelist: this.get('security.ipWhitelist'),
            enableEncryption: this.get('security.enableEncryption'),
            encryptionKey: this.get('security.encryptionKey')
        };
    }

    /**
     * Check if feature is enabled
     * @param {string} feature - Feature name
     * @returns {boolean} Whether feature is enabled
     */
    isFeatureEnabled(feature) {
        switch (feature) {
            case 'encryption':
                return this.get('security.enableEncryption', false);
            case 'metrics':
                return this.get('performance.enableMetrics', true);
            case 'profiling':
                return this.get('performance.enableProfiling', false);
            case 'caching':
                return this.get('database.enableCaching', true);
            case 'autoReconnect':
                return this.get('instances.autoReconnect', true);
            default:
                return false;
        }
    }

    /**
     * Validate media type
     * @param {string} mimeType - MIME type to validate
     * @returns {boolean} Whether media type is allowed
     */
    isMediaTypeAllowed(mimeType) {
        const allowedTypes = this.get('messages.allowedMediaTypes', []);
        return allowedTypes.includes(mimeType);
    }

    /**
     * Validate media size
     * @param {number} size - File size in bytes
     * @returns {boolean} Whether size is within limits
     */
    isMediaSizeAllowed(size) {
        const maxSize = this.get('messages.maxMediaSize', 64 * 1024 * 1024);
        return size <= maxSize;
    }

    /**
     * Get environment-specific configuration
     * @returns {Object} Environment config
     */
    getEnvironmentConfig() {
        const configs = {
            development: {
                'evolutionApi.baseUrl': process.env.EVOLUTION_API_URL || 'http://localhost:8080',
                'logging.level': 'debug',
                'logging.enableConsole': true,
                'logging.enableFile': false,
                'instances.autoReconnect': true,
                'performance.enableMetrics': false
            },
            staging: {
                'evolutionApi.baseUrl': process.env.EVOLUTION_API_URL,
                'logging.level': 'info',
                'logging.enableConsole': true,
                'logging.enableFile': true,
                'instances.autoReconnect': true,
                'performance.enableMetrics': true
            },
            production: {
                'evolutionApi.baseUrl': process.env.EVOLUTION_API_URL,
                'logging.level': 'warn',
                'logging.enableConsole': false,
                'logging.enableFile': true,
                'instances.autoReconnect': true,
                'performance.enableMetrics': true,
                'security.enableEncryption': true
            }
        };

        return configs[this.environment] || configs.development;
    }

    /**
     * Reload configuration from file
     */
    reload() {
        this.config = this._loadConfig();
        this._validateConfig();
    }

    /**
     * Save current configuration to file
     * @param {string} filePath - File path to save to
     */
    save(filePath = null) {
        const saveToFile = filePath || this.configFile;
        if (saveToFile) {
            try {
                fs.writeFileSync(saveToFile, JSON.stringify(this.config, null, 2));
            } catch (error) {
                throw new Error(`Failed to save configuration: ${error.message}`);
            }
        }
    }

    /**
     * Load configuration from various sources
     * @private
     */
    _loadConfig() {
        let config = { ...this.defaults };

        // 1. Load from config file if specified
        if (this.configFile && fs.existsSync(this.configFile)) {
            try {
                const fileConfig = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
                config = this._mergeConfig(config, fileConfig);
            } catch (error) {
                console.warn(`Failed to load config file ${this.configFile}:`, error.message);
            }
        }

        // 2. Apply environment-specific overrides
        const envConfig = this.getEnvironmentConfig();
        for (const [path, value] of Object.entries(envConfig)) {
            this._setNestedValue(config, path, value);
        }

        // 3. Override with environment variables
        this._loadFromEnvironment(config);

        return config;
    }

    /**
     * Load configuration from environment variables
     * @private
     */
    _loadFromEnvironment(config) {
        const envMappings = {
            'EVOLUTION_API_URL': 'evolutionApi.baseUrl',
            'EVOLUTION_API_KEY': 'evolutionApi.globalApiKey',
            'EVOLUTION_API_TIMEOUT': 'evolutionApi.timeout',
            'EVOLUTION_WEBHOOK_SECRET': 'webhook.secret',
            'EVOLUTION_WEBHOOK_BASE_URL': 'webhook.baseUrl',
            'EVOLUTION_LOG_LEVEL': 'logging.level',
            'EVOLUTION_LOG_DIR': 'logging.logDir',
            'EVOLUTION_MAX_INSTANCES': 'instances.maxInstances',
            'EVOLUTION_AUTO_RECONNECT': 'instances.autoReconnect',
            'EVOLUTION_ENABLE_METRICS': 'performance.enableMetrics'
        };

        for (const [envVar, configPath] of Object.entries(envMappings)) {
            if (process.env[envVar] !== undefined) {
                let value = process.env[envVar];
                
                // Type conversion
                if (value === 'true') value = true;
                else if (value === 'false') value = false;
                else if (/^\d+$/.test(value)) value = parseInt(value, 10);
                else if (/^\d+\.\d+$/.test(value)) value = parseFloat(value);

                this._setNestedValue(config, configPath, value);
            }
        }
    }

    /**
     * Validate configuration
     * @private
     */
    _validateConfig() {
        const requiredFields = [
            'evolutionApi.baseUrl',
            'webhook.baseUrl'
        ];

        for (const field of requiredFields) {
            if (!this.get(field)) {
                throw new Error(`Required configuration field '${field}' is missing`);
            }
        }

        // Validate URLs
        try {
            new URL(this.get('evolutionApi.baseUrl'));
            new URL(this.get('webhook.baseUrl'));
        } catch (error) {
            throw new Error(`Invalid URL in configuration: ${error.message}`);
        }

        // Validate numeric values
        const numericFields = [
            'evolutionApi.timeout',
            'evolutionApi.retryAttempts',
            'instances.maxInstances',
            'messages.maxMediaSize'
        ];

        for (const field of numericFields) {
            const value = this.get(field);
            if (typeof value !== 'number' || value < 0) {
                throw new Error(`Configuration field '${field}' must be a positive number`);
            }
        }
    }

    /**
     * Get nested value from object
     * @private
     */
    _getNestedValue(obj, path, defaultValue = null) {
        const keys = path.split('.');
        let current = obj;

        for (const key of keys) {
            if (current && typeof current === 'object' && key in current) {
                current = current[key];
            } else {
                return defaultValue;
            }
        }

        return current;
    }

    /**
     * Set nested value in object
     * @private
     */
    _setNestedValue(obj, path, value) {
        const keys = path.split('.');
        let current = obj;

        for (let i = 0; i < keys.length - 1; i++) {
            const key = keys[i];
            if (!(key in current) || typeof current[key] !== 'object') {
                current[key] = {};
            }
            current = current[key];
        }

        current[keys[keys.length - 1]] = value;
    }

    /**
     * Deep merge two configuration objects
     * @private
     */
    _mergeConfig(base, override) {
        const result = { ...base };

        for (const [key, value] of Object.entries(override)) {
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                result[key] = this._mergeConfig(base[key] || {}, value);
            } else {
                result[key] = value;
            }
        }

        return result;
    }
}

// Create default config instance
const defaultConfig = new EvolutionConfig();

module.exports = {
    EvolutionConfig,
    config: defaultConfig,
    createConfig: (options) => new EvolutionConfig(options)
};