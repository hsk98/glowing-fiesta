#!/bin/bash

# Error Tracking and Alerting Setup Script
# WhatsApp-Bitrix24 Integration System

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${GREEN}🚨 Setting up Error Tracking and Alerting System${NC}"
echo "==========================================================="

# Function to print colored output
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
    echo -e "${BLUE}[SETUP]${NC} $1"
}

# Check if required environment variables are set
check_environment() {
    print_header "Checking environment configuration..."
    
    local missing_vars=()
    
    if [ -z "$SENTRY_DSN" ]; then
        missing_vars+=("SENTRY_DSN")
    fi
    
    if [ -z "$SLACK_WEBHOOK_URL" ]; then
        missing_vars+=("SLACK_WEBHOOK_URL")
    fi
    
    if [ -z "$SMTP_HOST" ]; then
        missing_vars+=("SMTP_HOST")
    fi
    
    if [ ${#missing_vars[@]} -gt 0 ]; then
        print_warning "The following environment variables are not set:"
        for var in "${missing_vars[@]}"; do
            echo "  - $var"
        done
        print_warning "Some alerting features may not work properly."
        echo ""
    else
        print_status "All required environment variables are configured"
    fi
}

# Setup Sentry error tracking
setup_sentry() {
    print_header "Setting up Sentry error tracking..."
    
    # Create Sentry configuration directory
    mkdir -p ./config/sentry
    
    # Create Sentry configuration for backend
    cat > ./config/sentry/backend.js << 'EOF'
const Sentry = require('@sentry/node');
const { ProfilingIntegration } = require('@sentry/profiling-node');

// Initialize Sentry
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV || 'development',
  release: process.env.APP_VERSION || '1.0.0',
  
  // Performance monitoring
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  profilesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  
  // Integrations
  integrations: [
    new ProfilingIntegration(),
    new Sentry.Integrations.Http({ tracing: true }),
    new Sentry.Integrations.Express({ app: require('express')() }),
    new Sentry.Integrations.Postgres(),
    new Sentry.Integrations.Redis()
  ],
  
  // Error filtering
  beforeSend(event, hint) {
    // Filter out non-critical errors in production
    if (process.env.NODE_ENV === 'production') {
      if (event.exception) {
        const error = hint.originalException;
        
        // Filter out common non-critical errors
        if (error?.message?.includes('ECONNRESET') ||
            error?.message?.includes('socket hang up') ||
            error?.message?.includes('timeout')) {
          return null;
        }
      }
    }
    
    return event;
  },
  
  // Additional configuration
  initialScope: {
    tags: {
      component: 'whatsapp-crm-backend'
    }
  }
});

module.exports = Sentry;
EOF

    # Create Sentry configuration for frontend
    cat > ./config/sentry/frontend.js << 'EOF'
import * as Sentry from '@sentry/react';
import { BrowserTracing } from '@sentry/tracing';

// Initialize Sentry for React
Sentry.init({
  dsn: process.env.REACT_APP_SENTRY_DSN,
  environment: process.env.NODE_ENV || 'development',
  release: process.env.REACT_APP_VERSION || '1.0.0',
  
  // Performance monitoring
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  
  // Integrations
  integrations: [
    new BrowserTracing({
      // Set up automatic route change tracking for React Router
      routingInstrumentation: Sentry.reactRouterV6Instrumentation(
        React.useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes
      ),
    }),
  ],
  
  // Error filtering
  beforeSend(event, hint) {
    // Filter out non-critical browser errors
    if (event.exception) {
      const error = hint.originalException;
      
      // Filter out common browser errors
      if (error?.message?.includes('ResizeObserver loop limit exceeded') ||
          error?.message?.includes('Non-Error promise rejection captured') ||
          error?.message?.includes('ChunkLoadError')) {
        return null;
      }
    }
    
    return event;
  },
  
  // Additional configuration
  initialScope: {
    tags: {
      component: 'whatsapp-crm-frontend'
    }
  }
});

export default Sentry;
EOF

    print_status "Sentry configuration files created"
}

# Setup alerting rules
setup_alerting_rules() {
    print_header "Setting up alerting rules..."
    
    # Create alertmanager configuration directory
    mkdir -p ./monitoring/alertmanager
    
    # Create alertmanager configuration
    cat > ./monitoring/alertmanager/alertmanager.yml << EOF
global:
  smtp_smarthost: '${SMTP_HOST}:${SMTP_PORT}'
  smtp_from: '${SMTP_FROM_ADDRESS}'
  smtp_auth_username: '${SMTP_USER}'
  smtp_auth_password: '${SMTP_PASSWORD}'
  slack_api_url: '${SLACK_WEBHOOK_URL}'

route:
  group_by: ['alertname', 'cluster', 'service']
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 12h
  receiver: 'default'
  routes:
    - match:
        severity: critical
      receiver: 'critical-alerts'
      group_wait: 10s
      repeat_interval: 1h
    
    - match:
        severity: warning
      receiver: 'warning-alerts'
      group_wait: 30s
      repeat_interval: 4h
    
    - match:
        service: whatsapp
      receiver: 'whatsapp-alerts'
    
    - match:
        service: bitrix24
      receiver: 'bitrix24-alerts'

receivers:
  - name: 'default'
    email_configs:
      - to: '${ALERT_EMAIL_TO}'
        subject: '[WhatsApp CRM] {{ .GroupLabels.alertname }}'
        body: |
          {{ range .Alerts }}
          Alert: {{ .Annotations.summary }}
          Description: {{ .Annotations.description }}
          Labels: {{ range .Labels.SortedPairs }}{{ .Name }}={{ .Value }} {{ end }}
          {{ end }}

  - name: 'critical-alerts'
    email_configs:
      - to: '${ALERT_EMAIL_TO}'
        subject: '[CRITICAL] WhatsApp CRM Alert: {{ .GroupLabels.alertname }}'
        body: |
          🚨 CRITICAL ALERT 🚨
          
          {{ range .Alerts }}
          Alert: {{ .Annotations.summary }}
          Description: {{ .Annotations.description }}
          Severity: {{ .Labels.severity }}
          Service: {{ .Labels.service }}
          Instance: {{ .Labels.instance }}
          Time: {{ .StartsAt }}
          {{ end }}
    
    slack_configs:
      - channel: '#alerts-critical'
        title: '🚨 Critical Alert: {{ .GroupLabels.alertname }}'
        text: |
          {{ range .Alerts }}
          *Alert:* {{ .Annotations.summary }}
          *Description:* {{ .Annotations.description }}
          *Severity:* {{ .Labels.severity }}
          *Service:* {{ .Labels.service }}
          {{ end }}
        color: 'danger'
        send_resolved: true

  - name: 'warning-alerts'
    email_configs:
      - to: '${ALERT_EMAIL_TO}'
        subject: '[WARNING] WhatsApp CRM Alert: {{ .GroupLabels.alertname }}'
        body: |
          ⚠️ WARNING ALERT ⚠️
          
          {{ range .Alerts }}
          Alert: {{ .Annotations.summary }}
          Description: {{ .Annotations.description }}
          Severity: {{ .Labels.severity }}
          Service: {{ .Labels.service }}
          {{ end }}
    
    slack_configs:
      - channel: '#alerts-warning'
        title: '⚠️ Warning: {{ .GroupLabels.alertname }}'
        text: |
          {{ range .Alerts }}
          *Alert:* {{ .Annotations.summary }}
          *Description:* {{ .Annotations.description }}
          *Service:* {{ .Labels.service }}
          {{ end }}
        color: 'warning'
        send_resolved: true

  - name: 'whatsapp-alerts'
    slack_configs:
      - channel: '#whatsapp-alerts'
        title: '📱 WhatsApp Service Alert: {{ .GroupLabels.alertname }}'
        text: |
          {{ range .Alerts }}
          *Alert:* {{ .Annotations.summary }}
          *Description:* {{ .Annotations.description }}
          *Severity:* {{ .Labels.severity }}
          {{ end }}
        send_resolved: true

  - name: 'bitrix24-alerts'
    slack_configs:
      - channel: '#bitrix24-alerts'
        title: '🔗 Bitrix24 Integration Alert: {{ .GroupLabels.alertname }}'
        text: |
          {{ range .Alerts }}
          *Alert:* {{ .Annotations.summary }}
          *Description:* {{ .Annotations.description }}
          *Severity:* {{ .Labels.severity }}
          {{ end }}
        send_resolved: true

inhibit_rules:
  - source_match:
      severity: 'critical'
    target_match:
      severity: 'warning'
    equal: ['alertname', 'instance']
EOF

    print_status "Alertmanager configuration created"
}

# Setup error tracking middleware
setup_error_middleware() {
    print_header "Setting up error tracking middleware..."
    
    # Create error tracking middleware directory
    mkdir -p ./backend/src/middleware/errors
    
    # Create error tracking middleware
    cat > ./backend/src/middleware/errors/errorTracking.js << 'EOF'
const Sentry = require('../../config/sentry/backend');
const logger = require('../utils/logger');

// Error tracking middleware
const errorTracking = {
  // Capture and track errors
  captureError: (error, context = {}) => {
    // Log error locally
    logger.error('Error captured:', {
      message: error.message,
      stack: error.stack,
      context
    });
    
    // Send to Sentry with context
    Sentry.withScope((scope) => {
      // Add context information
      Object.keys(context).forEach(key => {
        scope.setTag(key, context[key]);
      });
      
      // Add user information if available
      if (context.userId) {
        scope.setUser({ id: context.userId });
      }
      
      // Add request information if available
      if (context.req) {
        scope.setTag('url', context.req.url);
        scope.setTag('method', context.req.method);
        scope.setTag('userAgent', context.req.get('User-Agent'));
      }
      
      Sentry.captureException(error);
    });
  },
  
  // Express error handler middleware
  expressErrorHandler: (err, req, res, next) => {
    // Capture error with request context
    errorTracking.captureError(err, {
      req,
      userId: req.user?.id,
      endpoint: req.route?.path,
      method: req.method,
      url: req.url,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });
    
    // Don't expose internal errors in production
    const isDevelopment = process.env.NODE_ENV === 'development';
    const statusCode = err.statusCode || 500;
    
    res.status(statusCode).json({
      success: false,
      error: isDevelopment ? err.message : 'Internal server error',
      ...(isDevelopment && { stack: err.stack })
    });
  },
  
  // WhatsApp specific error tracking
  trackWhatsAppError: (error, instanceId, messageId = null) => {
    errorTracking.captureError(error, {
      service: 'whatsapp',
      instanceId,
      messageId,
      errorType: 'whatsapp_api_error'
    });
  },
  
  // Bitrix24 specific error tracking
  trackBitrix24Error: (error, connectionId, operation = null) => {
    errorTracking.captureError(error, {
      service: 'bitrix24',
      connectionId,
      operation,
      errorType: 'bitrix24_api_error'
    });
  },
  
  // Database error tracking
  trackDatabaseError: (error, query = null, params = null) => {
    errorTracking.captureError(error, {
      service: 'database',
      query: query?.substring(0, 100), // Limit query length
      errorType: 'database_error'
    });
  }
};

module.exports = errorTracking;
EOF

    print_status "Error tracking middleware created"
}

# Setup monitoring dashboard
setup_monitoring_dashboard() {
    print_header "Setting up monitoring dashboard..."
    
    # Create monitoring dashboard script
    cat > ./scripts/monitoring-dashboard.sh << 'EOF'
#!/bin/bash

# Monitoring Dashboard Management Script

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}📊 WhatsApp CRM Monitoring Dashboard${NC}"
echo "======================================"

# Check service status
check_service_status() {
    local service=$1
    local url=$2
    
    echo -n "Checking $service... "
    
    if curl -sf "$url" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ Online${NC}"
        return 0
    else
        echo -e "${RED}✗ Offline${NC}"
        return 1
    fi
}

# Display system metrics
show_system_metrics() {
    echo -e "\n${YELLOW}System Metrics:${NC}"
    echo "CPU Usage: $(top -bn1 | grep "Cpu(s)" | awk '{print $2}' | awk -F'%' '{print $1}')%"
    echo "Memory Usage: $(free | grep Mem | awk '{printf("%.1f%%"), $3/$2 * 100.0}')"
    echo "Disk Usage: $(df -h / | awk 'NR==2{printf "%s", $5}')"
    echo "Load Average: $(uptime | awk -F'load average:' '{print $2}')"
}

# Display Docker container status
show_docker_status() {
    echo -e "\n${YELLOW}Docker Containers:${NC}"
    docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep whatsapp
}

# Display recent logs
show_recent_logs() {
    echo -e "\n${YELLOW}Recent Error Logs:${NC}"
    docker logs whatsapp-backend --tail 10 2>&1 | grep -i error || echo "No recent errors"
}

# Main dashboard
main() {
    while true; do
        clear
        echo -e "${GREEN}📊 WhatsApp CRM Monitoring Dashboard${NC}"
        echo "======================================"
        echo "Last updated: $(date)"
        
        # Service status checks
        echo -e "\n${YELLOW}Service Status:${NC}"
        check_service_status "Backend API" "http://localhost:3000/health"
        check_service_status "Evolution API" "http://localhost:8080/health"
        check_service_status "Grafana" "http://localhost:3001/api/health"
        check_service_status "Prometheus" "http://localhost:9090/-/healthy"
        
        show_system_metrics
        show_docker_status
        show_recent_logs
        
        echo -e "\n${YELLOW}Options:${NC}"
        echo "1. Refresh (auto-refresh in 30s)"
        echo "2. View detailed logs"
        echo "3. Restart services"
        echo "4. Exit"
        
        read -t 30 -p "Enter choice (or wait for auto-refresh): " choice
        
        case $choice in
            1) continue ;;
            2) 
                echo "Viewing detailed logs..."
                docker-compose -f docker-compose.prod.yml logs --tail 50
                read -p "Press Enter to continue..."
                ;;
            3)
                echo "Restarting services..."
                docker-compose -f docker-compose.prod.yml restart
                echo "Services restarted"
                sleep 3
                ;;
            4) exit 0 ;;
            *) continue ;;
        esac
    done
}

main
EOF

    chmod +x ./scripts/monitoring-dashboard.sh
    print_status "Monitoring dashboard script created"
}

# Setup log aggregation
setup_log_aggregation() {
    print_header "Setting up log aggregation..."
    
    # Create Loki configuration
    mkdir -p ./monitoring/loki
    cat > ./monitoring/loki/loki-config.yaml << 'EOF'
auth_enabled: false

server:
  http_listen_port: 3100
  grpc_listen_port: 9096

ingester:
  wal:
    enabled: true
    dir: /loki/wal
  lifecycler:
    address: 127.0.0.1
    ring:
      kvstore:
        store: inmemory
      replication_factor: 1
    final_sleep: 0s
  chunk_idle_period: 1h
  max_chunk_age: 1h
  chunk_target_size: 1048576
  chunk_retain_period: 30s
  max_transfer_retries: 0

schema_config:
  configs:
    - from: 2020-10-24
      store: boltdb-shipper
      object_store: filesystem
      schema: v11
      index:
        prefix: index_
        period: 24h

storage_config:
  boltdb_shipper:
    active_index_directory: /loki/boltdb-shipper-active
    cache_location: /loki/boltdb-shipper-cache
    cache_ttl: 24h
    shared_store: filesystem
  filesystem:
    directory: /loki/chunks

compactor:
  working_directory: /loki/boltdb-shipper-compactor
  shared_store: filesystem

limits_config:
  reject_old_samples: true
  reject_old_samples_max_age: 168h

chunk_store_config:
  max_look_back_period: 0s

table_manager:
  retention_deletes_enabled: false
  retention_period: 0s

ruler:
  storage:
    type: local
    local:
      directory: /loki/rules
  rule_path: /loki/rules
  alertmanager_url: http://alertmanager:9093
  ring:
    kvstore:
      store: inmemory
  enable_api: true
EOF

    # Create Promtail configuration
    cat > ./monitoring/promtail/promtail-config.yml << 'EOF'
server:
  http_listen_port: 9080
  grpc_listen_port: 0

positions:
  filename: /tmp/positions.yaml

clients:
  - url: http://loki:3100/loki/api/v1/push

scrape_configs:
  # Docker containers
  - job_name: containers
    static_configs:
      - targets:
          - localhost
        labels:
          job: containerlogs
          __path__: /var/lib/docker/containers/*/*log
    pipeline_stages:
      - json:
          expressions:
            output: log
            stream: stream
            attrs:
      - json:
          expressions:
            tag:
          source: attrs
      - regex:
          expression: (?P<container_name>(?:[^|])*[^|])
          source: tag
      - timestamp:
          format: RFC3339Nano
          source: time
      - labels:
          stream:
          container_name:
      - output:
          source: output

  # Application logs
  - job_name: application
    static_configs:
      - targets:
          - localhost
        labels:
          job: app
          __path__: /var/log/app/*.log
    pipeline_stages:
      - json:
          expressions:
            level:
            message:
            timestamp:
            service:
      - labels:
          level:
          service:
      - timestamp:
          format: RFC3339
          source: timestamp

  # Nginx logs
  - job_name: nginx
    static_configs:
      - targets:
          - localhost
        labels:
          job: nginx
          __path__: /var/log/nginx/*.log
    pipeline_stages:
      - regex:
          expression: '(?P<ip>\S+) \S+ \S+ \[(?P<timestamp>[^\]]+)\] "(?P<method>\S+) (?P<path>\S+) \S+" (?P<status>\d+) (?P<size>\d+) "(?P<referer>[^"]*)" "(?P<user_agent>[^"]*)"'
      - labels:
          method:
          status:
          path:
      - timestamp:
          format: 02/Jan/2006:15:04:05 -0700
          source: timestamp
EOF

    print_status "Log aggregation configuration created"
}

# Main execution
main() {
    print_status "Starting error tracking and alerting setup..."
    
    # Check environment
    check_environment
    
    # Setup components
    setup_sentry
    setup_alerting_rules
    setup_error_middleware
    setup_monitoring_dashboard
    setup_log_aggregation
    
    print_status "Error tracking and alerting setup completed!"
    echo ""
    echo "📋 Next steps:"
    echo "1. Update your application code to use the error tracking middleware"
    echo "2. Configure Slack channels for alerts"
    echo "3. Test alert notifications"
    echo "4. Set up PagerDuty integration (optional)"
    echo ""
    echo "🔧 Management commands:"
    echo "- View monitoring dashboard: ./scripts/monitoring-dashboard.sh"
    echo "- Check service health: curl http://localhost:3001/status"
    echo "- View Grafana: http://localhost:3001 (admin/admin)"
    echo "- View Prometheus: http://localhost:9090"
    echo ""
    print_status "Error tracking system is ready! 🎉"
}

# Run main function
main "$@"