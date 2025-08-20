-- WhatsApp-Bitrix24 Integration Database Schema
-- PostgreSQL 13+

-- Create database and connect
CREATE DATABASE whatsapp_bitrix_integration;
\c whatsapp_bitrix_integration;

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create ENUM types
CREATE TYPE user_role AS ENUM ('owner', 'admin', 'member', 'viewer');
CREATE TYPE connection_status AS ENUM ('connected', 'disconnected', 'connecting', 'error');
CREATE TYPE connection_type AS ENUM ('evolution_api', 'whatsapp_business_api', 'baileys');
CREATE TYPE message_direction AS ENUM ('inbound', 'outbound');
CREATE TYPE message_type AS ENUM ('text', 'image', 'document', 'audio', 'video', 'location', 'contact', 'sticker');

-- 1. Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    is_active BOOLEAN DEFAULT true,
    email_verified BOOLEAN DEFAULT false,
    last_login TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT users_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

-- 2. Workspaces table
CREATE TABLE workspaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bitrix24_domain VARCHAR(255),
    description TEXT,
    timezone VARCHAR(50) DEFAULT 'UTC',
    is_active BOOLEAN DEFAULT true,
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT workspaces_name_length CHECK (LENGTH(name) >= 2),
    CONSTRAINT workspaces_bitrix24_domain_format CHECK (
        bitrix24_domain IS NULL OR 
        bitrix24_domain ~* '^[a-zA-Z0-9][a-zA-Z0-9-]*[a-zA-Z0-9]*\.bitrix24\.(com|ru|de|eu|br|fr|es|it|pl|ua|by|kz)$'
    )
);

-- 3. Workspace users (many-to-many relationship)
CREATE TABLE workspace_users (
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role user_role DEFAULT 'member',
    invited_by UUID REFERENCES users(id),
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_activity TIMESTAMP WITH TIME ZONE,
    
    PRIMARY KEY (workspace_id, user_id)
);

-- 4. WhatsApp connections
CREATE TABLE whatsapp_connections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    phone_number VARCHAR(20) NOT NULL,
    connection_type connection_type NOT NULL DEFAULT 'evolution_api',
    status connection_status DEFAULT 'disconnected',
    evolution_instance_id VARCHAR(100),
    display_name VARCHAR(255),
    profile_picture_url TEXT,
    qr_code TEXT,
    webhook_url TEXT,
    api_key VARCHAR(255),
    last_seen TIMESTAMP WITH TIME ZONE,
    connection_data JSONB DEFAULT '{}',
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT whatsapp_connections_phone_format CHECK (phone_number ~ '^\+[1-9]\d{1,14}$'),
    UNIQUE (workspace_id, phone_number)
);

-- 5. Contacts
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    phone_number VARCHAR(20) NOT NULL,
    name VARCHAR(255),
    bitrix24_contact_id VARCHAR(50),
    profile_picture_url TEXT,
    is_business BOOLEAN DEFAULT false,
    labels JSONB DEFAULT '[]',
    custom_fields JSONB DEFAULT '{}',
    last_interaction TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT contacts_phone_format CHECK (phone_number ~ '^\+[1-9]\d{1,14}$'),
    UNIQUE (workspace_id, phone_number)
);

-- 6. Conversations
CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    whatsapp_connection_id UUID NOT NULL REFERENCES whatsapp_connections(id) ON DELETE CASCADE,
    title VARCHAR(255),
    is_archived BOOLEAN DEFAULT false,
    is_pinned BOOLEAN DEFAULT false,
    unread_count INTEGER DEFAULT 0,
    last_message_content TEXT,
    last_message_at TIMESTAMP WITH TIME ZONE,
    tags JSONB DEFAULT '[]',
    assigned_to UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT conversations_unread_count_positive CHECK (unread_count >= 0),
    UNIQUE (workspace_id, contact_id, whatsapp_connection_id)
);

-- 7. Messages
CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    content TEXT,
    direction message_direction NOT NULL,
    message_type message_type DEFAULT 'text',
    whatsapp_message_id VARCHAR(255),
    media_url TEXT,
    media_type VARCHAR(100),
    media_size BIGINT,
    caption TEXT,
    quoted_message_id UUID REFERENCES messages(id),
    forwarded_from VARCHAR(255),
    status VARCHAR(50) DEFAULT 'sent',
    bitrix24_synced BOOLEAN DEFAULT false,
    bitrix24_activity_id VARCHAR(50),
    metadata JSONB DEFAULT '{}',
    error_message TEXT,
    delivered_at TIMESTAMP WITH TIME ZONE,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT messages_content_or_media CHECK (
        (message_type = 'text' AND content IS NOT NULL) OR 
        (message_type != 'text' AND media_url IS NOT NULL)
    ),
    CONSTRAINT messages_media_size_positive CHECK (media_size IS NULL OR media_size > 0)
);

-- 8. Bitrix24 configurations
CREATE TABLE bitrix24_configs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    portal_url VARCHAR(255) NOT NULL,
    access_token TEXT,
    refresh_token TEXT,
    client_id VARCHAR(255),
    client_secret VARCHAR(255),
    webhook_url TEXT,
    field_mappings JSONB DEFAULT '{}',
    sync_settings JSONB DEFAULT '{}',
    last_sync TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT true,
    token_expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT bitrix24_configs_portal_url_format CHECK (
        portal_url ~* '^https://[a-zA-Z0-9][a-zA-Z0-9-]*[a-zA-Z0-9]*\.bitrix24\.(com|ru|de|eu|br|fr|es|it|pl|ua|by|kz)/?$'
    ),
    UNIQUE (workspace_id)
);

-- Additional utility tables

-- Webhook logs for debugging and monitoring
CREATE TABLE webhook_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    source VARCHAR(50) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload JSONB,
    headers JSONB,
    response_status INTEGER,
    response_body TEXT,
    processing_time_ms INTEGER,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT webhook_logs_source_valid CHECK (source IN ('whatsapp', 'bitrix24', 'evolution_api')),
    CONSTRAINT webhook_logs_response_status_valid CHECK (response_status IS NULL OR (response_status >= 100 AND response_status < 600))
);

-- Automation rules for workflow automation
CREATE TABLE automation_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    trigger_type VARCHAR(100) NOT NULL,
    trigger_conditions JSONB DEFAULT '{}',
    actions JSONB DEFAULT '[]',
    is_active BOOLEAN DEFAULT true,
    execution_count INTEGER DEFAULT 0,
    last_executed TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT automation_rules_execution_count_positive CHECK (execution_count >= 0)
);

-- Sync history for tracking data synchronization
CREATE TABLE sync_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    sync_type VARCHAR(50) NOT NULL,
    entity_type VARCHAR(50),
    entity_id VARCHAR(255),
    direction VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    error_message TEXT,
    payload JSONB,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE,
    
    CONSTRAINT sync_history_direction_valid CHECK (direction IN ('whatsapp_to_bitrix24', 'bitrix24_to_whatsapp')),
    CONSTRAINT sync_history_status_valid CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'retrying'))
);