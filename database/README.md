# Database Documentation

## Overview

This directory contains the complete PostgreSQL database schema for the WhatsApp-Bitrix24 integration platform. The database is designed to handle multi-tenant workspaces, WhatsApp messaging, Bitrix24 CRM integration, and automated workflows.

## Schema Overview

### Core Tables

1. **users** - User authentication and profiles
2. **workspaces** - Multi-tenant workspace management
3. **workspace_users** - Many-to-many relationship between users and workspaces
4. **whatsapp_connections** - WhatsApp Business API connections
5. **contacts** - Contact management with Bitrix24 integration
6. **conversations** - WhatsApp conversation threads
7. **messages** - Individual WhatsApp messages
8. **bitrix24_configs** - Bitrix24 CRM configurations

### Utility Tables

- **webhook_logs** - Audit trail for webhook events
- **automation_rules** - Workflow automation configuration
- **sync_history** - Data synchronization tracking
- **schema_migrations** - Database version control

## Quick Setup

### Using the Setup Script (Recommended)

```bash
# Basic setup for development
./setup.sh

# Drop existing database and recreate
./setup.sh --drop-existing

# Production setup (no seed data)
./setup.sh --production
```

### Manual Setup

```bash
# Create database
createdb whatsapp_bitrix_integration

# Run schema files in order
psql whatsapp_bitrix_integration < schema.sql
psql whatsapp_bitrix_integration < constraints.sql
psql whatsapp_bitrix_integration < indexes.sql
psql whatsapp_bitrix_integration < functions.sql

# Load development data (optional)
psql whatsapp_bitrix_integration < seeds.sql
```

### Using Migrations

```bash
# Install dependencies
npm install pg dotenv

# Run all pending migrations
node migrate.js up

# Check migration status
node migrate.js status

# Create new migration
node migrate.js create "add new feature table"
```

## Database Schema Details

### Users and Workspaces

```sql
-- Users table
users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    is_active BOOLEAN DEFAULT true,
    email_verified BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE
);

-- Workspaces table
workspaces (
    id UUID PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    owner_id UUID REFERENCES users(id),
    bitrix24_domain VARCHAR(255),
    timezone VARCHAR(50) DEFAULT 'UTC',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE
);

-- Workspace users (many-to-many)
workspace_users (
    workspace_id UUID REFERENCES workspaces(id),
    user_id UUID REFERENCES users(id),
    role user_role DEFAULT 'member', -- owner, admin, member, viewer
    joined_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (workspace_id, user_id)
);
```

### WhatsApp Integration

```sql
-- WhatsApp connections
whatsapp_connections (
    id UUID PRIMARY KEY,
    workspace_id UUID REFERENCES workspaces(id),
    phone_number VARCHAR(20) NOT NULL,
    connection_type connection_type DEFAULT 'evolution_api',
    status connection_status DEFAULT 'disconnected',
    evolution_instance_id VARCHAR(100),
    display_name VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE
);

-- Contacts
contacts (
    id UUID PRIMARY KEY,
    workspace_id UUID REFERENCES workspaces(id),
    phone_number VARCHAR(20) NOT NULL,
    name VARCHAR(255),
    bitrix24_contact_id VARCHAR(50),
    is_business BOOLEAN DEFAULT false,
    labels JSONB DEFAULT '[]',
    last_interaction TIMESTAMP WITH TIME ZONE,
    UNIQUE (workspace_id, phone_number)
);

-- Conversations
conversations (
    id UUID PRIMARY KEY,
    workspace_id UUID REFERENCES workspaces(id),
    contact_id UUID REFERENCES contacts(id),
    whatsapp_connection_id UUID REFERENCES whatsapp_connections(id),
    title VARCHAR(255),
    is_archived BOOLEAN DEFAULT false,
    unread_count INTEGER DEFAULT 0,
    last_message_at TIMESTAMP WITH TIME ZONE,
    assigned_to UUID REFERENCES users(id)
);

-- Messages
messages (
    id UUID PRIMARY KEY,
    conversation_id UUID REFERENCES conversations(id),
    content TEXT,
    direction message_direction NOT NULL, -- inbound, outbound
    message_type message_type DEFAULT 'text',
    whatsapp_message_id VARCHAR(255),
    media_url TEXT,
    status VARCHAR(50) DEFAULT 'sent',
    bitrix24_synced BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE
);
```

### Bitrix24 Integration

```sql
bitrix24_configs (
    id UUID PRIMARY KEY,
    workspace_id UUID REFERENCES workspaces(id),
    portal_url VARCHAR(255) NOT NULL,
    access_token TEXT,
    refresh_token TEXT,
    field_mappings JSONB DEFAULT '{}',
    sync_settings JSONB DEFAULT '{}',
    is_active BOOLEAN DEFAULT true,
    UNIQUE (workspace_id)
);
```

## Key Features

### 1. Multi-tenancy
- Workspace-based isolation
- Role-based access control (owner, admin, member, viewer)
- Shared users across multiple workspaces

### 2. Phone Number Validation
- E.164 format enforcement
- Automatic normalization
- Duplicate prevention per workspace

### 3. Message Management
- Full conversation threading
- Media message support
- Read/unread tracking
- Bitrix24 sync status

### 4. Automation System
- Trigger-based rules
- JSONB configuration storage
- Execution tracking

### 5. Audit Trail
- Webhook event logging
- Sync operation history
- User activity tracking

## Database Functions

### Utility Functions

```sql
-- Check user workspace access
SELECT user_has_workspace_access('user_id', 'workspace_id', 'member');

-- Get workspace statistics
SELECT * FROM get_workspace_stats('workspace_id');

-- Mark conversation as read
SELECT mark_conversation_read('conversation_id', 'user_id');

-- Search conversations
SELECT * FROM search_conversations('workspace_id', 'search_term');

-- Get or create contact
SELECT get_or_create_contact('workspace_id', '+1234567890', 'John Doe');
```

### Maintenance Functions

```sql
-- Clean old webhook logs (30 days)
SELECT cleanup_old_webhook_logs(30);

-- Clean old sync history (90 days)
SELECT cleanup_old_sync_history(90);

-- Update table statistics
SELECT update_table_statistics();
```

## Views

### conversation_list
Complete conversation details with contact and connection info:
```sql
SELECT * FROM conversation_list 
WHERE workspace_id = 'workspace_id' 
ORDER BY last_message_at DESC;
```

### workspace_activity
Workspace statistics and activity summary:
```sql
SELECT * FROM workspace_activity 
WHERE workspace_id = 'workspace_id';
```

### message_stats
Daily message statistics for the last 30 days:
```sql
SELECT * FROM message_stats 
WHERE workspace_id = 'workspace_id'
ORDER BY message_date DESC;
```

## Indexes and Performance

### Key Indexes

- **Foreign key indexes** - All foreign key columns
- **Search indexes** - Phone numbers, email addresses, names
- **Temporal indexes** - created_at, last_message_at
- **Status indexes** - is_active, status, bitrix24_synced
- **Composite indexes** - Frequently queried combinations
- **Full-text indexes** - Message content, contact names
- **Partial indexes** - Filtered for active/relevant records only

### JSONB Indexes

- **GIN indexes** for JSONB columns (labels, metadata, settings)
- Efficient querying of nested JSON data
- Support for complex filter operations

## Environment Variables

```bash
# Database connection
DATABASE_URL=postgresql://user:password@localhost:5432/whatsapp_bitrix_integration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=whatsapp_bitrix_integration
DB_USER=postgres
DB_PASSWORD=password

# Environment
ENVIRONMENT=development  # development, staging, production
```

## Migration Management

### Creating Migrations

```bash
# Create a new migration
node migrate.js create "add user preferences table"

# This creates: 004_add_user_preferences_table.sql
```

### Migration File Structure

```sql
-- Migration: 004_feature_name.sql
-- Description: Brief description of changes
-- Created: 2024-01-01
-- Version: 1.0.0

BEGIN;

-- Record migration
INSERT INTO schema_migrations (version, description) 
VALUES ('004', 'Feature description')
ON CONFLICT (version) DO NOTHING;

-- Migration SQL here
CREATE TABLE example_table (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- columns...
);

COMMIT;
```

### Running Migrations

```bash
# Run all pending migrations
node migrate.js up

# Run migrations up to specific version
node migrate.js up 003

# Check status
node migrate.js status
```

## Backup and Restore

### Backup

```bash
# Full database backup
pg_dump whatsapp_bitrix_integration > backup.sql

# Schema only
pg_dump --schema-only whatsapp_bitrix_integration > schema_backup.sql

# Data only
pg_dump --data-only whatsapp_bitrix_integration > data_backup.sql
```

### Restore

```bash
# Restore full database
psql whatsapp_bitrix_integration < backup.sql

# Restore to new database
createdb whatsapp_bitrix_integration_restored
psql whatsapp_bitrix_integration_restored < backup.sql
```

## Security Considerations

1. **Password Hashing** - bcrypt with salt rounds
2. **Input Validation** - Check constraints and triggers
3. **Access Control** - Role-based permissions
4. **Data Isolation** - Workspace-level separation
5. **Audit Trail** - Comprehensive logging
6. **Sensitive Data** - Encrypted token storage

## Monitoring and Maintenance

### Daily Tasks
- Monitor disk usage
- Check slow query log
- Verify backup completion

### Weekly Tasks
- Update table statistics: `SELECT update_table_statistics();`
- Clean old logs: `SELECT cleanup_old_webhook_logs(30);`
- Review index usage: `SELECT * FROM index_usage_stats;`

### Monthly Tasks
- Analyze query performance
- Review and optimize slow queries
- Update database configuration if needed

## Troubleshooting

### Common Issues

1. **Connection errors** - Check PostgreSQL service and credentials
2. **Migration failures** - Review migration logs and fix SQL errors
3. **Performance issues** - Check indexes and query plans
4. **Constraint violations** - Validate data before insert/update

### Debugging Queries

```sql
-- Check table sizes
SELECT 
    schemaname,
    tablename,
    pg_size_pretty(pg_total_relation_size(tablename::regclass)) as size
FROM pg_tables 
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(tablename::regclass) DESC;

-- Check index usage
SELECT * FROM index_usage_stats WHERE idx_scan = 0;

-- Find slow queries (if pg_stat_statements is enabled)
SELECT query, mean_time, calls 
FROM pg_stat_statements 
ORDER BY mean_time DESC LIMIT 10;
```

For additional help, see the main project documentation or create an issue in the repository.