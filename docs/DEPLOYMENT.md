# Deployment Guide

This guide covers deploying the WhatsApp-Bitrix24 Integration application to various environments.

## Prerequisites

- Docker and Docker Compose
- Node.js 18+ (for non-Docker deployments)
- PostgreSQL 13+
- Redis 6+
- SSL certificates (for production)

## Environment Setup

### 1. Environment Variables

Copy and configure environment files:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

### 2. Required Configuration

**WhatsApp Business API:**
- Business Account ID
- Phone Number ID
- Access Token
- Verify Token
- Webhook URL

**Bitrix24:**
- Domain (yourcompany.bitrix24.com)
- Client ID and Secret
- Webhook URL

**Database:**
- PostgreSQL connection string
- Redis connection string

**Security:**
- JWT secret key
- Webhook secret
- Encryption key

## Development Deployment

### Using Docker Compose

1. **Start all services:**
   ```bash
   docker-compose up -d
   ```

2. **Check service status:**
   ```bash
   docker-compose ps
   ```

3. **View logs:**
   ```bash
   docker-compose logs -f [service_name]
   ```

### Manual Setup

1. **Database setup:**
   ```bash
   # PostgreSQL
   createdb whatsapp_bitrix_integration
   psql whatsapp_bitrix_integration < database/init.sql
   psql whatsapp_bitrix_integration < database/seed.sql
   
   # Redis
   redis-server
   ```

2. **Backend:**
   ```bash
   cd backend
   npm install
   npm run dev
   ```

3. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm start
   ```

## Production Deployment

### Option 1: Docker Compose (Recommended)

1. **Create production compose file:**
   ```yaml
   # docker-compose.prod.yml
   version: '3.8'
   
   services:
     postgres:
       image: postgres:15-alpine
       environment:
         POSTGRES_DB: ${DB_NAME}
         POSTGRES_USER: ${DB_USER}
         POSTGRES_PASSWORD: ${DB_PASSWORD}
       volumes:
         - postgres_data:/var/lib/postgresql/data
         - ./database/init.sql:/docker-entrypoint-initdb.d/01-init.sql
       restart: unless-stopped
   
     redis:
       image: redis:7-alpine
       volumes:
         - redis_data:/data
       restart: unless-stopped
   
     backend:
       build:
         context: ./backend
         dockerfile: Dockerfile.prod
       environment:
         NODE_ENV: production
       depends_on:
         - postgres
         - redis
       restart: unless-stopped
   
     frontend:
       build:
         context: ./frontend
         dockerfile: Dockerfile.prod
       depends_on:
         - backend
       restart: unless-stopped
   
     nginx:
       image: nginx:alpine
       ports:
         - "80:80"
         - "443:443"
       volumes:
         - ./docker/nginx/nginx.prod.conf:/etc/nginx/nginx.conf
         - ./docker/nginx/ssl:/etc/nginx/ssl
       depends_on:
         - frontend
         - backend
       restart: unless-stopped
   
   volumes:
     postgres_data:
     redis_data:
   ```

2. **Deploy:**
   ```bash
   docker-compose -f docker-compose.prod.yml up -d
   ```

### Option 2: Cloud Deployment

#### AWS ECS with Fargate

1. **Build and push images:**
   ```bash
   # Build images
   docker build -t whatsapp-bitrix-backend ./backend
   docker build -t whatsapp-bitrix-frontend ./frontend
   
   # Tag for ECR
   docker tag whatsapp-bitrix-backend:latest 123456789.dkr.ecr.region.amazonaws.com/whatsapp-bitrix-backend:latest
   docker tag whatsapp-bitrix-frontend:latest 123456789.dkr.ecr.region.amazonaws.com/whatsapp-bitrix-frontend:latest
   
   # Push to ECR
   docker push 123456789.dkr.ecr.region.amazonaws.com/whatsapp-bitrix-backend:latest
   docker push 123456789.dkr.ecr.region.amazonaws.com/whatsapp-bitrix-frontend:latest
   ```

2. **Create ECS task definition:**
   ```json
   {
     "family": "whatsapp-bitrix-integration",
     "networkMode": "awsvpc",
     "requiresCompatibilities": ["FARGATE"],
     "cpu": "512",
     "memory": "1024",
     "executionRoleArn": "arn:aws:iam::account:role/ecsTaskExecutionRole",
     "containerDefinitions": [
       {
         "name": "backend",
         "image": "123456789.dkr.ecr.region.amazonaws.com/whatsapp-bitrix-backend:latest",
         "portMappings": [
           {
             "containerPort": 3001,
             "protocol": "tcp"
           }
         ],
         "environment": [
           {
             "name": "NODE_ENV",
             "value": "production"
           }
         ],
         "logConfiguration": {
           "logDriver": "awslogs",
           "options": {
             "awslogs-group": "/ecs/whatsapp-bitrix",
             "awslogs-region": "us-east-1",
             "awslogs-stream-prefix": "backend"
           }
         }
       }
     ]
   }
   ```

#### Google Cloud Run

1. **Build and deploy backend:**
   ```bash
   cd backend
   gcloud builds submit --tag gcr.io/PROJECT_ID/whatsapp-bitrix-backend
   gcloud run deploy whatsapp-bitrix-backend \
     --image gcr.io/PROJECT_ID/whatsapp-bitrix-backend \
     --platform managed \
     --region us-central1 \
     --allow-unauthenticated
   ```

2. **Build and deploy frontend:**
   ```bash
   cd frontend
   gcloud builds submit --tag gcr.io/PROJECT_ID/whatsapp-bitrix-frontend
   gcloud run deploy whatsapp-bitrix-frontend \
     --image gcr.io/PROJECT_ID/whatsapp-bitrix-frontend \
     --platform managed \
     --region us-central1 \
     --allow-unauthenticated
   ```

#### DigitalOcean App Platform

Create `app.yaml`:
```yaml
name: whatsapp-bitrix-integration
services:
- name: backend
  source_dir: backend
  build_command: npm run build
  run_command: npm start
  environment_slug: node-js
  instance_count: 1
  instance_size_slug: basic-xxs
  envs:
  - key: NODE_ENV
    value: production
  - key: DATABASE_URL
    value: ${db.DATABASE_URL}
  
- name: frontend
  source_dir: frontend
  build_command: npm run build
  run_command: npm start
  environment_slug: node-js
  instance_count: 1
  instance_size_slug: basic-xxs
  
databases:
- name: db
  engine: PG
  version: "13"
  size: basic-xs
```

## SSL Configuration

### Using Let's Encrypt with Certbot

1. **Install Certbot:**
   ```bash
   sudo apt-get update
   sudo apt-get install certbot python3-certbot-nginx
   ```

2. **Generate certificates:**
   ```bash
   sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
   ```

3. **Auto-renewal:**
   ```bash
   sudo crontab -e
   # Add: 0 12 * * * /usr/bin/certbot renew --quiet
   ```

### Manual SSL Configuration

1. **Update nginx configuration:**
   ```nginx
   server {
       listen 443 ssl http2;
       server_name yourdomain.com;
       
       ssl_certificate /etc/nginx/ssl/yourdomain.com.crt;
       ssl_certificate_key /etc/nginx/ssl/yourdomain.com.key;
       
       ssl_protocols TLSv1.2 TLSv1.3;
       ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512;
       ssl_prefer_server_ciphers off;
       
       # Your location blocks here
   }
   
   server {
       listen 80;
       server_name yourdomain.com;
       return 301 https://$server_name$request_uri;
   }
   ```

## Monitoring and Logging

### Health Checks

The application provides health check endpoints:

- Backend: `GET /health`
- Frontend: Available through load balancer

### Logging Configuration

1. **Application logs:**
   ```bash
   # View Docker logs
   docker-compose logs -f backend
   docker-compose logs -f frontend
   
   # Log rotation
   docker-compose up -d --log-opt max-size=10m --log-opt max-file=3
   ```

2. **Database logs:**
   ```bash
   # PostgreSQL logs
   docker exec -it postgres tail -f /var/log/postgresql/postgresql.log
   ```

### Monitoring Stack

Add to `docker-compose.monitoring.yml`:

```yaml
version: '3.8'

services:
  prometheus:
    image: prom/prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
  
  grafana:
    image: grafana/grafana
    ports:
      - "3001:3000"
    volumes:
      - grafana_data:/var/lib/grafana
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin

volumes:
  grafana_data:
```

## Backup and Recovery

### Database Backup

1. **Automated backup script:**
   ```bash
   #!/bin/bash
   # backup.sh
   
   DATE=$(date +%Y%m%d_%H%M%S)
   BACKUP_DIR="/backups"
   DB_NAME="whatsapp_bitrix_integration"
   
   # Create backup
   docker exec postgres pg_dump -U postgres $DB_NAME > $BACKUP_DIR/backup_$DATE.sql
   
   # Compress
   gzip $BACKUP_DIR/backup_$DATE.sql
   
   # Remove old backups (keep 7 days)
   find $BACKUP_DIR -name "backup_*.sql.gz" -mtime +7 -delete
   ```

2. **Restore from backup:**
   ```bash
   # Restore database
   gunzip -c backup_20240101_120000.sql.gz | docker exec -i postgres psql -U postgres -d whatsapp_bitrix_integration
   ```

### Application Data Backup

```bash
# Backup uploaded files
tar -czf uploads_backup_$(date +%Y%m%d).tar.gz uploads/

# Backup configuration
tar -czf config_backup_$(date +%Y%m%d).tar.gz .env backend/.env frontend/.env
```

## Troubleshooting

### Common Issues

1. **Database connection errors:**
   ```bash
   # Check database status
   docker-compose exec postgres pg_isready -U postgres
   
   # Check logs
   docker-compose logs postgres
   ```

2. **Application won't start:**
   ```bash
   # Check environment variables
   docker-compose config
   
   # Check service dependencies
   docker-compose ps
   ```

3. **High memory usage:**
   ```bash
   # Monitor resource usage
   docker stats
   
   # Adjust memory limits in docker-compose.yml
   ```

### Performance Optimization

1. **Database optimization:**
   ```sql
   -- Check slow queries
   SELECT query, mean_time, calls 
   FROM pg_stat_statements 
   ORDER BY mean_time DESC LIMIT 10;
   
   -- Analyze table statistics
   ANALYZE;
   ```

2. **Application optimization:**
   ```bash
   # Enable Node.js production optimizations
   NODE_ENV=production
   
   # Use PM2 for process management
   npm install -g pm2
   pm2 start src/index.js --name whatsapp-bitrix-backend
   ```

## Security Checklist

- [ ] SSL/TLS certificates installed and configured
- [ ] Environment variables secured (no secrets in code)
- [ ] Database access restricted to application only
- [ ] Regular security updates applied
- [ ] Webhook signatures verified
- [ ] Rate limiting configured
- [ ] Input validation implemented
- [ ] CORS properly configured
- [ ] Security headers set in nginx
- [ ] Backup encryption enabled