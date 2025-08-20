# Environment Variables Documentation

This document describes all environment variables used in the WhatsApp-Bitrix24 Integration Platform.

## Table of Contents

- [Core Application](#core-application)
- [Database Configuration](#database-configuration)
- [Redis Configuration](#redis-configuration)
- [WhatsApp Integration](#whatsapp-integration)
- [Bitrix24 Integration](#bitrix24-integration)
- [Security & Authentication](#security--authentication)
- [Monitoring & Logging](#monitoring--logging)
- [Email Configuration](#email-configuration)
- [Development & Testing](#development--testing)
- [Production Deployment](#production-deployment)

## Core Application

### NODE_ENV
- **Description**: Application environment
- **Required**: Yes
- **Default**: `development`
- **Valid Values**: `development`, `production`, `test`
- **Example**: `NODE_ENV=production`

### PORT
- **Description**: Port for the backend server
- **Required**: No
- **Default**: `3000`
- **Example**: `PORT=3000`

### FRONTEND_PORT
- **Description**: Port for the frontend application
- **Required**: No
- **Default**: `3001`
- **Example**: `FRONTEND_PORT=3001`

### APP_NAME
- **Description**: Application name for logging and monitoring
- **Required**: No
- **Default**: `WhatsApp CRM`
- **Example**: `APP_NAME=WhatsApp CRM`

### APP_VERSION
- **Description**: Application version
- **Required**: No
- **Default**: `1.0.0`
- **Example**: `APP_VERSION=1.0.0`

## Database Configuration

### DATABASE_URL
- **Description**: PostgreSQL database connection string
- **Required**: Yes
- **Format**: `postgresql://username:password@host:port/database`
- **Example**: `DATABASE_URL=postgresql://postgres:password@localhost:5432/whatsapp_crm`

### POSTGRES_HOST
- **Description**: PostgreSQL host
- **Required**: Yes (if not using DATABASE_URL)
- **Default**: `localhost`
- **Example**: `POSTGRES_HOST=localhost`

### POSTGRES_PORT
- **Description**: PostgreSQL port
- **Required**: No
- **Default**: `5432`
- **Example**: `POSTGRES_PORT=5432`

### POSTGRES_DB
- **Description**: PostgreSQL database name
- **Required**: Yes
- **Default**: `whatsapp_crm`
- **Example**: `POSTGRES_DB=whatsapp_crm`

### POSTGRES_USER
- **Description**: PostgreSQL username
- **Required**: Yes
- **Default**: `postgres`
- **Example**: `POSTGRES_USER=postgres`

### POSTGRES_PASSWORD
- **Description**: PostgreSQL password
- **Required**: Yes
- **Security**: Store securely, use strong passwords
- **Example**: `POSTGRES_PASSWORD=your-secure-password`

### DB_POOL_MIN
- **Description**: Minimum database connections in pool
- **Required**: No
- **Default**: `2`
- **Example**: `DB_POOL_MIN=2`

### DB_POOL_MAX
- **Description**: Maximum database connections in pool
- **Required**: No
- **Default**: `20`
- **Example**: `DB_POOL_MAX=20`

## Redis Configuration

### REDIS_URL
- **Description**: Redis connection string
- **Required**: Yes
- **Format**: `redis://[username:password@]host:port[/database]`
- **Example**: `REDIS_URL=redis://localhost:6379`

### REDIS_HOST
- **Description**: Redis host
- **Required**: Yes (if not using REDIS_URL)
- **Default**: `localhost`
- **Example**: `REDIS_HOST=localhost`

### REDIS_PORT
- **Description**: Redis port
- **Required**: No
- **Default**: `6379`
- **Example**: `REDIS_PORT=6379`

### REDIS_PASSWORD
- **Description**: Redis password
- **Required**: No (if Redis auth is disabled)
- **Security**: Store securely
- **Example**: `REDIS_PASSWORD=your-redis-password`

### REDIS_DB
- **Description**: Redis database number
- **Required**: No
- **Default**: `0`
- **Example**: `REDIS_DB=0`

## WhatsApp Integration

### EVOLUTION_API_URL
- **Description**: Evolution API base URL
- **Required**: Yes
- **Format**: `http://host:port` or `https://host:port`
- **Example**: `EVOLUTION_API_URL=http://localhost:8080`

### EVOLUTION_API_KEY
- **Description**: Evolution API authentication key
- **Required**: Yes
- **Security**: Generate a secure random key
- **Example**: `EVOLUTION_API_KEY=your-evolution-api-key`

### EVOLUTION_PORT
- **Description**: Evolution API port for Docker
- **Required**: No
- **Default**: `8080`
- **Example**: `EVOLUTION_PORT=8080`

### EVOLUTION_DB
- **Description**: Evolution API database name
- **Required**: No
- **Default**: `evolution_api`
- **Example**: `EVOLUTION_DB=evolution_api`

### EVOLUTION_LOG_LEVEL
- **Description**: Evolution API log level
- **Required**: No
- **Default**: `info`
- **Valid Values**: `error`, `warn`, `info`, `debug`
- **Example**: `EVOLUTION_LOG_LEVEL=info`

### WHATSAPP_WEBHOOK_SECRET
- **Description**: Secret for validating WhatsApp webhooks
- **Required**: Yes
- **Security**: Generate a secure random string
- **Example**: `WHATSAPP_WEBHOOK_SECRET=your-webhook-secret`

## Bitrix24 Integration

### BITRIX24_DOMAIN
- **Description**: Your Bitrix24 domain
- **Required**: Yes
- **Format**: `yourdomain.bitrix24.com`
- **Example**: `BITRIX24_DOMAIN=democompany.bitrix24.com`

### BITRIX24_CLIENT_ID
- **Description**: Bitrix24 application client ID
- **Required**: Yes
- **Note**: Obtained from Bitrix24 application settings
- **Example**: `BITRIX24_CLIENT_ID=local.123456.789`

### BITRIX24_CLIENT_SECRET
- **Description**: Bitrix24 application client secret
- **Required**: Yes
- **Security**: Store securely, never expose publicly
- **Example**: `BITRIX24_CLIENT_SECRET=your-client-secret`

### BITRIX24_ACCESS_TOKEN
- **Description**: Bitrix24 access token
- **Required**: Yes (for initial connection)
- **Note**: Will be refreshed automatically
- **Example**: `BITRIX24_ACCESS_TOKEN=your-access-token`

### BITRIX24_REFRESH_TOKEN
- **Description**: Bitrix24 refresh token
- **Required**: Yes
- **Note**: Used to refresh access tokens
- **Example**: `BITRIX24_REFRESH_TOKEN=your-refresh-token`

### BITRIX24_WEBHOOK_SECRET
- **Description**: Secret for validating Bitrix24 webhooks
- **Required**: Yes
- **Security**: Generate a secure random string
- **Example**: `BITRIX24_WEBHOOK_SECRET=your-webhook-secret`

## Security & Authentication

### JWT_SECRET
- **Description**: Secret key for signing JWT tokens
- **Required**: Yes
- **Security**: Must be a strong, random string (min 32 characters)
- **Example**: `JWT_SECRET=your-very-secure-jwt-secret-key-here`

### JWT_EXPIRES_IN
- **Description**: JWT token expiration time
- **Required**: No
- **Default**: `24h`
- **Format**: Express.js time format
- **Example**: `JWT_EXPIRES_IN=24h`

### REFRESH_TOKEN_EXPIRES_IN
- **Description**: Refresh token expiration time
- **Required**: No
- **Default**: `7d`
- **Example**: `REFRESH_TOKEN_EXPIRES_IN=7d`

### SESSION_SECRET
- **Description**: Secret for session management
- **Required**: Yes
- **Security**: Generate a secure random string
- **Example**: `SESSION_SECRET=your-session-secret`

### ENCRYPTION_KEY
- **Description**: Key for encrypting sensitive data
- **Required**: Yes
- **Security**: 32-character hex string
- **Example**: `ENCRYPTION_KEY=0123456789abcdef0123456789abcdef`

### CORS_ORIGINS
- **Description**: Allowed CORS origins (comma-separated)
- **Required**: No
- **Default**: `http://localhost:3001`
- **Example**: `CORS_ORIGINS=https://app.yourdomain.com,https://admin.yourdomain.com`

## Monitoring & Logging

### LOG_LEVEL
- **Description**: Application log level
- **Required**: No
- **Default**: `info`
- **Valid Values**: `error`, `warn`, `info`, `debug`
- **Example**: `LOG_LEVEL=info`

### LOG_FORMAT
- **Description**: Log output format
- **Required**: No
- **Default**: `combined`
- **Valid Values**: `combined`, `json`, `simple`
- **Example**: `LOG_FORMAT=json`

### SENTRY_DSN
- **Description**: Sentry error tracking DSN
- **Required**: No (recommended for production)
- **Example**: `SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id`

### PROMETHEUS_PORT
- **Description**: Prometheus metrics server port
- **Required**: No
- **Default**: `9090`
- **Example**: `PROMETHEUS_PORT=9090`

### GRAFANA_PORT
- **Description**: Grafana dashboard port
- **Required**: No
- **Default**: `3001`
- **Example**: `GRAFANA_PORT=3001`

### GRAFANA_ADMIN_PASSWORD
- **Description**: Grafana admin password
- **Required**: Yes (for monitoring setup)
- **Security**: Use strong password
- **Example**: `GRAFANA_ADMIN_PASSWORD=your-grafana-password`

### LOKI_PORT
- **Description**: Loki log aggregation port
- **Required**: No
- **Default**: `3100`
- **Example**: `LOKI_PORT=3100`

## Email Configuration

### SMTP_HOST
- **Description**: SMTP server host
- **Required**: Yes (for email notifications)
- **Example**: `SMTP_HOST=smtp.gmail.com`

### SMTP_PORT
- **Description**: SMTP server port
- **Required**: No
- **Default**: `587`
- **Example**: `SMTP_PORT=587`

### SMTP_USER
- **Description**: SMTP username
- **Required**: Yes
- **Example**: `SMTP_USER=your-email@gmail.com`

### SMTP_PASS
- **Description**: SMTP password or app password
- **Required**: Yes
- **Security**: Store securely
- **Example**: `SMTP_PASS=your-email-password`

### SMTP_FROM
- **Description**: Default sender email address
- **Required**: Yes
- **Example**: `SMTP_FROM=noreply@yourdomain.com`

## Development & Testing

### TEST_DATABASE_URL
- **Description**: Test database connection string
- **Required**: No (for testing)
- **Example**: `TEST_DATABASE_URL=postgresql://postgres:password@localhost:5433/whatsapp_crm_test`

### TEST_REDIS_URL
- **Description**: Test Redis connection string
- **Required**: No (for testing)
- **Example**: `TEST_REDIS_URL=redis://localhost:6380`

### MOCK_EXTERNAL_APIS
- **Description**: Enable mocking of external APIs for development
- **Required**: No
- **Default**: `false`
- **Valid Values**: `true`, `false`
- **Example**: `MOCK_EXTERNAL_APIS=true`

### DEBUG
- **Description**: Enable debug mode
- **Required**: No
- **Default**: `false`
- **Example**: `DEBUG=whatsapp-crm:*`

## Production Deployment

### BACKEND_URL
- **Description**: Backend API base URL
- **Required**: Yes (for production)
- **Format**: Full URL with protocol
- **Example**: `BACKEND_URL=https://api.yourdomain.com`

### FRONTEND_URL
- **Description**: Frontend application URL
- **Required**: Yes (for production)
- **Format**: Full URL with protocol
- **Example**: `FRONTEND_URL=https://app.yourdomain.com`

### DOMAIN
- **Description**: Application domain name
- **Required**: No
- **Example**: `DOMAIN=yourdomain.com`

### SSL_CERT_PATH
- **Description**: Path to SSL certificate file
- **Required**: No (if using reverse proxy)
- **Example**: `SSL_CERT_PATH=/etc/ssl/certs/yourdomain.com.pem`

### SSL_KEY_PATH
- **Description**: Path to SSL private key file
- **Required**: No (if using reverse proxy)
- **Example**: `SSL_KEY_PATH=/etc/ssl/private/yourdomain.com.key`

### RATE_LIMIT_WINDOW
- **Description**: Rate limiting window in milliseconds
- **Required**: No
- **Default**: `900000` (15 minutes)
- **Example**: `RATE_LIMIT_WINDOW=900000`

### RATE_LIMIT_MAX
- **Description**: Maximum requests per window
- **Required**: No
- **Default**: `100`
- **Example**: `RATE_LIMIT_MAX=100`

### MAX_REQUEST_SIZE
- **Description**: Maximum request body size
- **Required**: No
- **Default**: `10mb`
- **Example**: `MAX_REQUEST_SIZE=10mb`

### BACKUP_SCHEDULE
- **Description**: Backup schedule in cron format
- **Required**: No
- **Default**: `0 2 * * *` (daily at 2 AM)
- **Example**: `BACKUP_SCHEDULE=0 2 * * *`

### BACKUP_RETENTION_DAYS
- **Description**: Number of days to keep backups
- **Required**: No
- **Default**: `30`
- **Example**: `BACKUP_RETENTION_DAYS=30`

### BACKUP_S3_BUCKET
- **Description**: S3 bucket for storing backups
- **Required**: No (for S3 backups)
- **Example**: `BACKUP_S3_BUCKET=your-backup-bucket`

### AWS_ACCESS_KEY_ID
- **Description**: AWS access key for S3 backups
- **Required**: No (for S3 backups)
- **Security**: Store securely
- **Example**: `AWS_ACCESS_KEY_ID=your-aws-access-key`

### AWS_SECRET_ACCESS_KEY
- **Description**: AWS secret key for S3 backups
- **Required**: No (for S3 backups)
- **Security**: Store securely
- **Example**: `AWS_SECRET_ACCESS_KEY=your-aws-secret-key`

## Frontend-Specific Variables

### REACT_APP_API_BASE_URL
- **Description**: Backend API URL for frontend
- **Required**: Yes
- **Example**: `REACT_APP_API_BASE_URL=https://api.yourdomain.com`

### REACT_APP_WS_URL
- **Description**: WebSocket URL for real-time updates
- **Required**: Yes
- **Example**: `REACT_APP_WS_URL=wss://api.yourdomain.com`

### REACT_APP_SENTRY_DSN
- **Description**: Sentry DSN for frontend error tracking
- **Required**: No
- **Example**: `REACT_APP_SENTRY_DSN=https://your-frontend-sentry-dsn@sentry.io/project-id`

### REACT_APP_VERSION
- **Description**: Frontend application version
- **Required**: No
- **Default**: `1.0.0`
- **Example**: `REACT_APP_VERSION=1.0.0`

## Environment Files

Create the following environment files:

### `.env` (Development)
```bash
NODE_ENV=development
DATABASE_URL=postgresql://postgres:password@localhost:5432/whatsapp_crm
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-development-jwt-secret
EVOLUTION_API_URL=http://localhost:8080
EVOLUTION_API_KEY=your-evolution-api-key
# ... other development variables
```

### `.env.production` (Production)
```bash
NODE_ENV=production
DATABASE_URL=postgresql://postgres:secure-password@postgres:5432/whatsapp_crm
REDIS_URL=redis://redis:6379
JWT_SECRET=your-very-secure-production-jwt-secret
CORS_ORIGINS=https://app.yourdomain.com
# ... other production variables
```

### `.env.test` (Testing)
```bash
NODE_ENV=test
TEST_DATABASE_URL=postgresql://postgres:password@localhost:5433/whatsapp_crm_test
TEST_REDIS_URL=redis://localhost:6380
JWT_SECRET=test-jwt-secret
MOCK_EXTERNAL_APIS=true
# ... other test variables
```

## Security Best Practices

1. **Never commit `.env` files** to version control
2. **Use strong, unique secrets** for production
3. **Rotate secrets regularly** in production environments
4. **Use environment-specific configurations** for different deployments
5. **Store sensitive values** in secure secret management systems
6. **Validate environment variables** on application startup
7. **Use HTTPS** for all production URLs
8. **Implement proper CORS** configuration for frontend origins

## Validation

The application validates required environment variables on startup. Missing or invalid variables will prevent the application from starting with appropriate error messages.

## Docker Compose Variables

When using Docker Compose, you can use environment files:

```bash
# Development
docker-compose --env-file .env up

# Production
docker-compose -f docker-compose.prod.yml --env-file .env.production up
```

## Kubernetes ConfigMaps and Secrets

For Kubernetes deployments, use ConfigMaps for non-sensitive data and Secrets for sensitive information:

```yaml
# ConfigMap example
apiVersion: v1
kind: ConfigMap
metadata:
  name: whatsapp-crm-config
data:
  NODE_ENV: "production"
  LOG_LEVEL: "info"
  
# Secret example
apiVersion: v1
kind: Secret
metadata:
  name: whatsapp-crm-secrets
type: Opaque
stringData:
  JWT_SECRET: "your-jwt-secret"
  DATABASE_URL: "postgresql://..."
```