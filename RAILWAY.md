# Railway Deployment Guide for WhatsApp CRM

## Overview

This guide explains how to deploy the WhatsApp-Bitrix24 Integration System on Railway, a modern cloud platform that simplifies deployment.

## Railway vs Traditional Deployment

| Feature | Traditional Deployment | Railway Deployment |
|---------|----------------------|-------------------|
| **Infrastructure** | Manage servers, Docker, networking | Fully managed platform |
| **Scaling** | Manual configuration | Automatic scaling |
| **SSL/HTTPS** | Manual Let's Encrypt setup | Automatic SSL certificates |
| **Database** | Self-hosted PostgreSQL/Redis | Managed PostgreSQL/Redis |
| **Monitoring** | Custom Prometheus/Grafana stack | Built-in metrics and logs |
| **Backups** | Custom backup scripts | Managed database backups |
| **Deployment** | Manual Docker Compose | Git-based deployments |

## Quick Start

### 1. Prerequisites

```bash
# Install Node.js (if not already installed)
# Visit: https://nodejs.org/

# Install Railway CLI
npm install -g @railway/cli

# Verify installation
railway --version
```

### 2. Automated Setup

```bash
# Run the automated setup script
./scripts/railway-setup.sh
```

This script will:
- Install Railway CLI (if needed)
- Log you into Railway
- Create a new project
- Set up PostgreSQL and Redis databases
- Configure environment variables
- Deploy your application

### 3. Manual Setup (Alternative)

If you prefer manual setup:

```bash
# Login to Railway
railway login

# Initialize project
railway init whatsapp-crm

# Add databases
railway add postgresql
railway add redis

# Set environment variables
railway variables set NODE_ENV=production
railway variables set JWT_SECRET=$(openssl rand -base64 64)
railway variables set ENCRYPTION_KEY=$(openssl rand -base64 32)

# Deploy
railway deploy
```

## Configuration Differences

### Environment Variables

Railway automatically provides database URLs, so your configuration becomes simpler:

```bash
# Traditional deployment
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=whatsapp_crm
POSTGRES_USER=user
POSTGRES_PASSWORD=password

# Railway deployment (automatic)
DATABASE_URL=postgresql://user:password@host:port/database
REDIS_URL=redis://user:password@host:port
```

### Removed Components for Railway

The following components from the traditional deployment are **not needed** on Railway:

❌ **Nginx reverse proxy** - Railway handles this  
❌ **Let's Encrypt SSL** - Railway provides automatic SSL  
❌ **Docker Compose** - Railway manages containers  
❌ **Prometheus/Grafana** - Railway has built-in monitoring  
❌ **Manual backup scripts** - Railway provides database backups  

### Simplified Architecture

```
Traditional: Browser → Nginx → Backend → PostgreSQL/Redis
Railway:     Browser → Railway Edge → Your App → Managed Databases
```

## Required Environment Variables

Set these in Railway dashboard or via CLI:

### Core Application
```bash
railway variables set NODE_ENV=production
railway variables set JWT_SECRET="your-64-char-secret"
railway variables set ENCRYPTION_KEY="your-32-char-key"
```

### API Integration
```bash
railway variables set EVOLUTION_API_KEY="your-evolution-key"
railway variables set BITRIX24_WEBHOOK_URL="https://your-bitrix24.bitrix24.com/rest/webhook/your-webhook"
```

### Optional Services
```bash
# Error tracking
railway variables set SENTRY_DSN="https://your-sentry-dsn@sentry.io/project"

# Notifications
railway variables set SLACK_WEBHOOK_URL="https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK"

# Email alerts
railway variables set SMTP_HOST="smtp.gmail.com"
railway variables set SMTP_USER="your-email@gmail.com"
railway variables set SMTP_PASSWORD="your-app-password"

# S3 backups (optional)
railway variables set S3_BUCKET="your-backup-bucket"
railway variables set AWS_ACCESS_KEY_ID="your-access-key"
railway variables set AWS_SECRET_ACCESS_KEY="your-secret-key"
```

## File Structure for Railway

```
whatsapp-bitrix-integration/
├── Dockerfile                 # Railway container definition
├── railway.json              # Railway configuration
├── server.js                 # Main server entry point
├── package.json              # Dependencies and scripts
├── .env.railway              # Environment variables template
├── src/                      # Application source code
├── scripts/
│   ├── railway-setup.sh      # Automated setup script
│   └── railway/
│       └── backup.js         # Railway-compatible backup script
└── docs/
    └── RAILWAY.md            # This file
```

## Deployment Process

### 1. Code Changes

```bash
# Make your changes
git add .
git commit -m "Update application"

# Deploy to Railway
railway deploy

# Or use Git-based deployment
git push origin main  # If connected to GitHub
```

### 2. Database Migrations

```bash
# Run database migrations
railway run npm run db:migrate

# Seed initial data
railway run npm run db:seed
```

### 3. Environment Updates

```bash
# Update environment variables
railway variables set NEW_VARIABLE="value"

# View current variables
railway variables
```

## Monitoring and Logs

### Built-in Railway Features

```bash
# View application logs
railway logs

# View database logs
railway logs --service postgresql

# View deployment history
railway deployments
```

### Custom Health Checks

Railway automatically monitors your `/health` endpoint:

```javascript
// Health check endpoint (included in server.js)
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV
  });
});
```

## Database Management

### PostgreSQL

```bash
# Connect to database
railway connect postgresql

# Create database backup
railway run node scripts/railway/backup.js

# View database metrics
railway metrics --service postgresql
```

### Redis

```bash
# Connect to Redis
railway connect redis

# View Redis metrics
railway metrics --service redis
```

## Custom Domains

```bash
# Add custom domain
railway domain add yourdomain.com

# Add subdomain
railway domain add api.yourdomain.com

# View domains
railway domain list
```

Railway automatically provisions SSL certificates for custom domains.

## Scaling Configuration

Railway can auto-scale your application based on CPU and memory usage:

```json
// In railway.json
{
  "deploy": {
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 3
  }
}
```

Or configure via dashboard:
- **Min instances**: 1
- **Max instances**: 5  
- **CPU target**: 70%
- **Memory target**: 80%

## Cost Estimation

### Railway Pricing (as of 2024)

| Plan | Price | Includes |
|------|-------|----------|
| **Hobby** | $5/month | 500 hours compute, 1GB RAM, 1GB storage |
| **Pro** | $20/month | Unlimited compute, 8GB RAM, 100GB storage |
| **Team** | Custom | Multiple projects, team collaboration |

### Database Add-ons

- **PostgreSQL**: $5-10/month (depending on plan)
- **Redis**: $5-10/month (depending on plan)

### Estimated Monthly Cost

For a production WhatsApp CRM system:
- **Small scale**: ~$15-20/month (Hobby + databases)
- **Medium scale**: ~$40-50/month (Pro + databases)
- **Large scale**: Custom pricing

## Migration from Traditional Deployment

If you're migrating from the traditional deployment:

### 1. Data Migration

```bash
# Export from current database
pg_dump your_current_db > backup.sql

# Import to Railway
railway connect postgresql
\i backup.sql
```

### 2. Environment Migration

```bash
# Export current environment
cat .env.production > migration.env

# Set in Railway (script will help convert format)
./scripts/railway-setup.sh migrate-env migration.env
```

### 3. File Storage Migration

```bash
# Upload files to S3 or Railway volumes
railway volumes create uploads
railway volumes upload uploads ./uploads/
```

## Backup Strategy on Railway

### Automatic Database Backups

Railway provides automatic database backups:
- **Frequency**: Daily
- **Retention**: 7 days (Hobby), 30 days (Pro)
- **Location**: Railway's infrastructure

### Custom S3 Backups (Optional)

For additional backup security:

```bash
# Set up S3 backup
railway variables set S3_BUCKET="whatsapp-crm-backups"
railway variables set AWS_ACCESS_KEY_ID="your-key"
railway variables set AWS_SECRET_ACCESS_KEY="your-secret"

# Run backup
railway run node scripts/railway/backup.js
```

### Backup Schedule

```bash
# Add to package.json scripts
"backup": "node scripts/railway/backup.js",
"backup:schedule": "node -e \"setInterval(() => require('./scripts/railway/backup.js').backupDatabase(), 24*60*60*1000)\""
```

## Security on Railway

### Automatic Security Features

✅ **HTTPS by default** - All traffic encrypted  
✅ **Environment isolation** - Variables are encrypted  
✅ **Network isolation** - Services are isolated  
✅ **Automatic updates** - Platform security patches  

### Additional Security

```bash
# Set security headers
railway variables set HELMET_ENABLED=true

# Enable rate limiting
railway variables set RATE_LIMIT_ENABLED=true
railway variables set RATE_LIMIT_MAX=100

# Configure CORS
railway variables set CORS_ORIGIN="https://yourdomain.com"
```

## Troubleshooting

### Common Issues

#### Build Failures
```bash
# Check build logs
railway logs --deployment

# Rebuild
railway redeploy
```

#### Database Connection Issues
```bash
# Verify database URL
railway variables | grep DATABASE_URL

# Test connection
railway run node -e "console.log(process.env.DATABASE_URL)"
```

#### Memory Issues
```bash
# Check memory usage
railway metrics

# Increase memory limit (Pro plan)
# Configure in Railway dashboard
```

### Debug Commands

```bash
# SSH into container (Pro plan)
railway shell

# View environment variables
railway variables

# Check service status
railway status

# View deployment history
railway deployments
```

## Best Practices for Railway

### 1. Environment Management
- Use Railway's built-in environment variables
- Never commit secrets to Git
- Use different projects for staging/production

### 2. Database Management
- Use Railway's managed databases
- Enable automatic backups
- Monitor connection pool usage

### 3. Monitoring
- Use Railway's built-in metrics
- Set up external monitoring (optional)
- Monitor costs and usage

### 4. Deployment
- Use Git-based deployment for CI/CD
- Test in staging environment first
- Use Railway's rollback feature when needed

## Comparison: Railway vs Traditional

### Advantages of Railway

✅ **Faster deployment** - Minutes vs hours  
✅ **Less maintenance** - No server management  
✅ **Automatic scaling** - Handles traffic spikes  
✅ **Built-in SSL** - No certificate management  
✅ **Managed databases** - Automatic backups/updates  
✅ **Simpler architecture** - Less complexity  

### When to Use Traditional Deployment

- Need full control over infrastructure
- Have specific compliance requirements
- Running multiple applications on same server
- Need custom monitoring/logging
- Budget constraints (for high-traffic apps)

## Support and Resources

- **Railway Documentation**: https://docs.railway.app/
- **Railway Community**: https://discord.gg/railway
- **Railway Status**: https://status.railway.app/
- **Pricing**: https://railway.app/pricing

## Conclusion

Railway deployment significantly simplifies the deployment process while maintaining production-ready features. It's ideal for:

- **Small to medium applications**
- **Teams wanting to focus on development**
- **Projects needing rapid deployment**
- **Applications requiring automatic scaling**

The traditional deployment approach is better for:

- **Large-scale applications with specific requirements**
- **Organizations with existing infrastructure**
- **Applications needing custom monitoring stacks**
- **High-traffic applications where cost is a major factor**

Choose based on your specific needs, team expertise, and scalability requirements.