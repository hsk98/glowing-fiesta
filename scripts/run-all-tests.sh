#!/bin/bash
set -e

echo "🧪 Running WhatsApp CRM Production Deployment Tests"
echo "================================================="

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

TESTS_PASSED=0
TESTS_FAILED=0

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo -e "${BLUE}[TEST]${NC} $1"
}

run_test() {
    local test_name="$1"
    local test_command="$2"
    local timeout="${3:-30}"
    
    echo -n "Testing $test_name... "
    
    if timeout "$timeout" bash -c "$test_command" > /dev/null 2>&1; then
        echo -e "${GREEN}PASS${NC}"
        ((TESTS_PASSED++))
        return 0
    else
        echo -e "${RED}FAIL${NC}"
        ((TESTS_FAILED++))
        echo "  Command: $test_command"
        return 1
    fi
}

detailed_test() {
    local test_name="$1"
    local test_command="$2"
    local timeout="${3:-30}"
    
    print_header "Running $test_name"
    
    if timeout "$timeout" bash -c "$test_command"; then
        print_status "$test_name: PASSED"
        ((TESTS_PASSED++))
        return 0
    else
        print_error "$test_name: FAILED"
        ((TESTS_FAILED++))
        return 1
    fi
}

wait_for_service() {
    local service_url="$1"
    local service_name="$2"
    local max_attempts=30
    local attempt=0
    
    print_header "Waiting for $service_name to be ready..."
    
    while [ $attempt -lt $max_attempts ]; do
        if curl -f -s "$service_url" > /dev/null 2>&1; then
            print_status "$service_name is ready"
            return 0
        fi
        
        echo -n "."
        sleep 2
        ((attempt++))
    done
    
    print_error "$service_name failed to start within $((max_attempts * 2)) seconds"
    return 1
}

# Check if Docker is running
check_docker() {
    print_header "Checking Docker setup"
    
    if ! command -v docker &> /dev/null; then
        print_error "Docker is not installed"
        exit 1
    fi
    
    if ! docker info &> /dev/null; then
        print_error "Docker daemon is not running"
        exit 1
    fi
    
    if ! command -v docker-compose &> /dev/null; then
        print_error "Docker Compose is not installed"
        exit 1
    fi
    
    print_status "Docker setup is valid"
}

# Setup test environment
setup_test_env() {
    print_header "Setting up test environment"
    
    # Create test environment file if it doesn't exist
    if [ ! -f .env.test ]; then
        print_status "Creating test environment file"
        cp .env.production.example .env.test
        
        # Update with test values
        sed -i 's/DOMAIN_NAME=.*/DOMAIN_NAME=localhost/' .env.test
        sed -i 's/NODE_ENV=.*/NODE_ENV=testing/' .env.test
        sed -i 's/POSTGRES_DB=.*/POSTGRES_DB=whatsapp_crm_test/' .env.test
        sed -i 's/POSTGRES_USER=.*/POSTGRES_USER=test_user/' .env.test
        sed -i 's/POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=test_password_123/' .env.test
        sed -i 's/REDIS_PASSWORD=.*/REDIS_PASSWORD=test_redis_123/' .env.test
        sed -i 's/JWT_SECRET=.*/JWT_SECRET=test_jwt_secret_for_testing_only/' .env.test
        sed -i 's/GRAFANA_ADMIN_PASSWORD=.*/GRAFANA_ADMIN_PASSWORD=test_admin_123/' .env.test
        
        # Disable S3 for testing
        sed -i 's/S3_BUCKET=.*/S3_BUCKET=/' .env.test
        sed -i 's/AWS_ACCESS_KEY_ID=.*/AWS_ACCESS_KEY_ID=/' .env.test
        sed -i 's/AWS_SECRET_ACCESS_KEY=.*/AWS_SECRET_ACCESS_KEY=/' .env.test
        
        # Disable email alerts for testing
        sed -i 's/EMAIL_ALERTS_ENABLED=.*/EMAIL_ALERTS_ENABLED=false/' .env.test
    fi
    
    # Create test backup directory
    mkdir -p /tmp/test-backups/{database,redis,files,logs}
    
    print_status "Test environment ready"
}

# Start services
start_services() {
    print_header "Starting test services"
    
    # Stop any existing services
    docker-compose -f docker-compose.prod.yml down > /dev/null 2>&1 || true
    
    # Start services with test configuration
    docker-compose -f docker-compose.prod.yml --env-file .env.test up -d
    
    print_status "Services started, waiting for initialization..."
    
    # Wait for critical services
    wait_for_service "http://localhost:9090/-/healthy" "Prometheus"
    wait_for_service "http://localhost:3001/api/health" "Grafana"
    
    # Wait a bit more for database initialization
    sleep 30
    
    print_status "All services are ready for testing"
}

# Service Health Tests
test_service_health() {
    print_header "🏥 Service Health Tests"
    
    run_test "Backend API Health" "curl -f -s http://localhost:3000/health"
    run_test "Grafana Health" "curl -f -s http://localhost:3001/api/health"
    run_test "Prometheus Health" "curl -f -s http://localhost:9090/-/healthy"
    run_test "Health Check Service" "curl -f -s http://localhost:3001/status"
    
    # Test metrics endpoints
    run_test "Prometheus Metrics" "curl -f -s http://localhost:9090/api/v1/targets | jq -e '.data.activeTargets | length > 0'"
    run_test "Health Check Metrics" "curl -f -s http://localhost:3001/metrics | grep -q 'service_health_status'"
}

# Database Tests
test_database() {
    print_header "🗄️ Database Tests"
    
    run_test "PostgreSQL Connection" "docker exec postgres-primary pg_isready -U test_user -d whatsapp_crm_test"
    run_test "Database Query" "docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c 'SELECT 1' -t -A | grep -q '1'"
    
    # Test database operations
    detailed_test "Database CRUD Operations" '
        docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c "
        CREATE TABLE IF NOT EXISTS test_table (id SERIAL PRIMARY KEY, name VARCHAR(50));
        INSERT INTO test_table (name) VALUES (\"test_data\");
        SELECT COUNT(*) FROM test_table;
        DROP TABLE test_table;
        " | grep -q "1"
    '
}

# Redis Tests
test_redis() {
    print_header "📦 Redis Tests"
    
    run_test "Redis Connection" "docker exec redis-master redis-cli -a test_redis_123 ping | grep -q PONG"
    
    # Test Redis operations
    detailed_test "Redis Operations" '
        docker exec redis-master redis-cli -a test_redis_123 set test_key "test_value" &&
        docker exec redis-master redis-cli -a test_redis_123 get test_key | grep -q "test_value" &&
        docker exec redis-master redis-cli -a test_redis_123 del test_key
    '
}

# Backup System Tests
test_backup_system() {
    print_header "💾 Backup System Tests"
    
    # Test database backup
    detailed_test "Database Backup" "BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-db"
    
    # Verify backup file exists
    run_test "Database Backup File Created" "ls -la /tmp/test-backups/database/*.sql* | wc -l | grep -q '[1-9]'"
    
    # Test Redis backup
    detailed_test "Redis Backup" "BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-redis"
    
    # Test backup health check
    detailed_test "Backup Health Check" "BACKUP_DIR=/tmp/test-backups ./scripts/backup-health-check.sh"
}

# Recovery System Tests
test_recovery_system() {
    print_header "🔄 Recovery System Tests"
    
    # Create test data
    print_status "Creating test data for recovery test..."
    docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c "
    CREATE TABLE IF NOT EXISTS recovery_test (id SERIAL PRIMARY KEY, data VARCHAR(100));
    INSERT INTO recovery_test (data) VALUES ('original_data');
    "
    
    # Perform backup
    BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh backup-db > /dev/null
    
    # Modify data
    docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c "
    UPDATE recovery_test SET data = 'modified_data';
    "
    
    # Find latest backup and restore
    LATEST_BACKUP=$(ls -t /tmp/test-backups/database/*.sql | head -1)
    
    detailed_test "Database Recovery" "
        BACKUP_DIR=/tmp/test-backups ./scripts/backup-restore.sh restore-db \"$LATEST_BACKUP\" << EOF
yes
EOF
    "
    
    # Verify recovery
    run_test "Recovery Verification" "
        docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c 'SELECT data FROM recovery_test;' -t -A | grep -q 'original_data'
    "
    
    # Cleanup
    docker exec postgres-primary psql -U test_user -d whatsapp_crm_test -c "DROP TABLE IF EXISTS recovery_test;" > /dev/null || true
}

# Monitoring Tests
test_monitoring() {
    print_header "📊 Monitoring Tests"
    
    run_test "Prometheus Targets" "curl -f -s http://localhost:9090/api/v1/targets | jq -e '.data.activeTargets[] | select(.health == \"up\")'"
    run_test "Grafana Datasources" "curl -f -s -u admin:test_admin_123 http://localhost:3001/api/datasources | jq -e 'length > 0'"
    
    # Test alerting configuration
    run_test "Alertmanager Config" "docker exec alertmanager cat /etc/alertmanager/alertmanager.yml | grep -q 'receivers'"
    
    # Test Loki logs
    run_test "Loki Health" "curl -f -s http://localhost:3100/ready | grep -q 'ready'"
}

# Error Tracking Tests
test_error_tracking() {
    print_header "🚨 Error Tracking Tests"
    
    run_test "Error Tracking Setup" "./scripts/error-tracking-setup.sh > /dev/null"
    run_test "Sentry Config Files" "test -f config/sentry/backend.js && test -f config/sentry/frontend.js"
    run_test "Alertmanager Config" "test -f monitoring/alertmanager/alertmanager.yml"
    run_test "Error Middleware" "test -f backend/src/middleware/errors/errorTracking.js"
}

# SSL and Security Tests (if applicable)
test_security() {
    print_header "🔒 Security Tests"
    
    # Test nginx configuration
    run_test "Nginx Config Test" "docker exec whatsapp-nginx nginx -t"
    
    # Test security headers (if nginx is serving on port 80/443)
    if curl -f -s http://localhost > /dev/null 2>&1; then
        run_test "Security Headers" "curl -I -s http://localhost | grep -E '(X-Frame-Options|X-Content-Type-Options|X-XSS-Protection)'"
    fi
    
    # Test container security
    run_test "Container Privileges" "docker inspect postgres-primary | jq -e '.[0].HostConfig.Privileged == false'"
}

# Performance Tests
test_performance() {
    print_header "⚡ Performance Tests"
    
    # Test response times
    run_test "API Response Time" "
        response_time=\$(curl -w '%{time_total}' -s -o /dev/null http://localhost:3000/health)
        echo \"Response time: \${response_time}s\"
        (( \$(echo \"\$response_time < 2.0\" | bc -l) ))
    " 60
    
    # Test resource usage
    run_test "Memory Usage" "
        mem_usage=\$(docker stats --no-stream --format 'table {{.MemPerc}}' | tail -n +2 | head -1 | sed 's/%//')
        echo \"Memory usage: \${mem_usage}%\"
        (( \$(echo \"\$mem_usage < 80.0\" | bc -l) ))
    " 30
}

# Integration Tests
test_integration() {
    print_header "🔗 Integration Tests"
    
    # Test service communication
    run_test "Backend-Database Communication" "
        docker exec whatsapp-backend timeout 10 node -e \"
        const { Pool } = require('pg');
        const pool = new Pool({
            host: 'postgres-primary',
            user: 'test_user',
            password: 'test_password_123',
            database: 'whatsapp_crm_test'
        });
        pool.query('SELECT 1').then(() => {
            console.log('OK');
            process.exit(0);
        }).catch(err => {
            console.error(err);
            process.exit(1);
        });
        \" | grep -q OK
    " 30
    
    # Test Redis communication
    run_test "Backend-Redis Communication" "
        docker exec whatsapp-backend timeout 10 node -e \"
        const Redis = require('redis');
        const client = Redis.createClient({
            host: 'redis-master',
            port: 6379,
            password: 'test_redis_123'
        });
        client.connect().then(() => client.ping()).then(() => {
            console.log('OK');
            process.exit(0);
        }).catch(err => {
            console.error(err);
            process.exit(1);
        });
        \" | grep -q OK
    " 30
}

# Cleanup test environment
cleanup() {
    print_header "🧹 Cleaning up test environment"
    
    # Stop services
    docker-compose -f docker-compose.prod.yml down > /dev/null 2>&1 || true
    
    # Remove test volumes
    docker volume prune -f > /dev/null 2>&1 || true
    
    # Clean up test backup files
    rm -rf /tmp/test-backups
    
    print_status "Cleanup completed"
}

# Main test execution
main() {
    print_status "Starting comprehensive production deployment tests..."
    echo ""
    
    # Setup
    check_docker
    setup_test_env
    start_services
    
    # Core functionality tests
    test_service_health
    test_database
    test_redis
    test_monitoring
    
    # Backup and recovery tests
    test_backup_system
    test_recovery_system
    
    # Additional tests
    test_error_tracking
    test_security
    test_performance
    test_integration
    
    # Cleanup
    cleanup
    
    # Summary
    echo ""
    print_header "📋 Test Summary"
    echo "==============="
    echo -e "Tests Passed: ${GREEN}$TESTS_PASSED${NC}"
    echo -e "Tests Failed: ${RED}$TESTS_FAILED${NC}"
    echo ""
    
    if [ $TESTS_FAILED -eq 0 ]; then
        echo -e "${GREEN}🎉 All tests passed! System is ready for production deployment.${NC}"
        echo ""
        echo "Next steps:"
        echo "1. Review the test results"
        echo "2. Set up your production environment variables"
        echo "3. Configure your domain and SSL certificates"
        echo "4. Deploy to production using the DEPLOYMENT.md guide"
        exit 0
    else
        echo -e "${RED}❌ Some tests failed. Please review and fix issues before production deployment.${NC}"
        echo ""
        echo "Troubleshooting:"
        echo "1. Check Docker logs: docker-compose -f docker-compose.prod.yml logs"
        echo "2. Verify system resources: df -h && free -h"
        echo "3. Check service status: docker-compose -f docker-compose.prod.yml ps"
        echo "4. Review the TESTING.md guide for detailed troubleshooting"
        exit 1
    fi
}

# Handle script interruption
trap cleanup EXIT INT TERM

# Run main function
main "$@"