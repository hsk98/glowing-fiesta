# Evolution API Integration Service

Complete integration service for WhatsApp Evolution API, providing robust instance management, message handling, and webhook processing.

## Features

### 🚀 Core Functionality
- **Instance Management**: Create, connect, disconnect, and delete WhatsApp instances
- **Message Handling**: Send text and media messages with validation
- **Webhook Processing**: Parse and standardize incoming messages and events
- **Connection Monitoring**: Real-time status tracking and auto-reconnection
- **QR Code Management**: Generate and track QR codes for WhatsApp Web connection

### 🔧 Advanced Features
- **Configuration Management**: Environment-based configuration with validation
- **Comprehensive Logging**: Structured logging with file rotation and levels
- **Error Handling**: Robust error handling with retry mechanisms
- **Rate Limiting**: Built-in protection against API abuse
- **Health Monitoring**: Service health checks and metrics
- **Event System**: Real-time events for integration with other services

## Quick Start

### Basic Usage

```javascript
const { EvolutionAPIService } = require('./services/evolution');

// Initialize service
const evolutionService = new EvolutionAPIService();
await evolutionService.initialize();

// Create WhatsApp instance
const result = await evolutionService.createInstance('my-instance', {
    webhookUrl: 'https://myapp.com/webhooks/evolution'
});

// Send message
await evolutionService.sendMessage('my-instance', '+1234567890', 'Hello World!');

// Get QR code for connection
const qrCode = await evolutionService.getQRCode('my-instance');
console.log('QR Code:', qrCode.base64);
```

### Express Integration

```javascript
const express = require('express');
const evolutionRoutes = require('./routes/evolution');
const webhookRoutes = require('./routes/webhooks');

const app = express();

// Add routes
app.use('/api/evolution', evolutionRoutes);
app.use('/api/webhooks', webhookRoutes);

app.listen(3000);
```

## Configuration

### Environment Variables

```bash
# Evolution API Settings
EVOLUTION_API_URL=http://localhost:8080
EVOLUTION_API_KEY=your-global-api-key
EVOLUTION_API_TIMEOUT=30000

# Webhook Settings
EVOLUTION_WEBHOOK_SECRET=your-webhook-secret
EVOLUTION_WEBHOOK_BASE_URL=https://yourapp.com

# Logging
EVOLUTION_LOG_LEVEL=info
EVOLUTION_LOG_DIR=./logs

# Instance Management
EVOLUTION_MAX_INSTANCES=100
EVOLUTION_AUTO_RECONNECT=true
```

### Configuration File

```json
{
  "evolutionApi": {
    "baseUrl": "http://localhost:8080",
    "globalApiKey": "your-api-key",
    "timeout": 30000,
    "retryAttempts": 3
  },
  "webhook": {
    "secret": "your-webhook-secret",
    "validateSignature": true,
    "baseUrl": "https://yourapp.com"
  },
  "instances": {
    "maxInstances": 100,
    "autoReconnect": true,
    "reconnectInterval": 60000
  },
  "logging": {
    "level": "info",
    "enableFile": true,
    "logDir": "./logs"
  }
}
```

## API Reference

### EvolutionAPIClient

Core client for Evolution API interactions.

```javascript
const client = new EvolutionAPIClient({
    baseUrl: 'http://localhost:8080',
    globalApiKey: 'your-api-key'
});

// Create instance
await client.createInstance('instance-name', options);

// Connect instance
await client.connectBaileys('instance-name');

// Get QR code
await client.getQRCode('instance-name');

// Send message
await client.sendMessage('instance-name', '+1234567890', messageData);

// Get connection status
await client.getConnectionStatus('instance-name');
```

### EvolutionWebhookHandler

Processes incoming webhooks from Evolution API.

```javascript
const handler = new EvolutionWebhookHandler({
    webhookSecret: 'your-secret',
    validateSignature: true
});

// Process webhook in Express route
app.post('/webhook', async (req, res) => {
    const data = await handler.processWebhook(req, res);
    console.log('Processed:', data);
});
```

### EvolutionConnectionManager

Manages multiple WhatsApp instances with monitoring and reconnection.

```javascript
const manager = new EvolutionConnectionManager({
    statusCheckInterval: 30000,
    maxReconnectAttempts: 5,
    autoReconnect: true
});

// Event listeners
manager.on('stateChanged', (data) => {
    console.log('State changed:', data.instanceName, data.newState);
});

manager.on('messageReceived', (data) => {
    console.log('Message received:', data.messages);
});

// Start monitoring
manager.start();
```

## Message Types

### Text Messages

```javascript
await evolutionService.sendMessage('instance', '+1234567890', 'Hello!', {
    linkPreview: false,
    quotedMessageId: 'optional-quoted-message-id'
});
```

### Media Messages

```javascript
await evolutionService.sendMediaMessage('instance', '+1234567890', {
    type: 'image',
    media: 'base64-or-url',
    mimeType: 'image/jpeg',
    caption: 'Image caption',
    fileName: 'image.jpg'
});
```

### Supported Media Types

- **Images**: JPEG, PNG, GIF
- **Videos**: MP4, QuickTime  
- **Audio**: MP3, WAV, OGG
- **Documents**: PDF, DOC, DOCX, TXT

## Webhook Events

### Message Received

```javascript
{
    "event": "MESSAGE_RECEIVED",
    "instance": "my-instance",
    "messages": [{
        "messageId": "wamid_123",
        "from": "+1234567890",
        "content": "Hello!",
        "type": "text",
        "timestamp": 1640995200000
    }]
}
```

### Connection Update

```javascript
{
    "event": "CONNECTION_UPDATE", 
    "instance": "my-instance",
    "state": "open",
    "online": true
}
```

### QR Code Update

```javascript
{
    "event": "QR_CODE_UPDATED",
    "instance": "my-instance", 
    "qrCode": {
        "code": "qr-data",
        "base64": "data:image/png;base64,..."
    }
}
```

## Error Handling

The service provides comprehensive error handling with specific error codes:

```javascript
try {
    await evolutionService.sendMessage('instance', 'invalid-phone', 'message');
} catch (error) {
    switch (error.code) {
        case 'INVALID_PHONE_NUMBER':
            console.log('Phone number format is invalid');
            break;
        case 'INSTANCE_NOT_CONNECTED':
            console.log('Instance is not connected');
            break;
        case 'MESSAGE_SEND_FAILED':
            console.log('Failed to send message');
            break;
        default:
            console.log('Unknown error:', error.message);
    }
}
```

### Error Codes

- `INSTANCE_NOT_FOUND` - Instance doesn't exist
- `INSTANCE_NOT_CONNECTED` - Instance is not connected
- `INVALID_PHONE_NUMBER` - Phone number format is invalid
- `MESSAGE_SEND_FAILED` - Message sending failed
- `QR_CODE_EXPIRED` - QR code has expired
- `CONNECTION_TIMEOUT` - Connection timeout
- `API_RATE_LIMITED` - API rate limit exceeded
- `UNAUTHORIZED` - Invalid API key
- `NETWORK_ERROR` - Network connection error

## Monitoring and Metrics

### Health Check

```javascript
const health = await evolutionService.getHealthStatus();
console.log('Service status:', health.status);
console.log('Connected instances:', health.instances.connected);
```

### Metrics

```javascript
const metrics = evolutionService.getMetrics();
console.log('Total instances:', metrics.instances.total);
console.log('Memory usage:', metrics.memory);
console.log('Uptime:', metrics.uptime);
```

### Logging

The service provides structured logging with multiple levels:

```javascript
const { createLogger } = require('./services/evolution');

const logger = createLogger({
    level: 'debug',
    enableFile: true,
    logDir: './logs'
});

logger.info('Service started');
logger.error('Error occurred', { error: 'details' });
```

## Event System

Subscribe to real-time events:

```javascript
// Instance events
evolutionService.on('instanceCreated', (data) => {
    console.log('Instance created:', data.instanceName);
});

evolutionService.on('stateChanged', (data) => {
    console.log('State changed:', data.instanceName, data.newState);
});

evolutionService.on('messageReceived', (data) => {
    console.log('Message received:', data.messages);
});

evolutionService.on('qrCodeUpdated', (data) => {
    console.log('QR code updated:', data.instanceName);
});
```

## Security

### Webhook Validation

Webhooks are validated using HMAC signatures:

```javascript
const handler = new EvolutionWebhookHandler({
    webhookSecret: 'your-secret',
    validateSignature: true
});
```

### Rate Limiting

Built-in rate limiting protects against abuse:

```javascript
// Configured in routes/evolution.js
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000 // limit each IP to 1000 requests
});
```

### Input Validation

All inputs are validated using express-validator:

```javascript
// Phone number validation
const phoneValidator = body('phone')
    .matches(/^\+\d{1,15}$/)
    .withMessage('Phone number must be in E.164 format');
```

## Production Deployment

### Docker Setup

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3001
CMD ["npm", "start"]
```

### Environment Configuration

```bash
# Production settings
NODE_ENV=production
EVOLUTION_API_URL=https://evolution-api.yourdomain.com
EVOLUTION_LOG_LEVEL=warn
EVOLUTION_LOG_DIR=/var/log/evolution
EVOLUTION_ENABLE_METRICS=true
```

### Monitoring

Set up health checks and monitoring:

```bash
# Health check endpoint
curl https://yourapp.com/api/evolution/health

# Metrics endpoint
curl https://yourapp.com/api/evolution/metrics
```

## Troubleshooting

### Common Issues

1. **Connection Failures**
   - Check Evolution API URL and key
   - Verify network connectivity
   - Check firewall settings

2. **Webhook Not Receiving**
   - Verify webhook URL is accessible
   - Check webhook secret configuration
   - Review webhook logs

3. **QR Code Not Generated**
   - Ensure instance is in 'connecting' state
   - Check Evolution API logs
   - Verify instance configuration

### Debug Mode

Enable debug logging for troubleshooting:

```bash
EVOLUTION_LOG_LEVEL=debug npm start
```

### Log Analysis

Check logs for detailed information:

```bash
# View recent logs
tail -f logs/evolution-api.log

# Search for errors
grep "ERROR" logs/evolution-api.log

# Filter by instance
grep "instance-name" logs/evolution-api.log
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## License

MIT License - see LICENSE file for details.