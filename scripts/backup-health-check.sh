#!/bin/bash

# Backup Health Check Script
# WhatsApp-Bitrix24 Integration System

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
BACKUP_DIR="${BACKUP_DIR:-/backups}"
MAX_BACKUP_AGE_HOURS="${MAX_BACKUP_AGE_HOURS:-36}"
MIN_BACKUP_SIZE_MB="${MIN_BACKUP_SIZE_MB:-10}"
S3_BUCKET="${S3_BUCKET:-whatsapp-crm-backups}"
ALERT_EMAIL="${ALERT_EMAIL_TO}"
SLACK_WEBHOOK="${SLACK_WEBHOOK_URL}"

echo -e "${GREEN}🏥 WhatsApp CRM Backup Health Check${NC}"
echo "===================================="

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
    echo -e "${BLUE}[HEALTH]${NC} $1"
}

# Global health status
HEALTH_STATUS="HEALTHY"
HEALTH_ISSUES=()

# Check if backup directory exists and is writable
check_backup_directory() {
    print_header "Checking backup directory..."
    
    if [ ! -d "$BACKUP_DIR" ]; then
        HEALTH_STATUS="CRITICAL"
        HEALTH_ISSUES+=("Backup directory does not exist: $BACKUP_DIR")
        print_error "Backup directory does not exist: $BACKUP_DIR"
        return 1
    fi
    
    if [ ! -w "$BACKUP_DIR" ]; then
        HEALTH_STATUS="CRITICAL"
        HEALTH_ISSUES+=("Backup directory is not writable: $BACKUP_DIR")
        print_error "Backup directory is not writable: $BACKUP_DIR"
        return 1
    fi
    
    print_status "Backup directory is accessible and writable"
    return 0
}

# Check recent backups
check_recent_backups() {
    print_header "Checking recent backups..."
    
    local current_time=$(date +%s)
    local max_age_seconds=$((MAX_BACKUP_AGE_HOURS * 3600))
    local found_recent_backup=false
    
    # Check for recent database backups
    local recent_db_backup=$(find "$BACKUP_DIR/database" -name "*.sql" -o -name "*.dump" -o -name "*.enc" 2>/dev/null | head -1)
    if [ -n "$recent_db_backup" ]; then
        local backup_time=$(stat -c %Y "$recent_db_backup" 2>/dev/null)
        local age=$((current_time - backup_time))
        
        if [ $age -lt $max_age_seconds ]; then
            found_recent_backup=true
            print_status "Recent database backup found: $(basename "$recent_db_backup") ($(($age / 3600))h old)"
        else
            HEALTH_STATUS="WARNING"
            HEALTH_ISSUES+=("Database backup is too old: $(($age / 3600)) hours")
            print_warning "Database backup is too old: $(($age / 3600)) hours"
        fi
    else
        HEALTH_STATUS="CRITICAL"
        HEALTH_ISSUES+=("No database backups found")
        print_error "No database backups found"
    fi
    
    # Check for recent Redis backups
    local recent_redis_backup=$(find "$BACKUP_DIR/redis" -name "*.rdb" -o -name "*.enc" 2>/dev/null | head -1)
    if [ -n "$recent_redis_backup" ]; then
        local backup_time=$(stat -c %Y "$recent_redis_backup" 2>/dev/null)
        local age=$((current_time - backup_time))
        
        if [ $age -lt $max_age_seconds ]; then
            print_status "Recent Redis backup found: $(basename "$recent_redis_backup") ($(($age / 3600))h old)"
        else
            HEALTH_STATUS="WARNING"
            HEALTH_ISSUES+=("Redis backup is too old: $(($age / 3600)) hours")
            print_warning "Redis backup is too old: $(($age / 3600)) hours"
        fi
    else
        if [ "$HEALTH_STATUS" != "CRITICAL" ]; then
            HEALTH_STATUS="WARNING"
        fi
        HEALTH_ISSUES+=("No Redis backups found")
        print_warning "No Redis backups found"
    fi
    
    return 0
}

# Check backup file sizes
check_backup_sizes() {
    print_header "Checking backup file sizes..."
    
    local min_size_bytes=$((MIN_BACKUP_SIZE_MB * 1024 * 1024))
    
    # Check database backup sizes
    for backup_file in $(find "$BACKUP_DIR/database" -name "*.sql" -o -name "*.dump" -o -name "*.enc" 2>/dev/null | head -3); do
        local file_size=$(stat -c %s "$backup_file" 2>/dev/null)
        local file_size_mb=$((file_size / 1024 / 1024))
        
        if [ $file_size -lt $min_size_bytes ]; then
            HEALTH_STATUS="WARNING"
            HEALTH_ISSUES+=("Backup file too small: $(basename "$backup_file") (${file_size_mb}MB)")
            print_warning "Backup file too small: $(basename "$backup_file") (${file_size_mb}MB)"
        else
            print_status "Backup file size OK: $(basename "$backup_file") (${file_size_mb}MB)"
        fi
    done
}

# Check disk space
check_disk_space() {
    print_header "Checking disk space..."
    
    local disk_usage=$(df "$BACKUP_DIR" | tail -1 | awk '{print $5}' | sed 's/%//')
    
    if [ $disk_usage -gt 90 ]; then
        HEALTH_STATUS="CRITICAL"
        HEALTH_ISSUES+=("Disk space critical: ${disk_usage}% used")
        print_error "Disk space critical: ${disk_usage}% used"
    elif [ $disk_usage -gt 80 ]; then
        if [ "$HEALTH_STATUS" != "CRITICAL" ]; then
            HEALTH_STATUS="WARNING"
        fi
        HEALTH_ISSUES+=("Disk space high: ${disk_usage}% used")
        print_warning "Disk space high: ${disk_usage}% used"
    else
        print_status "Disk space OK: ${disk_usage}% used"
    fi
}

# Check S3 connectivity
check_s3_connectivity() {
    if [ -z "$S3_BUCKET" ]; then
        print_warning "S3_BUCKET not configured, skipping S3 checks"
        return 0
    fi
    
    print_header "Checking S3 connectivity..."
    
    if command -v aws &> /dev/null; then
        if aws s3 ls "s3://$S3_BUCKET" &> /dev/null; then
            print_status "S3 connectivity OK"
            
            # Check recent S3 uploads
            local recent_s3_files=$(aws s3 ls "s3://$S3_BUCKET" --recursive | tail -5)
            if [ -n "$recent_s3_files" ]; then
                print_status "Recent S3 uploads found"
            else
                if [ "$HEALTH_STATUS" != "CRITICAL" ]; then
                    HEALTH_STATUS="WARNING"
                fi
                HEALTH_ISSUES+=("No recent S3 uploads found")
                print_warning "No recent S3 uploads found"
            fi
        else
            if [ "$HEALTH_STATUS" != "CRITICAL" ]; then
                HEALTH_STATUS="WARNING"
            fi
            HEALTH_ISSUES+=("Cannot access S3 bucket: $S3_BUCKET")
            print_warning "Cannot access S3 bucket: $S3_BUCKET"
        fi
    else
        if [ "$HEALTH_STATUS" != "CRITICAL" ]; then
            HEALTH_STATUS="WARNING"
        fi
        HEALTH_ISSUES+=("AWS CLI not installed")
        print_warning "AWS CLI not installed"
    fi
}

# Check backup processes
check_backup_processes() {
    print_header "Checking backup processes..."
    
    # Check if any backup processes are currently running
    local running_backups=$(ps aux | grep -E "(pg_dump|redis-cli|tar)" | grep -v grep | wc -l)
    
    if [ $running_backups -gt 0 ]; then
        print_status "Backup processes currently running: $running_backups"
    else
        print_status "No backup processes currently running"
    fi
    
    # Check for stuck backup processes (running for more than 2 hours)
    local stuck_processes=$(ps -eo pid,etime,cmd | grep -E "(pg_dump|redis-cli|tar)" | grep -v grep | awk '$2 ~ /^[0-9]*:[0-9]*:[0-9]*/ && $2 > "02:00:00" {print $0}')
    
    if [ -n "$stuck_processes" ]; then
        HEALTH_STATUS="WARNING"
        HEALTH_ISSUES+=("Potentially stuck backup processes detected")
        print_warning "Potentially stuck backup processes detected"
    fi
}

# Check cron jobs
check_cron_jobs() {
    print_header "Checking backup cron jobs..."
    
    local cron_jobs=$(crontab -l 2>/dev/null | grep "backup-restore.sh" | wc -l)
    
    if [ $cron_jobs -gt 0 ]; then
        print_status "Backup cron jobs found: $cron_jobs"
    else
        if [ "$HEALTH_STATUS" != "CRITICAL" ]; then
            HEALTH_STATUS="WARNING"
        fi
        HEALTH_ISSUES+=("No backup cron jobs found")
        print_warning "No backup cron jobs found"
    fi
}

# Send alert notifications
send_alert_notification() {
    if [ "$HEALTH_STATUS" = "HEALTHY" ]; then
        return 0
    fi
    
    local subject="WhatsApp CRM Backup Health Alert - $HEALTH_STATUS"
    local message="Backup system health check results:\n\nStatus: $HEALTH_STATUS\n\nIssues found:\n"
    
    for issue in "${HEALTH_ISSUES[@]}"; do
        message="$message- $issue\n"
    done
    
    message="$message\nTimestamp: $(date)\nServer: $(hostname)"
    
    # Send Slack notification
    if [ -n "$SLACK_WEBHOOK" ]; then
        local color="warning"
        if [ "$HEALTH_STATUS" = "CRITICAL" ]; then
            color="danger"
        fi
        
        curl -X POST -H 'Content-type: application/json' \
            --data "{
                \"text\": \"🏥 Backup Health Alert\",
                \"attachments\": [{
                    \"color\": \"$color\",
                    \"fields\": [{
                        \"title\": \"Status\",
                        \"value\": \"$HEALTH_STATUS\",
                        \"short\": true
                    }, {
                        \"title\": \"Issues\",
                        \"value\": \"$(printf '%s\\n' "${HEALTH_ISSUES[@]}")\",
                        \"short\": false
                    }]
                }]
            }" \
            "$SLACK_WEBHOOK" &> /dev/null
    fi
    
    # Send email notification
    if [ -n "$ALERT_EMAIL" ] && command -v mail &> /dev/null; then
        echo -e "$message" | mail -s "$subject" "$ALERT_EMAIL"
    fi
}

# Generate health report
generate_health_report() {
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local report_file="$BACKUP_DIR/health_reports/health_report_${timestamp}.txt"
    
    mkdir -p "$(dirname "$report_file")"
    
    {
        echo "WhatsApp CRM Backup Health Report"
        echo "================================="
        echo "Timestamp: $(date)"
        echo "Overall Status: $HEALTH_STATUS"
        echo ""
        
        if [ ${#HEALTH_ISSUES[@]} -gt 0 ]; then
            echo "Issues Found:"
            for issue in "${HEALTH_ISSUES[@]}"; do
                echo "- $issue"
            done
            echo ""
        fi
        
        echo "System Information:"
        echo "- Backup Directory: $BACKUP_DIR"
        echo "- Disk Usage: $(df "$BACKUP_DIR" | tail -1 | awk '{print $5}')"
        echo "- Free Space: $(df -h "$BACKUP_DIR" | tail -1 | awk '{print $4}')"
        echo "- S3 Bucket: ${S3_BUCKET:-"Not configured"}"
        echo ""
        
        echo "Recent Backups:"
        find "$BACKUP_DIR" -type f \( -name "*.sql" -o -name "*.dump" -o -name "*.rdb" -o -name "*.tar.gz" -o -name "*.enc" \) -mtime -7 -exec ls -lh {} \; | sort -k6,7 || echo "No recent backups found"
        
    } > "$report_file"
    
    print_status "Health report generated: $report_file"
}

# Main health check function
main() {
    local timestamp=$(date)
    print_status "Starting backup health check at $timestamp"
    
    # Run all health checks
    check_backup_directory
    check_recent_backups
    check_backup_sizes
    check_disk_space
    check_s3_connectivity
    check_backup_processes
    check_cron_jobs
    
    # Generate report
    generate_health_report
    
    # Send alerts if needed
    send_alert_notification
    
    # Final status
    echo ""
    print_header "Health Check Summary"
    echo "Overall Status: $HEALTH_STATUS"
    
    if [ ${#HEALTH_ISSUES[@]} -gt 0 ]; then
        echo "Issues Found: ${#HEALTH_ISSUES[@]}"
        for issue in "${HEALTH_ISSUES[@]}"; do
            echo "- $issue"
        done
    else
        print_status "All checks passed - backup system is healthy! ✅"
    fi
    
    # Exit with appropriate code
    case "$HEALTH_STATUS" in
        "HEALTHY")
            exit 0
            ;;
        "WARNING")
            exit 1
            ;;
        "CRITICAL")
            exit 2
            ;;
    esac
}

# Run main function
main "$@"