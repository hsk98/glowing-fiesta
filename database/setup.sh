#!/bin/bash

# Database Setup Script for WhatsApp-Bitrix24 Integration
# This script sets up the complete database with schema, indexes, functions, and seed data

set -e  # Exit on any error

# Configuration
DB_NAME="${DB_NAME:-whatsapp_bitrix_integration}"
DB_USER="${DB_USER:-postgres}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
ENVIRONMENT="${ENVIRONMENT:-development}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Helper functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if PostgreSQL is running
check_postgres() {
    log_info "Checking PostgreSQL connection..."
    if ! pg_isready -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" &>/dev/null; then
        log_error "Cannot connect to PostgreSQL at $DB_HOST:$DB_PORT"
        log_error "Please ensure PostgreSQL is running and accessible"
        exit 1
    fi
    log_success "PostgreSQL is running and accessible"
}

# Create database if it doesn't exist
create_database() {
    log_info "Creating database '$DB_NAME' if it doesn't exist..."
    
    # Check if database exists
    if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -lqt | cut -d \| -f 1 | grep -qw "$DB_NAME"; then
        log_warning "Database '$DB_NAME' already exists"
    else
        createdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DB_NAME"
        log_success "Database '$DB_NAME' created successfully"
    fi
}

# Run SQL file
run_sql_file() {
    local file_path="$1"
    local description="$2"
    
    if [ ! -f "$file_path" ]; then
        log_error "SQL file not found: $file_path"
        return 1
    fi
    
    log_info "$description"
    if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f "$file_path" &>/dev/null; then
        log_success "$description completed"
    else
        log_error "$description failed"
        return 1
    fi
}

# Run migrations
run_migrations() {
    log_info "Running database migrations..."
    
    # Check if Node.js is available for migration runner
    if command -v node &>/dev/null; then
        log_info "Using Node.js migration runner..."
        if node migrate.js up; then
            log_success "Migrations completed successfully"
        else
            log_error "Migrations failed"
            return 1
        fi
    else
        log_warning "Node.js not found, running migrations manually..."
        
        # Run migrations manually in order
        local migration_files=(
            "migrations/001_initial_schema.sql"
            "migrations/002_utility_tables.sql"
            "migrations/003_indexes_and_constraints.sql"
        )
        
        for migration_file in "${migration_files[@]}"; do
            if [ -f "$migration_file" ]; then
                run_sql_file "$migration_file" "Running migration: $(basename "$migration_file")"
            else
                log_warning "Migration file not found: $migration_file"
            fi
        done
    fi
}

# Setup complete schema using individual files
setup_schema() {
    log_info "Setting up database schema..."
    
    # Run schema files in order
    run_sql_file "schema.sql" "Creating main database schema"
    run_sql_file "constraints.sql" "Adding constraints and business logic"
    run_sql_file "indexes.sql" "Creating performance indexes"
    run_sql_file "functions.sql" "Creating utility functions and triggers"
}

# Load seed data
load_seed_data() {
    if [ "$ENVIRONMENT" = "production" ]; then
        log_warning "Skipping seed data in production environment"
        return 0
    fi
    
    log_info "Loading seed data for development..."
    run_sql_file "seeds.sql" "Loading development seed data"
}

# Verify installation
verify_installation() {
    log_info "Verifying database installation..."
    
    # Check if main tables exist
    local tables=(
        "users"
        "workspaces"
        "workspace_users"
        "whatsapp_connections"
        "contacts"
        "conversations"
        "messages"
        "bitrix24_configs"
    )
    
    for table in "${tables[@]}"; do
        if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "\d $table" &>/dev/null; then
            log_success "Table '$table' exists"
        else
            log_error "Table '$table' not found"
            return 1
        fi
    done
    
    # Check if we have seed data (development only)
    if [ "$ENVIRONMENT" != "production" ]; then
        local user_count=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT COUNT(*) FROM users;" 2>/dev/null | xargs)
        if [ "$user_count" -gt 0 ]; then
            log_success "Seed data loaded successfully ($user_count users found)"
        else
            log_warning "No seed data found"
        fi
    fi
}

# Main setup function
main() {
    log_info "Starting WhatsApp-Bitrix24 Integration database setup..."
    log_info "Environment: $ENVIRONMENT"
    log_info "Database: $DB_NAME"
    log_info "Host: $DB_HOST:$DB_PORT"
    log_info "User: $DB_USER"
    echo ""
    
    # Get script directory
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    cd "$SCRIPT_DIR"
    
    # Check prerequisites
    check_postgres
    
    # Create database
    create_database
    
    # Choose setup method
    if [ -f "migrations/001_initial_schema.sql" ]; then
        log_info "Using migration-based setup..."
        run_migrations
    else
        log_info "Using file-based setup..."
        setup_schema
    fi
    
    # Load seed data
    load_seed_data
    
    # Verify installation
    verify_installation
    
    log_success "Database setup completed successfully!"
    echo ""
    log_info "You can now start the application with:"
    log_info "  cd .. && npm run dev"
    echo ""
    log_info "Or connect to the database with:"
    log_info "  psql -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --drop-existing)
            log_warning "Dropping existing database..."
            dropdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DB_NAME" 2>/dev/null || true
            shift
            ;;
        --production)
            ENVIRONMENT="production"
            shift
            ;;
        --help)
            echo "Usage: $0 [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --drop-existing    Drop existing database before setup"
            echo "  --production       Run in production mode (no seed data)"
            echo "  --help            Show this help message"
            echo ""
            echo "Environment variables:"
            echo "  DB_NAME           Database name (default: whatsapp_bitrix_integration)"
            echo "  DB_USER           Database user (default: postgres)"
            echo "  DB_HOST           Database host (default: localhost)"
            echo "  DB_PORT           Database port (default: 5432)"
            echo "  ENVIRONMENT       Environment (default: development)"
            exit 0
            ;;
        *)
            log_error "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Run main function
main