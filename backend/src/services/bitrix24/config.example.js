/**
 * Bitrix24 Integration Configuration Example
 * Copy this file and customize for your environment
 */

const { ConfigManager } = require('./config');

// Example configuration for production environment
const productionConfig = {
    // Required OAuth credentials (get these from your Bitrix24 application)
    portalUrl: 'https://yourcompany.bitrix24.com',
    clientId: 'your_client_id_here',
    clientSecret: 'your_client_secret_here',
    accessToken: 'your_access_token_here',
    refreshToken: 'your_refresh_token_here',
    
    // API Configuration
    timeout: 30000, // 30 seconds
    retryAttempts: 3,
    retryDelay: 1000, // 1 second base delay
    rateLimit: 2, // 2 requests per second (Bitrix24 limit)
    
    // Feature Configuration
    enableRateLimiting: true,
    enableContactMatching: true,
    enableAutoLeadCreation: true,
    
    // Contact Matching Configuration
    countryCode: '971', // UAE country code
    enableFuzzyMatching: true,
    minMatchScore: 80, // Minimum confidence score for contact matches
    
    // Lead Creation Configuration
    defaultSource: 'WHATSAPP',
    defaultStatus: 'NEW',
    enableDeduplication: true,
    duplicateAction: 'update', // 'update', 'skip', or 'create'
    autoAssignment: true,
    defaultAssignedUser: '1', // User ID for auto-assignment
    
    // Custom Field Mappings (optional)
    customFieldMappings: {
        'whatsappInstanceId': 'UF_CRM_WHATSAPP_INSTANCE',
        'conversationId': 'UF_CRM_CONVERSATION_ID'
    },
    
    // Advanced Rate Limiter Configuration
    rateLimiter: {
        requestsPerSecond: 2,
        burstLimit: 5, // Allow short bursts
        maxQueueSize: 1000,
        queueTimeout: 30000, // 30 seconds
        enableCircuitBreaker: true,
        failureThreshold: 5,
        circuitBreakerTimeout: 60000 // 1 minute
    },
    
    // Lead Creator Advanced Configuration
    leadCreator: {
        titleTemplate: 'WhatsApp Lead - {name} ({phone})',
        fallbackTitle: 'WhatsApp Lead',
        addFirstMessageComment: true,
        addSourceComment: true,
        commentTemplate: 'Initial message: {message}',
        duplicateCheckWindow: 24 * 60 * 60 * 1000, // 24 hours
        enableFieldMapping: true
    },
    
    // Contact Matcher Advanced Configuration
    contactMatcher: {
        maxSearchResults: 10,
        cacheTimeout: 300000, // 5 minutes
        enableCaching: true,
        exactMatchScore: 100,
        formatMatchScore: 90,
        partialMatchScore: 70
    },
    
    // Logging Configuration
    logLevel: 'info' // 'debug', 'info', 'warn', 'error'
};

// Example configuration for development environment
const developmentConfig = {
    portalUrl: 'https://yourdevportal.bitrix24.com',
    clientId: 'dev_client_id',
    clientSecret: 'dev_client_secret',
    accessToken: 'dev_access_token',
    refreshToken: 'dev_refresh_token',
    
    // More lenient settings for development
    timeout: 60000, // 1 minute for debugging
    retryAttempts: 1, // Fail fast in development
    logLevel: 'debug',
    
    // Disable some features for testing
    enableRateLimiting: false,
    enableDeduplication: false,
    
    // Test-specific settings
    duplicateAction: 'create', // Always create new leads in dev
    countryCode: '1' // US for testing
};

// Example configuration using environment variables
const envConfig = {
    // These will be automatically loaded from environment variables:
    // BITRIX24_PORTAL_URL
    // BITRIX24_CLIENT_ID
    // BITRIX24_CLIENT_SECRET
    // BITRIX24_ACCESS_TOKEN
    // BITRIX24_REFRESH_TOKEN
    
    // Override specific settings
    enableAutoLeadCreation: process.env.NODE_ENV === 'production',
    logLevel: process.env.NODE_ENV === 'development' ? 'debug' : 'info'
};

// Usage examples:

// 1. Load production configuration
function getProductionConfig() {
    return ConfigManager.load(productionConfig);
}

// 2. Load development configuration
function getDevelopmentConfig() {
    return ConfigManager.load(developmentConfig);
}

// 3. Load configuration from environment variables
function getEnvironmentConfig() {
    return ConfigManager.load(envConfig);
}

// 4. Load configuration based on NODE_ENV
function getConfig() {
    const environment = process.env.NODE_ENV || 'development';
    
    switch (environment) {
        case 'production':
            return getProductionConfig();
        case 'development':
            return getDevelopmentConfig();
        case 'test':
            return ConfigManager.load({
                portalUrl: 'https://test.bitrix24.com',
                enableRateLimiting: false,
                logLevel: 'error'
            });
        default:
            return getEnvironmentConfig();
    }
}

// 5. Validate configuration before use
function validateAndGetConfig(userConfig) {
    try {
        const config = ConfigManager.load(userConfig);
        console.log('✅ Configuration loaded successfully');
        return config;
    } catch (error) {
        console.error('❌ Configuration validation failed:', error.message);
        throw error;
    }
}

module.exports = {
    productionConfig,
    developmentConfig,
    envConfig,
    getProductionConfig,
    getDevelopmentConfig,
    getEnvironmentConfig,
    getConfig,
    validateAndGetConfig
};