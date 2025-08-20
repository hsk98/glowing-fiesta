# WhatsApp CRM Production Deployment Testing Guide

## Overview

This guide provides step-by-step instructions for testing the production deployment configuration in a safe environment before deploying to production.

## Table of Contents

1. [Testing Environment Setup](#testing-environment-setup)
2. [Local Testing](#local-testing)
3. [Staging Environment Testing](#staging-environment-testing)
4. [Production Readiness Testing](#production-readiness-testing)
5. [Performance Testing](#performance-testing)
6. [Disaster Recovery Testing](#disaster-recovery-testing)
7. [Security Testing](#security-testing)

## Testing Environment Setup

### Option 1: Local Development Testing

#### Prerequisites
```bash
# Ensure you have Docker and Docker Compose installed
docker --version
docker-compose --version

# Create test environment
mkdir -p ~/whatsapp-crm-test
cd ~/whatsapp-crm-test
```

#### Copy Configuration Files
```bash
# Copy all deployment files
cp -r /Users/app/whatsapp-bitrix-integration/* .

# Create test environment file
cp .env.production.example .env.test
```

#### Modify Test Configuration
```bash
# Edit test environment file
nano .env.test

# Use these test values:
DOMAIN_NAME=localhost
NODE_ENV=testing
POSTGRES_DB=whatsapp_crm_test
POSTGRES_USER=test_user
POSTGRES_PASSWORD=test_password_123
REDIS_PASSWORD=test_redis_123
JWT_SECRET=test_jwt_secret_for_testing_only
GRAFANA_ADMIN_PASSWORD=test_admin_123

# Disable S3 for local testing
S3_BUCKET=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=

# Use local SMTP for testing (optional)
SMTP_HOST=
EMAIL_ALERTS_ENABLED=false
```

### Option 2: Cloud VM Testing

#### Set Up Test VM
```bash
# Use a cloud provider (AWS, DigitalOcean, etc.)
# Recommended specs for testing:
# - 2 CPU cores
# - 4GB RAM
# - 40GB disk
# - Ubuntu 22.04 LTS

# SSH into test VM
ssh user@test-vm-ip

# Install dependencies (from DEPLOYMENT.md)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# ... (follow DEPLOYMENT.md prerequisites)
```

## Local Testing

### 1. Basic Service Testing

```bash
# Start services with test configuration
docker-compose -f docker-compose.prod.yml --env-file .env.test up -d

# Check if all services are running
docker-compose -f docker-compose.prod.yml ps

# Expected output: All services should show "Up" status
```

### 2. Health Check Testing

```bash
# Test individual service health
curl http://localhost:3000/health    # Backend API
curl http://localhost:8080/health    # Evolution API (if running)
curl http://localhost:3001/api/health # Grafana
curl http://localhost:9090/-/healthy  # Prometheus

# Test comprehensive health check
curl http://localhost:3001/status

# Expected: All services should return healthy status
```

### 3. Database Testing

```bash
# Test database connection
docker exec -it whatsapp-backend npm run db:test

# Check database tables
docker exec -it postgres-primary psql -U test_user -d whatsapp_crm_test -c "\dt"

# Test basic database operations
docker exec -it postgres-primary psql -U test_user -d whatsapp_crm_test -c "
CREATE TABLE test_table (id SERIAL PRIMARY KEY, name VARCHAR(50));
INSERT INTO test_table (name) VALUES ('test');
SELECT * FROM test_table;
DROP TABLE test_table;
"
```

### 4. Redis Testing

```bash
# Test Redis connection
docker exec -it redis-master redis-cli -a test_redis_123 ping

# Test basic Redis operations
docker exec -it redis-master redis-cli -a test_redis_123 set test_key "test_value"
docker exec -it redis-master redis-cli -a test_redis_123 get test_key
docker exec -it redis-master redis-cli -a test_redis_123 del test_key
```

### 5. Monitoring Testing

```bash
# Access Grafana (browser)
# URL: http://localhost:3001
# Username: admin
# Password: test_admin_123

# Check Prometheus targets (browser)
# URL: http://localhost:9090/targets
# All targets should be "UP"

# Test metrics endpoint
curl http://localhost:3001/metrics

# Test alerting (simulate high CPU)
docker run --rm -d --name cpu-stress busybox sh -c "while true; do :; done"
# Check if alerts trigger in Grafana
docker stop cpu-stress
```

## Backup and Recovery Testing

### 1. Backup System Testing

```bash
# Make backup scripts executable
chmod +x scripts/backup-*.sh

# Test database backup (without S3)
BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-db

# Check if backup file was created
ls -la /tmp/test-backups/database/

# Test Redis backup
BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-redis

# Test full backup
BACKUP_DIR=/tmp/test-backups S3_BUCKET= ./scripts/backup-restore.sh backup
```

### 2. Recovery Testing

```bash
# Create test data
docker exec -it postgres-primary psql -U test_user -d whatsapp_crm_test -c "
CREATE TABLE recovery_test (id SERIAL PRIMARY KEY, data VARCHAR(100));
INSERT INTO recovery_test (data) VALUES ('original data');
"

# Verify test data
docker exec -it postgres-primary psql -U test_user -d whatsapp_crm_test -c "
SELECT * FROM recovery_test;
"

# Perform backup
BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-db

# Modify data
docker exec -it postgres-primary psql -U test_user -d whatsapp_crm_test -c "
UPDATE recovery_test SET data = 'modified data';
"

# Restore from backup
LATEST_BACKUP=$(ls -t /tmp/test-backups/database/*.sql | head -1)
BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh restore-db "$LATEST_BACKUP"

# Verify restoration
docker exec -it postgres-primary psql -U test_user -d whatsapp_crm_test -c "
SELECT * FROM recovery_test;
"
# Should show "original data"
```

### 3. Health Check Testing

```bash
# Test backup health check
BACKUP_DIR=/tmp/test-backups ./scripts/backup-health-check.sh

# Expected: Should report on backup status and any issues
```

### 4. Scheduler Testing

```bash
# Test backup scheduler (dry run)
./scripts/backup-scheduler.sh status

# Install test cron jobs (be careful - this modifies crontab)
# ./scripts/backup-scheduler.sh install

# Remove test cron jobs
# ./scripts/backup-scheduler.sh remove
```

## SSL Testing (Cloud VM Only)

### 1. SSL Setup Testing

```bash
# Test SSL script (dry run)
./scripts/ssl-setup.sh --dry-run your-test-domain.com your-email@domain.com

# For actual SSL testing, you need a real domain pointing to your test VM
# ./scripts/ssl-setup.sh your-test-domain.com your-email@domain.com
```

### 2. SSL Configuration Testing

```bash
# Test SSL certificate (if you have a real domain)
openssl s_client -connect your-test-domain.com:443 -servername your-test-domain.com

# Check SSL Labs rating
curl -s "https://api.ssllabs.com/api/v3/analyze?host=your-test-domain.com"
```

## Error Tracking Testing

### 1. Sentry Configuration Testing

```bash
# Test error tracking setup
./scripts/error-tracking-setup.sh

# Check Sentry configuration files
cat config/sentry/backend.js
cat config/sentry/frontend.js
```

### 2. Alert Testing

```bash
# Test Slack webhook (if configured)
curl -X POST -H 'Content-type: application/json' \
  --data '{"text":"Test alert from WhatsApp CRM"}' \
  YOUR_SLACK_WEBHOOK_URL

# Test email alerts (if configured)
echo "Test alert" | mail -s "WhatsApp CRM Test" your-email@domain.com
```

## Performance Testing

### 1. Load Testing Setup

```bash
# Install load testing tools
sudo apt install -y apache2-utils siege

# Or install wrk
git clone https://github.com/wg/wrk.git
cd wrk && make && sudo cp wrk /usr/local/bin/
```

### 2. API Load Testing

```bash
# Test backend API with ab (Apache Bench)
ab -n 1000 -c 10 http://localhost:3000/health

# Test with wrk
wrk -t4 -c100 -d30s http://localhost:3000/health

# Test database performance
ab -n 100 -c 5 http://localhost:3000/api/users
```

### 3. Resource Monitoring During Load

```bash
# Monitor resources during load testing
docker stats

# Monitor system resources
htop
iotop

# Check Grafana dashboards for performance metrics
```

## Integration Testing

### 1. API Integration Testing

```bash
# Create test script for API endpoints
cat > test-api.sh << 'EOF'
#!/bin/bash
BASE_URL="http://localhost:3000"

# Test health endpoint
echo "Testing health endpoint..."
curl -s "$BASE_URL/health" | jq .

# Test API endpoints (adjust based on your actual API)
echo "Testing API endpoints..."
curl -s "$BASE_URL/api/status" | jq .

# Add more API tests based on your application
EOF

chmod +x test-api.sh
./test-api.sh
```

### 2. Database Integration Testing

```bash
# Test database migrations
docker exec -it whatsapp-backend npm run db:migrate

# Test database seeds
docker exec -it whatsapp-backend npm run db:seed

# Run application tests (if available)
docker exec -it whatsapp-backend npm test
```

## Security Testing

### 1. Network Security Testing

```bash
# Test port accessibility
nmap -p 80,443,3000,5432,6379 localhost

# Only ports 80 and 443 should be accessible externally
# Internal ports should be blocked
```

### 2. SSL Security Testing

```bash
# Test SSL configuration (if SSL is set up)
sslscan your-test-domain.com
# or
testssl.sh your-test-domain.com
```

### 3. Container Security Testing

```bash
# Check for security vulnerabilities in images
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
  -v $(pwd):/root/.cache/ aquasec/trivy:latest image postgres:15

# Check Docker configuration
docker run --rm -it -v /var/run/docker.sock:/var/run/docker.sock \
  docker/docker-bench-security
```

## Production Readiness Checklist

### Pre-Production Testing

```bash
# Run comprehensive test suite
./scripts/run-all-tests.sh  # Create this script to run all tests

# Checklist:
# ✅ All services start successfully
# ✅ Health checks pass
# ✅ Database connectivity works
# ✅ Redis connectivity works
# ✅ Monitoring is functional
# ✅ Backup system works
# ✅ Recovery system works
# ✅ SSL certificates are valid
# ✅ Security hardening is applied
# ✅ Performance meets requirements
# ✅ Error tracking is configured
# ✅ Logging is working
# ✅ Alerts are configured
```

### Create Comprehensive Test Script

```bash
# Create master test script
cat > scripts/run-all-tests.sh << 'EOF'
#!/bin/bash
set -e

echo "🧪 Running WhatsApp CRM Production Deployment Tests"
echo "================================================="

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

TESTS_PASSED=0
TESTS_FAILED=0

run_test() {
    local test_name="$1"
    local test_command="$2"
    
    echo -n "Testing $test_name... "
    
    if eval "$test_command" > /dev/null 2>&1; then
        echo -e "${GREEN}PASS${NC}"
        ((TESTS_PASSED++))
        return 0
    else
        echo -e "${RED}FAIL${NC}"
        ((TESTS_FAILED++))
        return 1
    fi
}

# Service Health Tests
echo "🏥 Health Check Tests"
run_test "Backend API Health" "curl -f http://localhost:3000/health"
run_test "Grafana Health" "curl -f http://localhost:3001/api/health"
run_test "Prometheus Health" "curl -f http://localhost:9090/-/healthy"
run_test "Health Check Service" "curl -f http://localhost:3001/status"

# Database Tests
echo "🗄️  Database Tests"
run_test "PostgreSQL Connection" "docker exec postgres-primary pg_isready -U test_user"
run_test "Database Query" "docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c 'SELECT 1' -t -A"

# Redis Tests
echo "📦 Redis Tests"
run_test "Redis Connection" "docker exec redis-master redis-cli -a test_redis_123 ping"

# Backup Tests
echo "💾 Backup Tests"
run_test "Database Backup" "BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-db"
run_test "Backup Health Check" "BACKUP_DIR=/tmp/test-backups ./scripts/backup-health-check.sh"

# Monitoring Tests
echo "📊 Monitoring Tests"
run_test "Prometheus Metrics" "curl -f http://localhost:9090/api/v1/targets"
run_test "Grafana Datasources" "curl -f -u admin:test_admin_123 http://localhost:3001/api/datasources"

# Summary
echo ""
echo "📋 Test Summary"
echo "==============="
echo -e "Tests Passed: ${GREEN}$TESTS_PASSED${NC}"
echo -e "Tests Failed: ${RED}$TESTS_FAILED${NC}"

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 All tests passed! System is ready for production.${NC}"
    exit 0
else
    echo -e "${RED}❌ Some tests failed. Please review and fix issues before production deployment.${NC}"
    exit 1
fi
EOF

chmod +x scripts/run-all-tests.sh
```

## Running the Complete Test Suite

```bash
# 1. Start test environment
docker-compose -f docker-compose.prod.yml --env-file .env.test up -d

# 2. Wait for services to be ready
sleep 60

# 3. Run all tests
./scripts/run-all-tests.sh

# 4. Clean up test environment
docker-compose -f docker-compose.prod.yml down -v
docker system prune -f
```

## Staging Environment Testing

For more realistic testing, set up a staging environment that mirrors production:

```bash
# 1. Use a separate server/VM for staging
# 2. Use production-like domain (staging.your-domain.com)
# 3. Use real SSL certificates
# 4. Configure actual S3 bucket for backups
# 5. Set up real monitoring alerts
# 6. Test with production-like data volumes
```

## Troubleshooting Test Issues

### Common Test Failures

1. **Services not starting**: Check logs with `docker-compose logs`
2. **Port conflicts**: Ensure ports 3000, 3001, 5432, 6379, 9090 are free
3. **Permission errors**: Check file permissions and Docker group membership
4. **Memory issues**: Ensure sufficient RAM (8GB+ recommended)
5. **Disk space**: Ensure sufficient disk space for backups and logs

### Debug Commands

```bash
# Check system resources
df -h
free -h
docker system df

# Check service logs
docker-compose -f docker-compose.prod.yml logs [service-name]

# Check network connectivity
docker network ls
docker network inspect whatsapp-bitrix-integration_default

# Check container status
docker ps -a
docker stats
```

This testing guide provides comprehensive coverage of all deployment components. Start with local testing, then move to staging, and finally production deployment with confidence.