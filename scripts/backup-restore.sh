#!/bin/bash

# Database Backup and Recovery Script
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
S3_BUCKET="${S3_BUCKET:-whatsapp-crm-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
ENCRYPT_BACKUPS="${ENCRYPT_BACKUPS:-true}"
ENCRYPTION_KEY_FILE="${ENCRYPTION_KEY_FILE:-/secrets/backup.key}"

# Database configuration
DB_HOST="${POSTGRES_HOST:-postgres-primary}"
DB_PORT="${POSTGRES_PORT:-5432}"
DB_NAME="${POSTGRES_DB:-whatsapp_crm_prod}"
DB_USER="${POSTGRES_USER:-whatsapp_user}"
DB_PASSWORD="${POSTGRES_PASSWORD}"

# Redis configuration
REDIS_HOST="${REDIS_HOST:-redis-master}"
REDIS_PORT="${REDIS_PORT:-6379}"
REDIS_PASSWORD="${REDIS_PASSWORD}"

# File storage paths
FILES_DIR="${FILES_DIR:-/var/lib/app/uploads}"
LOGS_DIR="${LOGS_DIR:-/var/log/app}"

echo -e "${GREEN}🔄 WhatsApp CRM Backup & Recovery System${NC}"
echo "=============================================="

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
    echo -e "${BLUE}[BACKUP]${NC} $1"
}

# Check dependencies
check_dependencies() {
    print_header "Checking dependencies..."
    
    local missing_deps=()
    
    if ! command -v pg_dump &> /dev/null; then
        missing_deps+=("postgresql-client")
    fi
    
    if ! command -v redis-cli &> /dev/null; then
        missing_deps+=("redis-tools")
    fi
    
    if ! command -v aws &> /dev/null; then
        missing_deps+=("awscli")
    fi
    
    if ! command -v openssl &> /dev/null; then
        missing_deps+=("openssl")
    fi
    
    if [ ${#missing_deps[@]} -gt 0 ]; then
        print_error "Missing dependencies: ${missing_deps[*]}"
        print_error "Please install missing dependencies before proceeding"
        exit 1
    fi
    
    print_status "All dependencies are installed"
}

# Create backup directories
create_backup_dirs() {
    print_header "Creating backup directories..."
    
    mkdir -p "$BACKUP_DIR"/{database,redis,files,logs}
    mkdir -p "$BACKUP_DIR"/archive/{daily,weekly,monthly}
    
    print_status "Backup directories created"
}

# Generate encryption key if needed
generate_encryption_key() {
    if [ "$ENCRYPT_BACKUPS" = "true" ] && [ ! -f "$ENCRYPTION_KEY_FILE" ]; then
        print_header "Generating encryption key..."
        
        mkdir -p "$(dirname "$ENCRYPTION_KEY_FILE")"
        openssl rand -base64 32 > "$ENCRYPTION_KEY_FILE"
        chmod 600 "$ENCRYPTION_KEY_FILE"
        
        print_status "Encryption key generated at $ENCRYPTION_KEY_FILE"
        print_warning "Please backup this key securely!"
    fi
}

# Database backup
backup_database() {
    print_header "Backing up PostgreSQL database..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="$BACKUP_DIR/database/postgres_${DB_NAME}_${timestamp}.sql"
    
    # Set password for pg_dump
    export PGPASSWORD="$DB_PASSWORD"
    
    # Create database backup
    if pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
        --verbose --clean --create --if-exists \
        --format=custom --compress=9 \
        --file="$backup_file.dump"; then
        
        # Also create a plain SQL backup for easier restoration
        pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
            --verbose --clean --create --if-exists \
            --file="$backup_file"
        
        # Encrypt if enabled
        if [ "$ENCRYPT_BACKUPS" = "true" ]; then
            openssl enc -aes-256-cbc -salt -in "$backup_file" -out "${backup_file}.enc" -pass file:"$ENCRYPTION_KEY_FILE"
            openssl enc -aes-256-cbc -salt -in "${backup_file}.dump" -out "${backup_file}.dump.enc" -pass file:"$ENCRYPTION_KEY_FILE"
            rm "$backup_file" "${backup_file}.dump"
            backup_file="${backup_file}.enc"
        fi
        
        print_status "Database backup completed: $(basename "$backup_file")"
        echo "$backup_file"
    else
        print_error "Database backup failed"
        return 1
    fi
    
    unset PGPASSWORD
}

# Redis backup
backup_redis() {
    print_header "Backing up Redis data..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="$BACKUP_DIR/redis/redis_${timestamp}.rdb"
    
    # Create Redis backup using BGSAVE
    if [ -n "$REDIS_PASSWORD" ]; then
        redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" -a "$REDIS_PASSWORD" BGSAVE
    else
        redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" BGSAVE
    fi
    
    # Wait for background save to complete
    sleep 5
    
    # Copy the RDB file
    if docker cp "redis-master:/data/dump.rdb" "$backup_file"; then
        # Encrypt if enabled
        if [ "$ENCRYPT_BACKUPS" = "true" ]; then
            openssl enc -aes-256-cbc -salt -in "$backup_file" -out "${backup_file}.enc" -pass file:"$ENCRYPTION_KEY_FILE"
            rm "$backup_file"
            backup_file="${backup_file}.enc"
        fi
        
        print_status "Redis backup completed: $(basename "$backup_file")"
        echo "$backup_file"
    else
        print_error "Redis backup failed"
        return 1
    fi
}

# Files backup
backup_files() {
    print_header "Backing up application files..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="$BACKUP_DIR/files/files_${timestamp}.tar.gz"
    
    # Create compressed archive of files
    if tar -czf "$backup_file" -C "$(dirname "$FILES_DIR")" "$(basename "$FILES_DIR")"; then
        # Encrypt if enabled
        if [ "$ENCRYPT_BACKUPS" = "true" ]; then
            openssl enc -aes-256-cbc -salt -in "$backup_file" -out "${backup_file}.enc" -pass file:"$ENCRYPTION_KEY_FILE"
            rm "$backup_file"
            backup_file="${backup_file}.enc"
        fi
        
        print_status "Files backup completed: $(basename "$backup_file")"
        echo "$backup_file"
    else
        print_error "Files backup failed"
        return 1
    fi
}

# Logs backup
backup_logs() {
    print_header "Backing up application logs..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="$BACKUP_DIR/logs/logs_${timestamp}.tar.gz"
    
    # Create compressed archive of logs (last 7 days)
    if find "$LOGS_DIR" -name "*.log" -mtime -7 -print0 | tar -czf "$backup_file" --null -T -; then
        # Encrypt if enabled
        if [ "$ENCRYPT_BACKUPS" = "true" ]; then
            openssl enc -aes-256-cbc -salt -in "$backup_file" -out "${backup_file}.enc" -pass file:"$ENCRYPTION_KEY_FILE"
            rm "$backup_file"
            backup_file="${backup_file}.enc"
        fi
        
        print_status "Logs backup completed: $(basename "$backup_file")"
        echo "$backup_file"
    else
        print_error "Logs backup failed"
        return 1
    fi
}

# Upload to S3
upload_to_s3() {
    local backup_file="$1"
    local backup_type="$2"
    
    if [ -z "$S3_BUCKET" ]; then
        print_warning "S3_BUCKET not set, skipping S3 upload"
        return 0
    fi
    
    print_header "Uploading to S3: $(basename "$backup_file")"
    
    local s3_path="s3://$S3_BUCKET/$(date +%Y/%m/%d)/$backup_type/$(basename "$backup_file")"
    
    if aws s3 cp "$backup_file" "$s3_path" --storage-class STANDARD_IA; then
        print_status "S3 upload completed: $s3_path"
        
        # Add lifecycle tag for automatic cleanup
        aws s3api put-object-tagging \
            --bucket "$S3_BUCKET" \
            --key "$(echo "$s3_path" | sed "s|s3://$S3_BUCKET/||")" \
            --tagging "TagSet=[{Key=retention-days,Value=$RETENTION_DAYS},{Key=backup-type,Value=$backup_type}]"
        
        return 0
    else
        print_error "S3 upload failed"
        return 1
    fi
}

# Clean old backups
cleanup_old_backups() {
    print_header "Cleaning up old backups..."
    
    # Clean local backups older than retention period
    find "$BACKUP_DIR" -type f -mtime +$RETENTION_DAYS -delete
    
    # Clean empty directories
    find "$BACKUP_DIR" -type d -empty -delete
    
    print_status "Old backups cleaned up (older than $RETENTION_DAYS days)"
}

# Full backup
full_backup() {
    print_header "Starting full backup..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_summary="$BACKUP_DIR/backup_summary_${timestamp}.txt"
    
    {
        echo "WhatsApp CRM Full Backup Report"
        echo "==============================="
        echo "Timestamp: $(date)"
        echo "Backup Directory: $BACKUP_DIR"
        echo "S3 Bucket: ${S3_BUCKET:-"Not configured"}"
        echo "Encryption: $ENCRYPT_BACKUPS"
        echo ""
        echo "Backup Files:"
    } > "$backup_summary"
    
    # Database backup
    if db_backup=$(backup_database); then
        echo "- Database: $(basename "$db_backup")" >> "$backup_summary"
        upload_to_s3 "$db_backup" "database"
    fi
    
    # Redis backup
    if redis_backup=$(backup_redis); then
        echo "- Redis: $(basename "$redis_backup")" >> "$backup_summary"
        upload_to_s3 "$redis_backup" "redis"
    fi
    
    # Files backup
    if files_backup=$(backup_files); then
        echo "- Files: $(basename "$files_backup")" >> "$backup_summary"
        upload_to_s3 "$files_backup" "files"
    fi
    
    # Logs backup
    if logs_backup=$(backup_logs); then
        echo "- Logs: $(basename "$logs_backup")" >> "$backup_summary"
        upload_to_s3 "$logs_backup" "logs"
    fi
    
    # Upload summary
    upload_to_s3 "$backup_summary" "summary"
    
    print_status "Full backup completed! Summary: $(basename "$backup_summary")"
}

# Database restore
restore_database() {
    local backup_file="$1"
    
    if [ -z "$backup_file" ]; then
        print_error "Backup file path required"
        return 1
    fi
    
    print_header "Restoring PostgreSQL database from: $(basename "$backup_file")"
    print_warning "This will overwrite the current database!"
    
    read -p "Are you sure you want to proceed? (yes/no): " confirm
    if [ "$confirm" != "yes" ]; then
        print_status "Database restore cancelled"
        return 0
    fi
    
    # Decrypt if needed
    local restore_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        restore_file="${backup_file%.enc}"
        openssl enc -aes-256-cbc -d -in "$backup_file" -out "$restore_file" -pass file:"$ENCRYPTION_KEY_FILE"
    fi
    
    # Set password for pg_restore
    export PGPASSWORD="$DB_PASSWORD"
    
    # Restore database
    if [[ "$restore_file" == *.dump ]]; then
        # Custom format restore
        pg_restore -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
            --verbose --clean --if-exists "$restore_file"
    else
        # SQL format restore
        psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" < "$restore_file"
    fi
    
    unset PGPASSWORD
    
    # Clean up decrypted file
    if [[ "$backup_file" == *.enc ]]; then
        rm "$restore_file"
    fi
    
    print_status "Database restore completed"
}

# Redis restore
restore_redis() {
    local backup_file="$1"
    
    if [ -z "$backup_file" ]; then
        print_error "Backup file path required"
        return 1
    fi
    
    print_header "Restoring Redis data from: $(basename "$backup_file")"
    print_warning "This will overwrite the current Redis data!"
    
    read -p "Are you sure you want to proceed? (yes/no): " confirm
    if [ "$confirm" != "yes" ]; then
        print_status "Redis restore cancelled"
        return 0
    fi
    
    # Decrypt if needed
    local restore_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        restore_file="${backup_file%.enc}"
        openssl enc -aes-256-cbc -d -in "$backup_file" -out "$restore_file" -pass file:"$ENCRYPTION_KEY_FILE"
    fi
    
    # Stop Redis to restore data
    docker stop redis-master
    
    # Copy backup file to Redis data directory
    docker cp "$restore_file" redis-master:/data/dump.rdb
    
    # Start Redis
    docker start redis-master
    
    # Clean up decrypted file
    if [[ "$backup_file" == *.enc ]]; then
        rm "$restore_file"
    fi
    
    print_status "Redis restore completed"
}

# Files restore
restore_files() {
    local backup_file="$1"
    
    if [ -z "$backup_file" ]; then
        print_error "Backup file path required"
        return 1
    fi
    
    print_header "Restoring files from: $(basename "$backup_file")"
    print_warning "This will overwrite current files!"
    
    read -p "Are you sure you want to proceed? (yes/no): " confirm
    if [ "$confirm" != "yes" ]; then
        print_status "Files restore cancelled"
        return 0
    fi
    
    # Decrypt if needed
    local restore_file="$backup_file"
    if [[ "$backup_file" == *.enc ]]; then
        restore_file="${backup_file%.enc}"
        openssl enc -aes-256-cbc -d -in "$backup_file" -out "$restore_file" -pass file:"$ENCRYPTION_KEY_FILE"
    fi
    
    # Extract files
    tar -xzf "$restore_file" -C "$(dirname "$FILES_DIR")"
    
    # Clean up decrypted file
    if [[ "$backup_file" == *.enc ]]; then
        rm "$restore_file"
    fi
    
    print_status "Files restore completed"
}

# Disaster recovery
disaster_recovery() {
    print_header "Starting disaster recovery process..."
    
    echo "This will download and restore the latest backups from S3"
    echo "The following components will be restored:"
    echo "- PostgreSQL database"
    echo "- Redis data"
    echo "- Application files"
    
    read -p "Are you sure you want to proceed? (yes/no): " confirm
    if [ "$confirm" != "yes" ]; then
        print_status "Disaster recovery cancelled"
        return 0
    fi
    
    # Create temporary directory for downloads
    local temp_dir="/tmp/disaster_recovery_$(date +%s)"
    mkdir -p "$temp_dir"
    
    # Download latest backups from S3
    print_header "Downloading latest backups from S3..."
    
    # Get latest database backup
    local latest_db=$(aws s3 ls "s3://$S3_BUCKET/" --recursive | grep "database/" | sort | tail -n 1 | awk '{print $4}')
    if [ -n "$latest_db" ]; then
        aws s3 cp "s3://$S3_BUCKET/$latest_db" "$temp_dir/"
        restore_database "$temp_dir/$(basename "$latest_db")"
    fi
    
    # Get latest Redis backup
    local latest_redis=$(aws s3 ls "s3://$S3_BUCKET/" --recursive | grep "redis/" | sort | tail -n 1 | awk '{print $4}')
    if [ -n "$latest_redis" ]; then
        aws s3 cp "s3://$S3_BUCKET/$latest_redis" "$temp_dir/"
        restore_redis "$temp_dir/$(basename "$latest_redis")"
    fi
    
    # Get latest files backup
    local latest_files=$(aws s3 ls "s3://$S3_BUCKET/" --recursive | grep "files/" | sort | tail -n 1 | awk '{print $4}')
    if [ -n "$latest_files" ]; then
        aws s3 cp "s3://$S3_BUCKET/$latest_files" "$temp_dir/"
        restore_files "$temp_dir/$(basename "$latest_files")"
    fi
    
    # Clean up
    rm -rf "$temp_dir"
    
    print_status "Disaster recovery completed!"
}

# Show usage
show_usage() {
    echo "Usage: $0 [COMMAND] [OPTIONS]"
    echo ""
    echo "Commands:"
    echo "  backup              Perform full backup"
    echo "  backup-db           Backup database only"
    echo "  backup-redis        Backup Redis only"
    echo "  backup-files        Backup files only"
    echo "  backup-logs         Backup logs only"
    echo ""
    echo "  restore-db FILE     Restore database from backup file"
    echo "  restore-redis FILE  Restore Redis from backup file"
    echo "  restore-files FILE  Restore files from backup file"
    echo ""
    echo "  disaster-recovery   Full disaster recovery from S3"
    echo "  cleanup             Clean old backups"
    echo "  list                List available backups"
    echo ""
    echo "Environment Variables:"
    echo "  BACKUP_DIR          Backup directory (default: /backups)"
    echo "  S3_BUCKET           S3 bucket for remote storage"
    echo "  RETENTION_DAYS      Backup retention in days (default: 30)"
    echo "  ENCRYPT_BACKUPS     Enable encryption (default: true)"
    echo "  ENCRYPTION_KEY_FILE Encryption key file path"
}

# List backups
list_backups() {
    print_header "Available backups:"
    
    if [ -d "$BACKUP_DIR" ]; then
        echo ""
        echo "Local backups:"
        find "$BACKUP_DIR" -type f \( -name "*.sql" -o -name "*.dump" -o -name "*.rdb" -o -name "*.tar.gz" -o -name "*.enc" \) \
            -exec ls -lh {} \; | sort -k6,7
    fi
    
    if [ -n "$S3_BUCKET" ]; then
        echo ""
        echo "S3 backups (latest 10):"
        aws s3 ls "s3://$S3_BUCKET/" --recursive --human-readable | tail -10
    fi
}

# Main script logic
main() {
    local command="$1"
    shift
    
    # Check dependencies first
    check_dependencies
    create_backup_dirs
    generate_encryption_key
    
    case "$command" in
        "backup")
            full_backup
            cleanup_old_backups
            ;;
        "backup-db")
            backup_database
            ;;
        "backup-redis")
            backup_redis
            ;;
        "backup-files")
            backup_files
            ;;
        "backup-logs")
            backup_logs
            ;;
        "restore-db")
            restore_database "$1"
            ;;
        "restore-redis")
            restore_redis "$1"
            ;;
        "restore-files")
            restore_files "$1"
            ;;
        "disaster-recovery")
            disaster_recovery
            ;;
        "cleanup")
            cleanup_old_backups
            ;;
        "list")
            list_backups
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

# Run main function with all arguments
main "$@"