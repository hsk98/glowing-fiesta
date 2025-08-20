# WhatsApp-Bitrix24 Integration Backend

A comprehensive message orchestration service that handles WhatsApp messages and integrates them with Bitrix24 CRM using Redis queues for scalable processing.

## 🌟 Features

### Core Functionality
- **Message Orchestration**: Process incoming/outgoing WhatsApp messages with Redis-based queues
- **Contact Management**: Auto-create and merge contacts with intelligent deduplication
- **Bitrix24 Integration**: Seamless CRM sync with rate limiting and error handling
- **Message Deduplication**: Prevent duplicate message processing with configurable time windows
- **Queue Management**: Bull-based Redis queues for reliable message processing

### Advanced Features
- **Error Handling & Recovery**: Comprehensive error classification with automatic retry mechanisms
- **Monitoring & Health Checks**: Real-time health monitoring and performance metrics
- **Logging**: Structured logging with Winston and multiple output formats
- **Phone Number Matching**: Intelligent contact matching with multiple format support
- **Rate Limiting**: Respect Bitrix24 API limits with circuit breaker patterns

## 🏗️ Architecture

```
WhatsApp Webhook → MessageOrchestrator → Redis Queues → Workers → Bitrix24 CRM
                                      ↓
                                  Database (MySQL)
                                      ↓
                                Contact Management
```

### Core Components

1. **MessageOrchestrator**: Main service coordinating all operations
2. **MessageProcessor**: Handles message processing logic and queue management
3. **ContactManager**: Manages contact creation, updates, and merging
4. **QueueManager**: Redis-based queue system using Bull
5. **Bitrix24Service**: Integration with Bitrix24 CRM APIs

## 🚀 Quick Start

### Prerequisites

- Node.js 16+ 
- MySQL 8.0+
- Redis 6.0+
- Bitrix24 account with API access

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/whatsapp-bitrix-integration.git
cd whatsapp-bitrix-integration/backend

# Install dependencies
npm install

# Copy environment configuration
cp .env.example .env

# Configure your environment variables
nano .env

# Create database
npm run db:create

# Run database migrations
npm run migrate

# Start the service
npm run dev
```

### Environment Configuration

Key environment variables to configure:

```bash
# Database
DB_HOST=localhost
DB_PORT=3306
DB_USERNAME=root
DB_PASSWORD=your_password
DB_NAME=whatsapp_bitrix_integration

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# Bitrix24
BITRIX24_PORTAL_URL=https://yourcompany.bitrix24.com
BITRIX24_ACCESS_TOKEN=your_access_token
BITRIX24_REFRESH_TOKEN=your_refresh_token

# WhatsApp (Evolution API)
EVOLUTION_API_URL=http://localhost:8080
EVOLUTION_API_KEY=your_api_key
```

## 📝 Usage Examples

### Basic Message Processing

```javascript
const MessageOrchestrator = require('./src/services/orchestrator/MessageOrchestrator');
const config = require('./src/config/orchestrator');

// Initialize orchestrator
const orchestrator = new MessageOrchestrator(config);
await orchestrator.initialize();

// Process incoming WhatsApp webhook
const webhookPayload = {
  messageId: 'msg_123',
  instanceId: 'instance_001',
  from: '+971501234567',
  content: 'Hello, I need help',
  type: 'text',
  timestamp: Math.floor(Date.now() / 1000)
};

const result = await orchestrator.processIncomingWebhook(webhookPayload);
console.log('Processing result:', result);
```

### Contact Management

```javascript
// Create or update contact
const contactResult = await orchestrator.createOrUpdateContact(
  '+971501234567',
  {
    name: 'John Doe',
    email: 'john@example.com',
    company: 'Example Corp'
  }
);

// Find contact by phone
const contact = await orchestrator.getContactByPhone('+971501234567');

// Merge contacts
await orchestrator.mergeContacts(primaryContactId, secondaryContactId);
```

### Sending Messages

```javascript
// Send outgoing message
const messageResult = await orchestrator.sendOutgoingMessage({
  to: '+971501234567',
  content: 'Thank you for contacting us!',
  type: 'text',
  instanceId: 'instance_001',
  sentByUserId: 'agent_123'
});
```

## 🔧 API Endpoints

### Webhook Endpoints

```
POST /api/webhooks/whatsapp    - Process WhatsApp webhooks
POST /api/webhooks/evolution   - Process Evolution API webhooks
POST /api/webhooks/bitrix24    - Process Bitrix24 webhooks
```

### Management Endpoints

```
GET  /health                   - Health check
GET  /metrics                  - Prometheus metrics
GET  /api/stats               - System statistics
POST /api/messages/send       - Send message
GET  /api/contacts/:phone     - Get contact by phone
POST /api/contacts/merge      - Merge contacts
```

## 📊 Queue Management

### Available Queues

1. **incoming-messages**: Process incoming WhatsApp messages
2. **outgoing-messages**: Handle outgoing message sending
3. **bitrix24-sync**: Sync data to Bitrix24 CRM
4. **contact-processing**: Contact creation and updates
5. **retry-failed**: Retry failed operations
6. **webhook-processing**: Process webhook payloads
7. **media-processing**: Handle media files

### Queue Dashboard

Access the Bull dashboard for queue monitoring:

```bash
npm run queue:dashboard
# Open http://localhost:4567
```

### Queue Statistics

```javascript
// Get queue statistics
const stats = await orchestrator.getStats();
console.log('Queue stats:', stats.queues);
```

## 🗄️ Database Schema

### Core Models

#### Contacts
- **id**: UUID primary key
- **phone**: Phone number (with normalization)
- **name**: Contact name
- **email**: Email address  
- **company**: Company name
- **bitrix24ContactId**: Linked Bitrix24 contact ID
- **bitrix24LeadId**: Linked Bitrix24 lead ID
- **bitrix24SyncStatus**: Sync status (pending/synced/failed)

#### Conversations  
- **id**: UUID primary key
- **contactId**: Foreign key to contacts
- **whatsappInstanceId**: WhatsApp instance identifier
- **whatsappChatId**: WhatsApp chat ID
- **status**: Conversation status (active/closed/archived)
- **messageCount**: Total message count
- **unreadCount**: Unread message count

#### Messages
- **id**: UUID primary key
- **conversationId**: Foreign key to conversations
- **contactId**: Foreign key to contacts  
- **whatsappMessageId**: Unique WhatsApp message ID
- **type**: Message type (text/image/audio/video/document)
- **content**: Message content
- **direction**: Message direction (inbound/outbound)
- **status**: Processing status
- **bitrix24SyncStatus**: Bitrix24 sync status

## 📈 Monitoring & Observability

### Health Checks

```bash
# Check service health
curl http://localhost:3001/health

# Response format
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "components": {
    "database": "healthy",
    "queues": "healthy", 
    "messageProcessor": "healthy"
  }
}
```

### Metrics Collection

The service exposes Prometheus-compatible metrics:

```bash
curl http://localhost:9090/metrics
```

Key metrics:
- `whatsapp_messages_processed_total`: Total messages processed
- `whatsapp_messages_failed_total`: Total failed messages
- `whatsapp_contacts_created_total`: Total contacts created
- `bitrix24_sync_success_total`: Successful Bitrix24 syncs
- `queue_jobs_waiting`: Jobs waiting in queues

### Logging

Structured JSON logging with configurable levels:

```javascript
// Log levels: debug, info, warn, error
// Outputs: console, file, HTTP endpoint

// Example log entry
{
  "timestamp": "2024-01-01T00:00:00.000Z",
  "level": "info",
  "message": "Message processed successfully",
  "service": "whatsapp-bitrix-integration",
  "messageId": "msg_123",
  "contactId": "contact_456",
  "duration": 150
}
```

## 🔒 Security Features

### Webhook Validation
- HMAC signature verification
- IP whitelist support
- Rate limiting protection

### Error Handling
- Comprehensive error classification
- Automatic retry with exponential backoff
- Circuit breaker patterns for external APIs

### Data Protection
- Phone number normalization and validation
- Sensitive data redaction in logs
- Secure credential management

## 🧪 Testing

### Run Tests

```bash
# Unit tests
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

### Example Usage Scripts

```bash
# Basic usage example
npm run orchestrator:basic

# Advanced features example  
npm run orchestrator:advanced

# Performance testing
npm run orchestrator:performance
```

## 🔧 Configuration

### Message Processing Configuration

```javascript
messageProcessor: {
  enableDeduplication: true,
  enableAutoContactCreation: true, 
  enableBitrix24Sync: true,
  deduplicationWindow: 60000 // 1 minute
}
```

### Contact Management Configuration

```javascript
contactManager: {
  enableAutoMerging: false,
  enableAutoEnrichment: true,
  enablePhoneValidation: true,
  mergingConfidenceThreshold: 0.8
}
```

### Bitrix24 Integration Configuration

```javascript
bitrix24: {
  enableRateLimiting: true,
  requestsPerSecond: 2,
  enableContactMatching: true,
  countryCode: '971', // UAE
  enableAutoLeadCreation: true,
  duplicateAction: 'update' // update|skip|create
}
```

## 🚀 Deployment

### Production Configuration

```bash
# Environment
NODE_ENV=production

# Database with connection pooling
DB_POOL_MAX=20
DB_POOL_MIN=5

# Enhanced logging
LOG_LEVEL=info
LOG_ENABLE_FILE=true

# Security
SECURITY_ENABLE_WEBHOOK_VALIDATION=true
SECURITY_ENABLE_IP_WHITELIST=true

# Monitoring
MONITORING_ENABLED=true
HEALTH_CHECK_ENABLED=true
```

### Docker Deployment

```bash
# Build image
docker build -t whatsapp-bitrix-backend .

# Run with docker-compose
docker-compose up -d
```

### Health Check Script

```bash
# Add to your monitoring system
npm run health-check
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/new-feature`
3. Commit changes: `git commit -am 'Add new feature'`  
4. Push to branch: `git push origin feature/new-feature`
5. Submit a pull request

### Development Guidelines

- Follow ESLint configuration
- Add tests for new features
- Update documentation
- Use conventional commit messages

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🔗 Related Services

- **Evolution API**: WhatsApp Web API service
- **Bitrix24**: CRM and business management platform
- **Bull Dashboard**: Queue monitoring interface
- **Redis**: In-memory data structure store

## 📞 Support

For support and questions:

1. Check the [Issues](https://github.com/your-org/whatsapp-bitrix-integration/issues) page
2. Review the [Documentation](https://docs.your-org.com/whatsapp-bitrix)
3. Contact the development team

---

**Built with ❤️ for seamless WhatsApp-CRM integration**