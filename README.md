# WhatsApp CRM - Bitrix24 Integration System

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D%2018.0.0-brightgreen)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/docker-%3E%3D%2020.10-blue)](https://www.docker.com/)
[![Railway](https://img.shields.io/badge/deploy-railway-blueviolet)](https://railway.app/)

A comprehensive WhatsApp business integration system that connects WhatsApp messaging with Bitrix24 CRM, featuring automated lead management, message routing, and customer engagement workflows.

## 🌟 Features

### Core Functionality
- **WhatsApp Integration** - Connect multiple WhatsApp Business accounts
- **Bitrix24 CRM Sync** - Automatic lead creation and contact management
- **Message Routing** - Intelligent message distribution and automation
- **Multi-Agent Support** - Handle multiple customer service agents
- **Real-time Dashboard** - Monitor conversations and performance metrics

### Enterprise Features
- **Production-Ready Deployment** - Docker Compose with full monitoring stack
- **High Availability** - PostgreSQL with Redis clustering
- **Comprehensive Monitoring** - Prometheus, Grafana, and health checks
- **Automated Backups** - Database, files, and S3 integration
- **Error Tracking** - Sentry integration with multi-channel alerting
- **SSL/TLS Security** - Let's Encrypt automation and security hardening

### Cloud Deployment
- **Railway Support** - One-click cloud deployment
- **Traditional VPS** - Complete server deployment guide
- **Auto-scaling** - Handle traffic spikes automatically
- **Managed Databases** - PostgreSQL and Redis as a service

## Architecture

```
/whatsapp-bitrix-integration
├── backend/          # Node.js/Express API server
├── frontend/         # React TypeScript application
├── database/         # PostgreSQL schema and seeds
├── docker/           # Docker configuration files
└── docs/            # Documentation
```

## 🚀 Quick Start

### Option 1: Railway Deployment (Recommended)

Deploy to Railway in under 5 minutes:

```bash
# Clone the repository
git clone https://github.com/yourusername/whatsapp-bitrix-integration.git
cd whatsapp-bitrix-integration

# Run automated Railway setup
./scripts/railway-setup.sh
```

[![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/template/your-template-id)

### Option 2: Traditional Server Deployment

For full control and customization:

```bash
# Clone the repository
git clone https://github.com/yourusername/whatsapp-bitrix-integration.git
cd whatsapp-bitrix-integration

# Configure environment
cp .env.production.example .env.production
# Edit .env.production with your settings

# Deploy with Docker Compose
docker-compose -f docker-compose.prod.yml up -d

# Set up SSL certificates
./scripts/ssl-setup.sh your-domain.com your-email@domain.com
```

### Option 3: Local Development

```bash
# Clone and install dependencies
git clone https://github.com/yourusername/whatsapp-bitrix-integration.git
cd whatsapp-bitrix-integration
npm install

# Set up development environment
cp .env.example .env
# Edit .env with your development settings

# Start development server
npm run dev
```

## 📋 Prerequisites

### System Requirements
- **Node.js** 18.0.0 or higher
- **Docker** 20.10 or higher (for containerized deployment)
- **PostgreSQL** 15+ (if not using Docker)
- **Redis** 7+ (if not using Docker)

### Required Services
- **Evolution API** - WhatsApp Business API provider
- **Bitrix24 Account** - CRM integration
- **AWS S3** (optional) - File storage and backups
- **Sentry Account** (optional) - Error tracking

### Docker Setup

1. **Start all services:**
   ```bash
   docker-compose up -d
   ```

2. **View logs:**
   ```bash
   docker-compose logs -f
   ```

3. **Stop services:**
   ```bash
   docker-compose down
   ```

## Configuration

### WhatsApp Business API

1. Create a WhatsApp Business Account
2. Set up a phone number and verify it
3. Generate access tokens in Meta Business Manager
4. Configure webhook URL in your WhatsApp app settings

### Bitrix24 Setup

1. Create a Bitrix24 account
2. Go to Applications > Developer Resources
3. Create a new application and get client credentials
4. Configure OAuth redirect URLs

### Environment Variables

See `.env.example` files for all required configuration options.

## API Documentation

### Authentication Endpoints
- `POST /api/auth/login` - User login
- `POST /api/auth/register` - User registration
- `POST /api/auth/refresh` - Refresh JWT token

### WhatsApp Endpoints
- `POST /api/whatsapp/send` - Send WhatsApp message
- `GET /api/whatsapp/messages` - Get message history
- `POST /api/webhooks/whatsapp` - WhatsApp webhook receiver

### Bitrix24 Endpoints
- `GET /api/bitrix/leads` - Get leads from Bitrix24
- `POST /api/bitrix/leads` - Create new lead
- `POST /api/webhooks/bitrix24` - Bitrix24 webhook receiver

## Database Schema

The application uses PostgreSQL with the following main tables:

- `users` - User authentication and profiles
- `whatsapp_configs` - WhatsApp API configurations
- `bitrix_configs` - Bitrix24 API configurations
- `whatsapp_messages` - Message history and tracking
- `bitrix_entities` - Cached Bitrix24 data
- `integration_mappings` - Links between WhatsApp and Bitrix24 entities
- `automation_rules` - Workflow automation configuration
- `webhook_logs` - Audit trail for webhook events

## Development

### Backend Development

```bash
cd backend
npm run dev          # Start development server
npm test            # Run tests
npm run lint        # Check code style
```

### Frontend Development

```bash
cd frontend
npm start           # Start development server
npm run build       # Build for production
npm test           # Run tests
npm run lint       # Check code style
```

### Code Style

- Backend: ESLint with Node.js configuration
- Frontend: ESLint with React/TypeScript configuration
- Use Prettier for code formatting

## Deployment

### Production Environment

1. **Environment setup:**
   ```bash
   NODE_ENV=production
   # Set all production environment variables
   ```

2. **Database migration:**
   ```bash
   npm run migrate:prod
   ```

3. **Build applications:**
   ```bash
   cd backend && npm run build
   cd ../frontend && npm run build
   ```

4. **Start with Docker:**
   ```bash
   docker-compose -f docker-compose.prod.yml up -d
   ```

### Monitoring

- Health checks available at `/health`
- Application logs via Docker or PM2
- Database monitoring via pg_stat_activity
- Redis monitoring via Redis CLI

## Security

- JWT-based authentication
- Rate limiting on API endpoints
- Input validation with Joi
- SQL injection prevention with parameterized queries
- CORS configuration for cross-origin requests
- Helmet.js for security headers
- Environment-based secrets management

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests for new functionality
5. Ensure all tests pass
6. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

For issues and questions:
- Create an issue in the repository
- Check the documentation in `/docs`
- Review the troubleshooting guide