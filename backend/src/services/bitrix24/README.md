# Bitrix24 Integration Service

A comprehensive Node.js service for integrating WhatsApp with Bitrix24 CRM, featuring intelligent contact matching, automated lead creation, and robust rate limiting.

## Features

- **Complete Bitrix24 API Integration**: Authentication, CRUD operations, file uploads
- **Intelligent Contact Matching**: Multi-format phone number matching with fuzzy logic
- **Automated Lead Creation**: Convert WhatsApp contacts to Bitrix24 leads with deduplication
- **Advanced Rate Limiting**: Respect Bitrix24's 2 req/sec limit with circuit breaker pattern
- **Comprehensive Error Handling**: Custom error classes with recovery strategies
- **Flexible Configuration**: Environment variables, validation, and templates
- **Production Ready**: Extensive logging, monitoring, and health checks

## Quick Start

### Installation

```bash
npm install axios
# The service uses only axios as external dependency
```

### Basic Usage

```javascript
const { Bitrix24Service } = require('./services/bitrix24');

// Initialize with basic configuration
const bitrix24 = new Bitrix24Service({
    portalUrl: 'https://yourcompany.bitrix24.com',
    accessToken: 'your_access_token',
    refreshToken: 'your_refresh_token'
});

// Process WhatsApp message
const result = await bitrix24.processWhatsAppMessage({
    messageId: 'msg_123',
    from: '+971501234567',
    content: 'Hello, I need help with your service',
    timestamp: Date.now()
});

console.log('Processing result:', result);
```

### Advanced Configuration

```javascript
const { Bitrix24Service, ConfigManager } = require('./services/bitrix24');

// Load configuration with validation
const config = ConfigManager.load({
    portalUrl: process.env.BITRIX24_PORTAL_URL,
    accessToken: process.env.BITRIX24_ACCESS_TOKEN,
    refreshToken: process.env.BITRIX24_REFRESH_TOKEN,
    
    // Advanced settings
    enableAutoLeadCreation: true,
    enableDeduplication: true,
    duplicateAction: 'update',
    countryCode: '971',
    
    // Custom field mappings
    customFieldMappings: {
        'whatsappInstanceId': 'UF_CRM_WHATSAPP_INSTANCE'
    }
});

const bitrix24 = new Bitrix24Service(config);
```

## Configuration

### Environment Variables

```bash
# Required
BITRIX24_PORTAL_URL=https://yourcompany.bitrix24.com
BITRIX24_ACCESS_TOKEN=your_access_token
BITRIX24_REFRESH_TOKEN=your_refresh_token

# Optional OAuth (for token refresh)
BITRIX24_CLIENT_ID=your_client_id
BITRIX24_CLIENT_SECRET=your_client_secret

# Feature flags
BITRIX24_ENABLE_RATE_LIMITING=true
BITRIX24_ENABLE_CONTACT_MATCHING=true
BITRIX24_ENABLE_AUTO_LEAD_CREATION=true

# Contact matching
BITRIX24_COUNTRY_CODE=971
BITRIX24_MIN_MATCH_SCORE=80

# Lead creation
BITRIX24_DEFAULT_SOURCE=WHATSAPP
BITRIX24_DUPLICATE_ACTION=update
BITRIX24_AUTO_ASSIGNMENT=false

# Logging
BITRIX24_LOG_LEVEL=info
```

### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `portalUrl` | string | required | Bitrix24 portal URL |
| `accessToken` | string | required | OAuth access token |
| `refreshToken` | string | optional | OAuth refresh token |
| `enableAutoLeadCreation` | boolean | true | Auto-create leads from messages |
| `enableDeduplication` | boolean | true | Check for duplicate leads |
| `duplicateAction` | string | 'update' | Action for duplicates: 'update', 'skip', 'create' |
| `countryCode` | string | '971' | Default country code for phone matching |
| `minMatchScore` | number | 80 | Minimum confidence for contact matches |
| `logLevel` | string | 'info' | Log level: 'debug', 'info', 'warn', 'error' |

## API Reference

### Bitrix24Service

Main service class for Bitrix24 integration.

#### Methods

##### `processWhatsAppMessage(whatsappMessage)`

Process a WhatsApp message and create/update CRM entities.

```javascript
const result = await bitrix24.processWhatsAppMessage({
    messageId: 'msg_123',
    from: '+971501234567',
    content: 'Hello, I need help',
    timestamp: Date.now(),
    metadata: {
        pushName: 'John Doe'
    }
});

// Result structure
{
    messageId: 'msg_123',
    from: '+971501234567',
    processed: true,
    actions: ['contact_found', 'timeline_comment_added'],
    existingContact: { /* contact data */ },
    matchConfidence: 95
}
```

##### `findContactByPhone(phoneNumber)`

Find contact by phone number with intelligent matching.

```javascript
const contact = await bitrix24.findContactByPhone('+971501234567');

if (contact) {
    console.log('Found contact:', contact.contact.NAME);
    console.log('Match confidence:', contact.score);
}
```

##### `createLeadFromWhatsApp(contactData)`

Create a lead from WhatsApp contact data.

```javascript
const result = await bitrix24.createLeadFromWhatsApp({
    phone: '+971501234567',
    name: 'John Doe',
    firstMessage: 'Hello, I need help',
    source: 'WhatsApp'
});

console.log('Created lead:', result.leadId);
```

##### `getHealthStatus()`

Get service health and status information.

```javascript
const health = await bitrix24.getHealthStatus();

console.log('Service status:', health.status);
console.log('API connection:', health.services.bitrix24Api);
```

### Error Handling

The service uses custom error classes for better error management:

```javascript
const { Bitrix24Error, ErrorHandler } = require('./services/bitrix24');

try {
    await bitrix24.processWhatsAppMessage(message);
} catch (error) {
    if (error instanceof Bitrix24Error) {
        console.error('Bitrix24 error:', error.code, error.message);
        
        if (error.isRetryable()) {
            // Implement retry logic
            console.log('Error is retryable');
        }
    } else {
        // Handle unexpected errors
        const handled = ErrorHandler.handle(error, 'main');
        console.error('Unexpected error:', handled.toJSON());
    }
}
```

### Rate Limiting

The service automatically handles Bitrix24's rate limits (2 requests/second):

```javascript
// Rate limiting is automatic, but you can check status
const stats = bitrix24.getStats();
console.log('Rate limiter status:', stats.rateLimiter);

// Manual rate limiter control
await bitrix24.rateLimiter.resetCircuitBreaker();
bitrix24.rateLimiter.clearQueues();
```

## Phone Number Matching

The service supports various phone number formats:

- **International**: +971501234567
- **Country Code**: 971501234567  
- **Local with Zero**: 0501234567
- **Local**: 501234567

### Matching Algorithm

1. **Exact Match** (100% confidence): Identical numbers
2. **Format Match** (90% confidence): Same number, different format
3. **Partial Match** (70% confidence): Last 7+ digits match
4. **Fuzzy Match** (variable): Levenshtein distance algorithm

## Lead Creation

### Mapping WhatsApp to Bitrix24

```javascript
// WhatsApp message
{
    from: '+971501234567',
    content: 'Hello, I need help',
    metadata: { pushName: 'John Doe' }
}

// Becomes Bitrix24 lead
{
    TITLE: 'WhatsApp Lead - John Doe',
    NAME: 'John',
    LAST_NAME: 'Doe',
    PHONE: [{ VALUE: '+971501234567', VALUE_TYPE: 'MOBILE' }],
    SOURCE_ID: 'WHATSAPP',
    COMMENTS: 'First message: Hello, I need help'
}
```

### Deduplication

The service prevents duplicate leads by:

1. Checking for existing contacts by phone
2. Looking for recent leads from the same number
3. Configurable time window (default: 24 hours)
4. Configurable actions: update, skip, or create

## Monitoring and Health Checks

### Health Endpoint

```javascript
const health = await bitrix24.getHealthStatus();

// Response structure
{
    status: 'healthy', // 'healthy' or 'unhealthy'
    timestamp: 1634567890123,
    services: {
        bitrix24Api: 'healthy',
        rateLimiter: {
            status: 'healthy',
            stats: { /* rate limiter statistics */ }
        }
    }
}
```

### Statistics

```javascript
const stats = bitrix24.getStats();

// Response structure
{
    rateLimiter: {
        totalRequests: 1250,
        successfulRequests: 1200,
        failedRequests: 50,
        queueLength: 5,
        circuitState: 'CLOSED'
    },
    contactMatcher: {
        size: 150,
        hitRate: 0.85
    },
    config: {
        portalUrl: 'https://company.bitrix24.com',
        enableRateLimiting: true,
        enableAutoLeadCreation: true
    }
}
```

## Best Practices

### 1. Configuration Management

```javascript
// Use environment-specific configurations
const config = process.env.NODE_ENV === 'production' 
    ? require('./config/production')
    : require('./config/development');

const bitrix24 = new Bitrix24Service(config);
```

### 2. Error Handling

```javascript
// Implement comprehensive error handling
try {
    await bitrix24.processWhatsAppMessage(message);
} catch (error) {
    if (error.isRetryable()) {
        // Queue for retry
        await retryQueue.add(message);
    } else {
        // Log and alert
        logger.error('Non-retryable error:', error);
        await alerting.send(error);
    }
}
```

### 3. Monitoring

```javascript
// Regular health checks
setInterval(async () => {
    const health = await bitrix24.getHealthStatus();
    if (health.status !== 'healthy') {
        console.warn('Service unhealthy:', health);
    }
}, 60000); // Every minute
```

### 4. Graceful Shutdown

```javascript
process.on('SIGTERM', async () => {
    console.log('Shutting down...');
    await bitrix24.shutdown();
    process.exit(0);
});
```

## Troubleshooting

### Common Issues

#### 1. Authentication Errors

```javascript
// Error: invalid_token
// Solution: Check access token validity
const result = await bitrix24.client.authenticate(
    portalUrl, 
    newAccessToken, 
    refreshToken
);
```

#### 2. Rate Limiting

```javascript
// Error: rate_limited
// Solution: Check rate limiter status
const stats = bitrix24.rateLimiter.getStats();
if (stats.circuitState === 'OPEN') {
    await bitrix24.rateLimiter.resetCircuitBreaker();
}
```

#### 3. Contact Matching Issues

```javascript
// No matches found
// Solution: Check phone number format and country code
const validation = bitrix24.contactMatcher.validatePhoneNumber(phone);
console.log('Phone validation:', validation);
```

### Debug Mode

Enable debug logging for troubleshooting:

```javascript
const bitrix24 = new Bitrix24Service({
    logLevel: 'debug',
    // ... other config
});

// Or via environment variable
process.env.BITRIX24_LOG_LEVEL = 'debug';
```

## License

This service is part of the WhatsApp-Bitrix24 integration project.

## Support

For issues and questions:

1. Check the error logs with debug level enabled
2. Review the configuration validation warnings
3. Monitor the health status endpoint
4. Check Bitrix24 API documentation for specific error codes