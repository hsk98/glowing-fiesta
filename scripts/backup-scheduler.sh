#!/bin/bash

# Backup Scheduler Script
# WhatsApp-Bitrix24 Integration System

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${GREEN}📅 WhatsApp CRM Backup Scheduler${NC}"
echo "=================================="

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_SCRIPT="$SCRIPT_DIR/backup-restore.sh"
CRON_FILE="/tmp/whatsapp-crm-crontab"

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
    echo -e "${BLUE}[SCHEDULER]${NC} $1"
}

# Check if backup script exists
check_backup_script() {
    if [ ! -f "$BACKUP_SCRIPT" ]; then
        print_error "Backup script not found at: $BACKUP_SCRIPT"
        exit 1
    fi
    
    if [ ! -x "$BACKUP_SCRIPT" ]; then
        print_error "Backup script is not executable: $BACKUP_SCRIPT"
        exit 1
    fi
    
    print_status "Backup script found and executable"
}

# Install cron jobs
install_cron_jobs() {
    print_header "Installing backup cron jobs..."
    
    # Get current crontab (if any)
    crontab -l > "$CRON_FILE" 2>/dev/null || echo "" > "$CRON_FILE"
    
    # Remove existing WhatsApp CRM backup entries
    sed -i '/# WhatsApp CRM Backup/d' "$CRON_FILE"
    sed -i '/backup-restore.sh/d' "$CRON_FILE"
    
    # Add new cron jobs
    cat >> "$CRON_FILE" << EOF

# WhatsApp CRM Backup Schedule
# Daily full backup at 2:00 AM
0 2 * * * $BACKUP_SCRIPT backup >> /var/log/backups/daily.log 2>&1

# Weekly database-only backup on Sundays at 1:00 AM
0 1 * * 0 $BACKUP_SCRIPT backup-db >> /var/log/backups/weekly.log 2>&1

# Monthly cleanup on the 1st day of each month at 3:00 AM
0 3 1 * * $BACKUP_SCRIPT cleanup >> /var/log/backups/cleanup.log 2>&1

# Health check every 6 hours to ensure backup system is working
0 */6 * * * $SCRIPT_DIR/backup-health-check.sh >> /var/log/backups/health.log 2>&1

EOF
    
    # Install the crontab
    crontab "$CRON_FILE"
    rm "$CRON_FILE"
    
    print_status "Cron jobs installed successfully"
}

# Remove cron jobs
remove_cron_jobs() {
    print_header "Removing backup cron jobs..."
    
    # Get current crontab
    crontab -l > "$CRON_FILE" 2>/dev/null || echo "" > "$CRON_FILE"
    
    # Remove WhatsApp CRM backup entries
    sed -i '/# WhatsApp CRM Backup/d' "$CRON_FILE"
    sed -i '/backup-restore.sh/d' "$CRON_FILE"
    sed -i '/backup-health-check.sh/d' "$CRON_FILE"
    
    # Remove empty lines at the end
    sed -i ':a;/^\s*$/{$d;N;ba;}' "$CRON_FILE"
    
    # Install the cleaned crontab
    crontab "$CRON_FILE"
    rm "$CRON_FILE"
    
    print_status "Cron jobs removed successfully"
}

# Show current cron jobs
show_cron_jobs() {
    print_header "Current backup cron jobs:"
    
    echo ""
    if crontab -l 2>/dev/null | grep -A 10 "WhatsApp CRM Backup"; then
        echo ""
    else
        print_warning "No WhatsApp CRM backup cron jobs found"
    fi
}

# Create log directories
create_log_dirs() {
    print_header "Creating log directories..."
    
    sudo mkdir -p /var/log/backups
    sudo chown $(whoami):$(whoami) /var/log/backups
    
    print_status "Log directories created"
}

# Test backup system
test_backup_system() {
    print_header "Testing backup system..."
    
    # Test database backup
    print_status "Testing database backup..."
    if $BACKUP_SCRIPT backup-db; then
        print_status "Database backup test: PASSED"
    else
        print_error "Database backup test: FAILED"
        return 1
    fi
    
    # Test Redis backup
    print_status "Testing Redis backup..."
    if $BACKUP_SCRIPT backup-redis; then
        print_status "Redis backup test: PASSED"
    else
        print_error "Redis backup test: FAILED"
        return 1
    fi
    
    # Test files backup
    print_status "Testing files backup..."
    if $BACKUP_SCRIPT backup-files; then
        print_status "Files backup test: PASSED"
    else
        print_error "Files backup test: FAILED"
        return 1
    fi
    
    print_status "All backup tests: PASSED"
}

# Setup S3 lifecycle policy
setup_s3_lifecycle() {
    if [ -z "$S3_BUCKET" ]; then
        print_warning "S3_BUCKET not set, skipping S3 lifecycle setup"
        return 0
    fi
    
    print_header "Setting up S3 lifecycle policy..."
    
    local lifecycle_file="$SCRIPT_DIR/s3-lifecycle.json"
    
    if [ -f "$lifecycle_file" ]; then
        aws s3api put-bucket-lifecycle-configuration \
            --bucket "$S3_BUCKET" \
            --lifecycle-configuration file://"$lifecycle_file"
        
        print_status "S3 lifecycle policy applied successfully"
    else
        print_error "S3 lifecycle policy file not found: $lifecycle_file"
        return 1
    fi
}

# Show backup schedule
show_schedule() {
    print_header "WhatsApp CRM Backup Schedule"
    
    cat << 'EOF'

Daily Backups:
- Full backup at 2:00 AM daily
- Includes: Database, Redis, Files, Logs
- Retention: 90 days locally, then moved to S3

Weekly Backups:
- Database backup on Sundays at 1:00 AM
- Additional safety net for database recovery
- Retention: 1 year

Monthly Maintenance:
- Cleanup old backups on 1st day of month at 3:00 AM
- Removes backups older than retention period
- Optimizes storage usage

Health Checks:
- System health check every 6 hours
- Verifies backup system functionality
- Sends alerts if issues detected

Storage Lifecycle (S3):
- Standard storage: 0-30 days
- Standard-IA: 30-90 days
- Glacier: 90-365 days
- Deep Archive: 365+ days
- Automatic cleanup after 7 years

EOF
}

# Show usage
show_usage() {
    echo "Usage: $0 [COMMAND]"
    echo ""
    echo "Commands:"
    echo "  install       Install backup cron jobs"
    echo "  remove        Remove backup cron jobs"
    echo "  status        Show current cron jobs"
    echo "  test          Test backup system"
    echo "  s3-lifecycle  Setup S3 lifecycle policy"
    echo "  schedule      Show backup schedule information"
    echo "  help          Show this help message"
}

# Main script logic
main() {
    local command="$1"
    
    case "$command" in
        "install")
            check_backup_script
            create_log_dirs
            install_cron_jobs
            setup_s3_lifecycle
            print_status "Backup scheduler installation completed!"
            ;;
        "remove")
            remove_cron_jobs
            print_status "Backup scheduler removed successfully!"
            ;;
        "status")
            show_cron_jobs
            ;;
        "test")
            check_backup_script
            test_backup_system
            ;;
        "s3-lifecycle")
            setup_s3_lifecycle
            ;;
        "schedule")
            show_schedule
            ;;
        "help"|"--help"|"-h"|"")
            show_usage
            ;;
        *)
            print_error "Unknown command: $command"
            show_usage
            exit 1
            ;;
    esac
}

# Run main function
main "$@"