-- Create indexes for WhatsApp CRM Database
-- This script creates indexes for optimal query performance

-- =============================================================================
-- PRIMARY LOOKUP INDEXES
-- =============================================================================

-- Users table indexes
CREATE INDEX IF NOT EXISTS idx_users_workspace_id ON users(workspace_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- User sessions indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions(expires_at) WHERE is_revoked = false;

-- Workspaces table indexes
CREATE INDEX IF NOT EXISTS idx_workspaces_slug ON workspaces(slug);
CREATE INDEX IF NOT EXISTS idx_workspaces_status ON workspaces(status);

-- =============================================================================
-- WHATSAPP AND BITRIX24 INDEXES
-- =============================================================================

-- WhatsApp instances indexes
CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_workspace_id ON whatsapp_instances(workspace_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_key ON whatsapp_instances(instance_key);
CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_status ON whatsapp_instances(status);
CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_phone ON whatsapp_instances(phone_number);

-- Bitrix24 connections indexes
CREATE INDEX IF NOT EXISTS idx_bitrix24_connections_workspace_id ON bitrix24_connections(workspace_id);
CREATE INDEX IF NOT EXISTS idx_bitrix24_connections_domain ON bitrix24_connections(domain);
CREATE INDEX IF NOT EXISTS idx_bitrix24_connections_status ON bitrix24_connections(status);

-- =============================================================================
-- CONTACTS AND CONVERSATIONS INDEXES
-- =============================================================================

-- Contacts table indexes
CREATE INDEX IF NOT EXISTS idx_contacts_workspace_id ON contacts(workspace_id);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone_number);
CREATE INDEX IF NOT EXISTS idx_contacts_workspace_phone ON contacts(workspace_id, phone_number);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_bitrix24_contact ON contacts(bitrix24_contact_id) WHERE bitrix24_contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_bitrix24_company ON contacts(bitrix24_company_id) WHERE bitrix24_company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_blocked ON contacts(is_blocked) WHERE is_blocked = true;
CREATE INDEX IF NOT EXISTS idx_contacts_last_message ON contacts(last_message_at DESC);

-- Full text search on contacts
CREATE INDEX IF NOT EXISTS idx_contacts_name_search ON contacts USING gin(to_tsvector('english', coalesce(name, '')));

-- Conversations table indexes
CREATE INDEX IF NOT EXISTS idx_conversations_workspace_id ON conversations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_conversations_contact_id ON conversations(contact_id);
CREATE INDEX IF NOT EXISTS idx_conversations_whatsapp_instance ON conversations(whatsapp_instance_id);
CREATE INDEX IF NOT EXISTS idx_conversations_reference ON conversations(reference);
CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations(status);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned_to ON conversations(assigned_to);
CREATE INDEX IF NOT EXISTS idx_conversations_priority ON conversations(priority DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message ON conversations(last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_unread ON conversations(unread_count) WHERE unread_count > 0;
CREATE INDEX IF NOT EXISTS idx_conversations_active ON conversations(workspace_id, status) WHERE status = 'active';

-- Composite indexes for common queries
CREATE INDEX IF NOT EXISTS idx_conversations_workspace_status_updated ON conversations(workspace_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned_status ON conversations(assigned_to, status) WHERE assigned_to IS NOT NULL;

-- =============================================================================
-- MESSAGES INDEXES
-- =============================================================================

-- Messages table indexes
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_contact_id ON messages(contact_id);
CREATE INDEX IF NOT EXISTS idx_messages_whatsapp_id ON messages(whatsapp_message_id);
CREATE INDEX IF NOT EXISTS idx_messages_whatsapp_instance ON messages(whatsapp_instance_id);
CREATE INDEX IF NOT EXISTS idx_messages_direction ON messages(direction);
CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);
CREATE INDEX IF NOT EXISTS idx_messages_type ON messages(type);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_from_number ON messages(from_number);
CREATE INDEX IF NOT EXISTS idx_messages_to_number ON messages(to_number);
CREATE INDEX IF NOT EXISTS idx_messages_quoted ON messages(quoted_message_id) WHERE quoted_message_id IS NOT NULL;

-- Composite indexes for message queries
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_direction ON messages(conversation_id, direction, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_status_created ON messages(status, created_at) WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_messages_workspace_created ON messages(conversation_id, created_at DESC) 
    INCLUDE (direction, status, type);

-- Full text search on message content
CREATE INDEX IF NOT EXISTS idx_messages_content_search ON messages USING gin(to_tsvector('english', content));

-- Media messages index
CREATE INDEX IF NOT EXISTS idx_messages_media ON messages(type, media_url) WHERE media_url IS NOT NULL;

-- =============================================================================
-- WEBHOOK AND QUEUE INDEXES
-- =============================================================================

-- Webhook logs indexes
CREATE INDEX IF NOT EXISTS idx_webhook_logs_workspace_id ON webhook_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_source ON webhook_logs(source);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_event_type ON webhook_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_status ON webhook_logs(status);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_created_at ON webhook_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_retry ON webhook_logs(next_retry_at) WHERE status = 'failed' AND retry_count < max_retries;

-- Message queue jobs indexes
CREATE INDEX IF NOT EXISTS idx_queue_jobs_workspace_id ON message_queue_jobs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_queue_jobs_queue_name ON message_queue_jobs(queue_name);
CREATE INDEX IF NOT EXISTS idx_queue_jobs_status ON message_queue_jobs(status);
CREATE INDEX IF NOT EXISTS idx_queue_jobs_next_run ON message_queue_jobs(next_run_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_queue_jobs_priority ON message_queue_jobs(priority DESC, created_at ASC) WHERE status = 'pending';

-- =============================================================================
-- ANALYTICS AND REPORTING INDEXES
-- =============================================================================

-- Conversation metrics indexes
CREATE INDEX IF NOT EXISTS idx_conversation_metrics_workspace_id ON conversation_metrics(workspace_id);
CREATE INDEX IF NOT EXISTS idx_conversation_metrics_conversation_id ON conversation_metrics(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_metrics_date ON conversation_metrics(date DESC);
CREATE INDEX IF NOT EXISTS idx_conversation_metrics_workspace_date ON conversation_metrics(workspace_id, date DESC);

-- Daily stats indexes
CREATE INDEX IF NOT EXISTS idx_daily_stats_workspace_id ON daily_stats(workspace_id);
CREATE INDEX IF NOT EXISTS idx_daily_stats_date ON daily_stats(date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_stats_workspace_date ON daily_stats(workspace_id, date DESC);

-- =============================================================================
-- SYSTEM INDEXES
-- =============================================================================

-- System logs indexes
CREATE INDEX IF NOT EXISTS idx_system_logs_workspace_id ON system_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_system_logs_user_id ON system_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_system_logs_level ON system_logs(level);
CREATE INDEX IF NOT EXISTS idx_system_logs_source ON system_logs(source);
CREATE INDEX IF NOT EXISTS idx_system_logs_created_at ON system_logs(created_at DESC);

-- API rate limits indexes
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_identifier ON api_rate_limits(identifier);
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_endpoint ON api_rate_limits(endpoint);
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expires ON api_rate_limits(expires_at) WHERE expires_at > CURRENT_TIMESTAMP;

-- =============================================================================
-- PARTIAL INDEXES FOR SPECIFIC USE CASES
-- =============================================================================

-- Active conversations with unread messages
CREATE INDEX IF NOT EXISTS idx_conversations_active_unread ON conversations(workspace_id, unread_count DESC, last_message_at DESC)
    WHERE status = 'active' AND unread_count > 0;

-- Failed messages for retry processing
CREATE INDEX IF NOT EXISTS idx_messages_failed_retry ON messages(created_at)
    WHERE status = 'failed' AND created_at > CURRENT_TIMESTAMP - INTERVAL '24 hours';

-- Recent messages for real-time updates
CREATE INDEX IF NOT EXISTS idx_messages_recent ON messages(conversation_id, created_at DESC)
    WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '1 hour';

-- Pending webhook logs for processing
CREATE INDEX IF NOT EXISTS idx_webhook_logs_pending ON webhook_logs(created_at)
    WHERE status = 'pending' AND retry_count < max_retries;

-- Active user sessions
CREATE INDEX IF NOT EXISTS idx_user_sessions_active_detailed ON user_sessions(user_id, expires_at DESC)
    WHERE is_revoked = false AND expires_at > CURRENT_TIMESTAMP;

-- =============================================================================
-- GIN INDEXES FOR JSONB COLUMNS
-- =============================================================================

-- JSONB indexes for flexible querying
CREATE INDEX IF NOT EXISTS idx_users_settings_gin ON users USING gin(settings);
CREATE INDEX IF NOT EXISTS idx_workspaces_settings_gin ON workspaces USING gin(settings);
CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_settings_gin ON whatsapp_instances USING gin(settings);
CREATE INDEX IF NOT EXISTS idx_bitrix24_connections_settings_gin ON bitrix24_connections USING gin(settings);
CREATE INDEX IF NOT EXISTS idx_contacts_custom_fields_gin ON contacts USING gin(custom_fields);
CREATE INDEX IF NOT EXISTS idx_conversations_metadata_gin ON conversations USING gin(metadata);
CREATE INDEX IF NOT EXISTS idx_messages_metadata_gin ON messages USING gin(metadata);
CREATE INDEX IF NOT EXISTS idx_messages_context_gin ON messages USING gin(context);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_payload_gin ON webhook_logs USING gin(payload);
CREATE INDEX IF NOT EXISTS idx_system_logs_context_gin ON system_logs USING gin(context);

-- =============================================================================
-- ARRAY INDEXES FOR TAG COLUMNS
-- =============================================================================

-- GIN indexes for array columns (tags)
CREATE INDEX IF NOT EXISTS idx_contacts_tags_gin ON contacts USING gin(tags);
CREATE INDEX IF NOT EXISTS idx_conversations_tags_gin ON conversations USING gin(tags);
CREATE INDEX IF NOT EXISTS idx_conversation_metrics_tags_gin ON conversation_metrics USING gin(tags);