# WhatsApp CRM Production Deployment Guide

## Overview

This guide provides comprehensive instructions for deploying the WhatsApp-Bitrix24 Integration System to production, including configuration, monitoring, backup, and maintenance procedures.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Server Setup](#server-setup)
3. [Application Deployment](#application-deployment)
4. [SSL Configuration](#ssl-configuration)
5. [Monitoring Setup](#monitoring-setup)
6. [Backup Configuration](#backup-configuration)
7. [Security Hardening](#security-hardening)
8. [Post-Deployment](#post-deployment)
9. [Maintenance](#maintenance)
10. [Troubleshooting](#troubleshooting)

## Prerequisites

### System Requirements

- **Operating System**: Ubuntu 22.04 LTS or CentOS 8+
- **CPU**: 4+ cores (8+ recommended)
- **RAM**: 8GB minimum (16GB+ recommended)
- **Storage**: 100GB minimum (SSD recommended)
- **Network**: Static IP address, ports 80/443 open

### Required Software

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Install AWS CLI (for S3 backups)
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install

# Install additional tools
sudo apt install -y git curl wget unzip postgresql-client redis-tools
```

### DNS Configuration

Before deployment, ensure DNS records are properly configured:

```bash
# A record pointing to your server IP
your-domain.com    A    YOUR_SERVER_IP

# Optional: WWW redirect
www.your-domain.com    CNAME    your-domain.com
```

## Server Setup

### 1. Create Application User

```bash
# Create dedicated user for the application
sudo useradd -m -s /bin/bash whatsapp-crm
sudo usermod -aG docker whatsapp-crm
sudo su - whatsapp-crm
```

### 2. Clone Repository

```bash
# Clone the application repository
git clone https://github.com/your-org/whatsapp-bitrix-integration.git
cd whatsapp-bitrix-integration

# Set up directory structure
mkdir -p {logs,backups,ssl,secrets}
chmod 700 secrets
```

### 3. Configure Firewall

```bash
# Configure UFW firewall
sudo ufw enable
sudo ufw allow ssh
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# Allow Docker subnet (adjust as needed)
sudo ufw allow from 172.16.0.0/12
```

## Application Deployment

### 1. Environment Configuration

```bash
# Copy and configure environment file
cp .env.production.example .env.production

# Edit environment file with your values
nano .env.production
```

**Key environment variables to configure:**

```bash
# Domain Configuration
DOMAIN_NAME=your-domain.com

# Database Configuration
POSTGRES_DB=whatsapp_crm_prod
POSTGRES_USER=whatsapp_user
POSTGRES_PASSWORD=GENERATE_STRONG_PASSWORD

# Redis Configuration
REDIS_PASSWORD=GENERATE_STRONG_PASSWORD

# Security
JWT_SECRET=GENERATE_LONG_RANDOM_STRING
ENCRYPTION_KEY=GENERATE_32_CHAR_KEY

# API Keys
EVOLUTION_API_KEY=your_evolution_api_key
BITRIX24_WEBHOOK_URL=your_bitrix24_webhook

# Monitoring
GRAFANA_ADMIN_PASSWORD=GENERATE_STRONG_PASSWORD
PROMETHEUS_RETENTION_TIME=365d

# Backup Configuration
S3_BUCKET=whatsapp-crm-backups
AWS_ACCESS_KEY_ID=your_aws_key
AWS_SECRET_ACCESS_KEY=your_aws_secret

# Alert Configuration
SLACK_WEBHOOK_URL=your_slack_webhook
ALERT_EMAIL_TO=admin@your-domain.com
SMTP_HOST=smtp.your-provider.com
SMTP_USER=alerts@your-domain.com
SMTP_PASSWORD=smtp_password
```

### 2. Generate Secrets

```bash
# Generate database password
openssl rand -base64 32 > secrets/db_password

# Generate JWT secret
openssl rand -base64 64 > secrets/jwt_secret

# Generate encryption key
openssl rand -base64 32 > secrets/encryption_key

# Set proper permissions
chmod 600 secrets/*
```

### 3. Deploy Services

```bash
# Pull latest images
docker-compose -f docker-compose.prod.yml pull

# Start services in detached mode
docker-compose -f docker-compose.prod.yml up -d

# Check service status
docker-compose -f docker-compose.prod.yml ps
```

### 4. Initialize Database

```bash
# Wait for database to be ready
sleep 30

# Run database migrations
docker exec -it whatsapp-backend npm run db:migrate

# Seed initial data (if applicable)
docker exec -it whatsapp-backend npm run db:seed
```

## SSL Configuration

### 1. Automated SSL Setup

```bash
# Run SSL setup script
chmod +x scripts/ssl-setup.sh
./scripts/ssl-setup.sh

# Follow prompts to:
# - Enter domain name
# - Enter email for Let's Encrypt
# - Configure automatic renewal
```

### 2. Manual SSL Setup (Alternative)

```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx

# Stop nginx temporarily
docker-compose -f docker-compose.prod.yml stop nginx

# Get certificate
sudo certbot certonly --standalone -d your-domain.com -d www.your-domain.com

# Copy certificates to project directory
sudo cp /etc/letsencrypt/live/your-domain.com/fullchain.pem ssl/
sudo cp /etc/letsencrypt/live/your-domain.com/privkey.pem ssl/
sudo chown whatsapp-crm:whatsapp-crm ssl/*

# Restart nginx
docker-compose -f docker-compose.prod.yml start nginx
```

### 3. Verify SSL Configuration

```bash
# Test SSL configuration
openssl s_client -connect your-domain.com:443 -servername your-domain.com

# Check certificate expiration
echo | openssl s_client -connect your-domain.com:443 2>/dev/null | openssl x509 -noout -dates

# Test with SSL Labs (external)
curl -s "https://api.ssllabs.com/api/v3/analyze?host=your-domain.com"
```

## Monitoring Setup

### 1. Configure Grafana

```bash
# Access Grafana web interface
# URL: https://your-domain.com:3001
# Username: admin
# Password: (from GRAFANA_ADMIN_PASSWORD in .env.production)

# Import pre-configured dashboards
# Navigate to + > Import > Upload JSON files from monitoring/grafana/dashboards/
```

### 2. Configure Prometheus

```bash
# Verify Prometheus targets
curl http://localhost:9090/api/v1/targets

# Check Prometheus configuration
docker exec -it prometheus cat /etc/prometheus/prometheus.yml
```

### 3. Set Up Alerting

```bash
# Configure Alertmanager
docker exec -it alertmanager cat /etc/alertmanager/alertmanager.yml

# Test alert notifications
curl -H "Content-Type: application/json" -d '[{"labels":{"alertname":"test"}}]' http://localhost:9093/api/v1/alerts
```

### 4. Health Check Service

```bash
# Verify health check service
curl http://localhost:3001/status

# Check health check logs
docker logs whatsapp-healthcheck --tail 50
```

## Backup Configuration

### 1. Set Up Backup Scripts

```bash
# Make backup scripts executable
chmod +x scripts/backup-*.sh

# Test backup functionality
./scripts/backup-restore.sh backup-db

# Configure S3 bucket
aws s3 mb s3://whatsapp-crm-backups --region us-east-1

# Set up lifecycle policy
aws s3api put-bucket-lifecycle-configuration \
  --bucket whatsapp-crm-backups \
  --lifecycle-configuration file://scripts/s3-lifecycle.json
```

### 2. Schedule Automated Backups

```bash
# Install backup scheduler
./scripts/backup-scheduler.sh install

# Verify cron jobs
crontab -l | grep backup

# Test backup system
./scripts/backup-scheduler.sh test
```

### 3. Configure Backup Monitoring

```bash
# Set up backup health checks
./scripts/backup-health-check.sh

# Configure backup alerts
# (Alerts are automatically configured via backup scripts)
```

## Security Hardening

### 1. System Security

```bash
# Disable root login
sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config

# Configure SSH key authentication
# Disable password authentication (after setting up SSH keys)
sudo sed -i 's/#PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config
sudo systemctl restart ssh

# Install fail2ban
sudo apt install fail2ban
sudo systemctl enable fail2ban
```

### 2. Docker Security

```bash
# Configure Docker daemon security
sudo tee /etc/docker/daemon.json << EOF
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "live-restore": true,
  "userland-proxy": false,
  "no-new-privileges": true
}
EOF

sudo systemctl restart docker
```

### 3. Application Security

```bash
# Set up security headers in Nginx
# (Already configured in nginx/nginx.conf)

# Configure rate limiting
# (Already configured in nginx configuration)

# Set up intrusion detection
sudo apt install aide
sudo aide --init
sudo mv /var/lib/aide/aide.db.new /var/lib/aide/aide.db
```

## Post-Deployment

### 1. Verification Checklist

```bash
# Check all services are running
docker-compose -f docker-compose.prod.yml ps

# Test application endpoints
curl -k https://your-domain.com/health
curl -k https://your-domain.com/api/health

# Verify SSL certificate
curl -vI https://your-domain.com 2>&1 | grep -A 5 "Server certificate"

# Test database connectivity
docker exec -it whatsapp-backend npm run db:test

# Verify monitoring
curl http://localhost:9090/targets  # Prometheus
curl http://localhost:3001/api/health  # Grafana

# Test backup system
./scripts/backup-restore.sh backup-db
```

### 2. Performance Optimization

```bash
# Configure system limits
echo "whatsapp-crm soft nofile 65536" | sudo tee -a /etc/security/limits.conf
echo "whatsapp-crm hard nofile 65536" | sudo tee -a /etc/security/limits.conf

# Optimize PostgreSQL
docker exec -it postgres-primary psql -U whatsapp_user -d whatsapp_crm_prod -c "
ANALYZE;
VACUUM FULL;
REINDEX DATABASE whatsapp_crm_prod;
"

# Configure log rotation
sudo tee /etc/logrotate.d/whatsapp-crm << EOF
/var/log/whatsapp-crm/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    copytruncate
}
EOF
```

### 3. Documentation

```bash
# Create deployment log
cat > deployment-log.txt << EOF
Deployment Date: $(date)
Domain: your-domain.com
Server IP: $(curl -s ifconfig.me)
Docker Version: $(docker --version)
Application Version: $(git rev-parse HEAD)
SSL Certificate: Let's Encrypt
Backup Location: S3 bucket whatsapp-crm-backups
Monitoring: Grafana + Prometheus
EOF
```

## Maintenance

### Daily Maintenance

```bash
# Check system resources
df -h
free -h
docker system df

# Review logs
docker-compose -f docker-compose.prod.yml logs --tail 100

# Verify backups
./scripts/backup-health-check.sh

# Check SSL certificate expiration
./scripts/ssl-setup.sh check
```

### Weekly Maintenance

```bash
# Update system packages
sudo apt update && sudo apt upgrade -y

# Clean up Docker resources
docker system prune -f

# Test backup restoration
./scripts/backup-restore.sh list
# Test restore with a recent backup

# Review security logs
sudo tail -100 /var/log/auth.log
sudo fail2ban-client status
```

### Monthly Maintenance

```bash
# Update Docker images
docker-compose -f docker-compose.prod.yml pull
docker-compose -f docker-compose.prod.yml up -d

# Full backup verification
./scripts/backup-scheduler.sh test

# Performance review
# Check Grafana dashboards for performance metrics
# Review database performance
# Analyze application logs

# Security audit
# Review access logs
# Update passwords and API keys
# Check for security updates
```

## Troubleshooting

### Common Issues

#### Service Won't Start

```bash
# Check logs
docker-compose -f docker-compose.prod.yml logs [service-name]

# Check disk space
df -h

# Check memory usage
free -h

# Restart specific service
docker-compose -f docker-compose.prod.yml restart [service-name]
```

#### SSL Certificate Issues

```bash
# Check certificate validity
openssl x509 -in ssl/fullchain.pem -text -noout

# Renew certificate
./scripts/ssl-setup.sh renew

# Check nginx configuration
docker exec -it whatsapp-nginx nginx -t
```

#### Database Connection Issues

```bash
# Check database service
docker-compose -f docker-compose.prod.yml logs postgres-primary

# Test database connection
docker exec -it postgres-primary psql -U whatsapp_user -d whatsapp_crm_prod -c "SELECT 1;"

# Check connection pool
docker exec -it whatsapp-backend npm run db:pool-status
```

#### High Resource Usage

```bash
# Check system resources
htop
iotop
nethogs

# Check Docker stats
docker stats

# Analyze logs for errors
grep -i error /var/log/whatsapp-crm/*.log

# Restart services if needed
docker-compose -f docker-compose.prod.yml restart
```

### Log Locations

- **Application Logs**: `/var/log/whatsapp-crm/`
- **Docker Logs**: `docker-compose logs`
- **Nginx Logs**: `/var/log/nginx/`
- **System Logs**: `/var/log/syslog`
- **Backup Logs**: `/var/log/backups/`

### Monitoring URLs

- **Application**: `https://your-domain.com`
- **Grafana**: `https://your-domain.com:3001`
- **Prometheus**: `http://localhost:9090`
- **Health Check**: `https://your-domain.com/health`

### Support Contacts

- **Technical Support**: [Your contact information]
- **Emergency Contact**: [Emergency contact]
- **Hosting Provider**: [Provider support]

## Security Considerations

### Regular Security Tasks

1. **Monthly Password Rotation**
   - Database passwords
   - API keys
   - Admin credentials

2. **SSL Certificate Monitoring**
   - Auto-renewal verification
   - Certificate expiration alerts

3. **Security Updates**
   - Operating system patches
   - Docker image updates
   - Application dependencies

4. **Access Review**
   - SSH key management
   - User access review
   - API key usage audit

### Security Monitoring

- Monitor failed login attempts
- Review nginx access logs
- Check for unusual network activity
- Monitor resource usage patterns

## Scaling Considerations

### Horizontal Scaling

```bash
# Scale specific services
docker-compose -f docker-compose.prod.yml up -d --scale backend=3

# Load balancer configuration
# Update nginx upstream configuration

# Database read replicas
# Configure PostgreSQL streaming replication
```

### Vertical Scaling

```bash
# Increase resource limits in docker-compose.prod.yml
# Monitor resource usage with Grafana
# Plan capacity based on growth metrics
```

## Disaster Recovery

Refer to the comprehensive [Disaster Recovery Plan](scripts/disaster-recovery-plan.md) for detailed procedures on:

- Complete system recovery
- Database restoration
- Data corruption recovery
- Security incident response

---

**Last Updated**: [Current Date]
**Document Version**: 1.0
**Next Review**: [Date + 3 months]