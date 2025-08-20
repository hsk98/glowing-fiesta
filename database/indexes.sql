-- Performance Indexes for WhatsApp-Bitrix24 Integration
-- Optimized for common query patterns

-- Users table indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_active ON users(is_active) WHERE is_active = true;
CREATE INDEX idx_users_created_at ON users(created_at);
CREATE INDEX idx_users_last_login ON users(last_login) WHERE last_login IS NOT NULL;

-- Workspaces table indexes
CREATE INDEX idx_workspaces_owner_id ON workspaces(owner_id);
CREATE INDEX idx_workspaces_active ON workspaces(is_active) WHERE is_active = true;
CREATE INDEX idx_workspaces_bitrix24_domain ON workspaces(bitrix24_domain) WHERE bitrix24_domain IS NOT NULL;
CREATE INDEX idx_workspaces_created_at ON workspaces(created_at);

-- Workspace users table indexes
CREATE INDEX idx_workspace_users_user_id ON workspace_users(user_id);
CREATE INDEX idx_workspace_users_workspace_id ON workspace_users(workspace_id);
CREATE INDEX idx_workspace_users_role ON workspace_users(role);
CREATE INDEX idx_workspace_users_joined_at ON workspace_users(joined_at);
CREATE INDEX idx_workspace_users_last_activity ON workspace_users(last_activity) WHERE last_activity IS NOT NULL;

-- WhatsApp connections table indexes
CREATE INDEX idx_whatsapp_connections_workspace_id ON whatsapp_connections(workspace_id);
CREATE INDEX idx_whatsapp_connections_phone_number ON whatsapp_connections(phone_number);
CREATE INDEX idx_whatsapp_connections_status ON whatsapp_connections(status);
CREATE INDEX idx_whatsapp_connections_connection_type ON whatsapp_connections(connection_type);
CREATE INDEX idx_whatsapp_connections_evolution_instance_id ON whatsapp_connections(evolution_instance_id) 
    WHERE evolution_instance_id IS NOT NULL;
CREATE INDEX idx_whatsapp_connections_last_seen ON whatsapp_connections(last_seen) WHERE last_seen IS NOT NULL;
CREATE INDEX idx_whatsapp_connections_created_at ON whatsapp_connections(created_at);

-- Contacts table indexes
CREATE INDEX idx_contacts_workspace_id ON contacts(workspace_id);
CREATE INDEX idx_contacts_phone_number ON contacts(phone_number);
CREATE INDEX idx_contacts_bitrix24_contact_id ON contacts(bitrix24_contact_id) WHERE bitrix24_contact_id IS NOT NULL;
CREATE INDEX idx_contacts_name ON contacts(name) WHERE name IS NOT NULL;
CREATE INDEX idx_contacts_last_interaction ON contacts(last_interaction) WHERE last_interaction IS NOT NULL;
CREATE INDEX idx_contacts_created_at ON contacts(created_at);
CREATE INDEX idx_contacts_is_business ON contacts(is_business) WHERE is_business = true;

-- Composite index for contact lookup by workspace and phone
CREATE INDEX idx_contacts_workspace_phone ON contacts(workspace_id, phone_number);

-- GIN index for contact labels (JSONB array)
CREATE INDEX idx_contacts_labels ON contacts USING GIN(labels);

-- Conversations table indexes
CREATE INDEX idx_conversations_workspace_id ON conversations(workspace_id);
CREATE INDEX idx_conversations_contact_id ON conversations(contact_id);
CREATE INDEX idx_conversations_whatsapp_connection_id ON conversations(whatsapp_connection_id);
CREATE INDEX idx_conversations_last_message_at ON conversations(last_message_at) WHERE last_message_at IS NOT NULL;
CREATE INDEX idx_conversations_assigned_to ON conversations(assigned_to) WHERE assigned_to IS NOT NULL;
CREATE INDEX idx_conversations_created_at ON conversations(created_at);

-- Indexes for conversation filtering
CREATE INDEX idx_conversations_archived ON conversations(is_archived, workspace_id);
CREATE INDEX idx_conversations_pinned ON conversations(is_pinned, workspace_id) WHERE is_pinned = true;
CREATE INDEX idx_conversations_unread ON conversations(unread_count, workspace_id) WHERE unread_count > 0;

-- GIN index for conversation tags
CREATE INDEX idx_conversations_tags ON conversations USING GIN(tags);

-- Composite index for conversation lookup
CREATE INDEX idx_conversations_workspace_contact_connection ON conversations(workspace_id, contact_id, whatsapp_connection_id);

-- Messages table indexes
CREATE INDEX idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX idx_messages_direction ON messages(direction);
CREATE INDEX idx_messages_message_type ON messages(message_type);
CREATE INDEX idx_messages_whatsapp_message_id ON messages(whatsapp_message_id) WHERE whatsapp_message_id IS NOT NULL;
CREATE INDEX idx_messages_bitrix24_synced ON messages(bitrix24_synced);
CREATE INDEX idx_messages_bitrix24_activity_id ON messages(bitrix24_activity_id) WHERE bitrix24_activity_id IS NOT NULL;
CREATE INDEX idx_messages_status ON messages(status);
CREATE INDEX idx_messages_created_at ON messages(created_at);
CREATE INDEX idx_messages_delivered_at ON messages(delivered_at) WHERE delivered_at IS NOT NULL;
CREATE INDEX idx_messages_read_at ON messages(read_at) WHERE read_at IS NOT NULL;
CREATE INDEX idx_messages_quoted_message_id ON messages(quoted_message_id) WHERE quoted_message_id IS NOT NULL;

-- Composite indexes for message queries
CREATE INDEX idx_messages_conversation_created_at ON messages(conversation_id, created_at DESC);
CREATE INDEX idx_messages_conversation_direction ON messages(conversation_id, direction);
CREATE INDEX idx_messages_conversation_type ON messages(conversation_id, message_type);

-- Index for unsynced messages
CREATE INDEX idx_messages_unsynced ON messages(bitrix24_synced, created_at) WHERE bitrix24_synced = false;

-- GIN index for message metadata
CREATE INDEX idx_messages_metadata ON messages USING GIN(metadata);

-- Bitrix24 configs table indexes
CREATE INDEX idx_bitrix24_configs_workspace_id ON bitrix24_configs(workspace_id);
CREATE INDEX idx_bitrix24_configs_portal_url ON bitrix24_configs(portal_url);
CREATE INDEX idx_bitrix24_configs_active ON bitrix24_configs(is_active) WHERE is_active = true;
CREATE INDEX idx_bitrix24_configs_last_sync ON bitrix24_configs(last_sync) WHERE last_sync IS NOT NULL;
CREATE INDEX idx_bitrix24_configs_token_expires_at ON bitrix24_configs(token_expires_at) WHERE token_expires_at IS NOT NULL;

-- GIN indexes for JSONB fields
CREATE INDEX idx_bitrix24_configs_field_mappings ON bitrix24_configs USING GIN(field_mappings);
CREATE INDEX idx_bitrix24_configs_sync_settings ON bitrix24_configs USING GIN(sync_settings);

-- Webhook logs table indexes
CREATE INDEX idx_webhook_logs_workspace_id ON webhook_logs(workspace_id) WHERE workspace_id IS NOT NULL;
CREATE INDEX idx_webhook_logs_source ON webhook_logs(source);
CREATE INDEX idx_webhook_logs_event_type ON webhook_logs(event_type);
CREATE INDEX idx_webhook_logs_response_status ON webhook_logs(response_status) WHERE response_status IS NOT NULL;
CREATE INDEX idx_webhook_logs_created_at ON webhook_logs(created_at);

-- Index for error logs
CREATE INDEX idx_webhook_logs_errors ON webhook_logs(created_at, source) WHERE error_message IS NOT NULL;

-- Composite index for webhook log queries
CREATE INDEX idx_webhook_logs_workspace_source_created ON webhook_logs(workspace_id, source, created_at DESC) 
    WHERE workspace_id IS NOT NULL;

-- GIN indexes for webhook log JSONB fields
CREATE INDEX idx_webhook_logs_payload ON webhook_logs USING GIN(payload);
CREATE INDEX idx_webhook_logs_headers ON webhook_logs USING GIN(headers);

-- Automation rules table indexes
CREATE INDEX idx_automation_rules_workspace_id ON automation_rules(workspace_id);
CREATE INDEX idx_automation_rules_trigger_type ON automation_rules(trigger_type);
CREATE INDEX idx_automation_rules_active ON automation_rules(is_active) WHERE is_active = true;
CREATE INDEX idx_automation_rules_created_by ON automation_rules(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX idx_automation_rules_last_executed ON automation_rules(last_executed) WHERE last_executed IS NOT NULL;
CREATE INDEX idx_automation_rules_execution_count ON automation_rules(execution_count);

-- GIN indexes for automation rules JSONB fields
CREATE INDEX idx_automation_rules_trigger_conditions ON automation_rules USING GIN(trigger_conditions);
CREATE INDEX idx_automation_rules_actions ON automation_rules USING GIN(actions);

-- Sync history table indexes
CREATE INDEX idx_sync_history_workspace_id ON sync_history(workspace_id);
CREATE INDEX idx_sync_history_sync_type ON sync_history(sync_type);
CREATE INDEX idx_sync_history_entity_type ON sync_history(entity_type) WHERE entity_type IS NOT NULL;
CREATE INDEX idx_sync_history_entity_id ON sync_history(entity_id) WHERE entity_id IS NOT NULL;
CREATE INDEX idx_sync_history_direction ON sync_history(direction);
CREATE INDEX idx_sync_history_status ON sync_history(status);
CREATE INDEX idx_sync_history_started_at ON sync_history(started_at);
CREATE INDEX idx_sync_history_completed_at ON sync_history(completed_at) WHERE completed_at IS NOT NULL;

-- Composite indexes for sync history queries
CREATE INDEX idx_sync_history_workspace_status ON sync_history(workspace_id, status);
CREATE INDEX idx_sync_history_entity_status ON sync_history(entity_type, entity_id, status) 
    WHERE entity_type IS NOT NULL AND entity_id IS NOT NULL;

-- Index for failed sync operations
CREATE INDEX idx_sync_history_failed ON sync_history(workspace_id, started_at DESC) WHERE status = 'failed';

-- GIN index for sync history payload
CREATE INDEX idx_sync_history_payload ON sync_history USING GIN(payload);

-- Full-text search indexes
-- Index for searching contacts by name
CREATE INDEX idx_contacts_name_search ON contacts USING GIN(to_tsvector('english', COALESCE(name, '')));

-- Index for searching messages by content
CREATE INDEX idx_messages_content_search ON messages USING GIN(to_tsvector('english', COALESCE(content, '')));

-- Index for searching conversations by title
CREATE INDEX idx_conversations_title_search ON conversations USING GIN(to_tsvector('english', COALESCE(title, '')));

-- Partial indexes for better performance on filtered queries

-- Index for active users only
CREATE INDEX idx_users_active_email ON users(email) WHERE is_active = true;

-- Index for connected WhatsApp connections only
CREATE INDEX idx_whatsapp_connections_connected ON whatsapp_connections(workspace_id, phone_number) 
    WHERE status = 'connected';

-- Index for unread conversations only
CREATE INDEX idx_conversations_unread_workspace ON conversations(workspace_id, last_message_at DESC) 
    WHERE unread_count > 0 AND NOT is_archived;

-- Index for recent messages only (last 30 days)
CREATE INDEX idx_messages_recent ON messages(conversation_id, created_at DESC) 
    WHERE created_at > CURRENT_DATE - INTERVAL '30 days';

-- Index for pending sync operations
CREATE INDEX idx_sync_history_pending ON sync_history(workspace_id, started_at) 
    WHERE status IN ('pending', 'processing', 'retrying');

-- Performance monitoring views

-- Create a view for database statistics
CREATE OR REPLACE VIEW database_stats AS
SELECT 
    schemaname,
    tablename,
    attname,
    n_distinct,
    correlation
FROM pg_stats 
WHERE schemaname = 'public'
ORDER BY tablename, attname;

-- Create a view for index usage statistics
CREATE OR REPLACE VIEW index_usage_stats AS
SELECT 
    schemaname,
    tablename,
    indexname,
    idx_scan,
    idx_tup_read,
    idx_tup_fetch
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;

-- Function to analyze table and index statistics
CREATE OR REPLACE FUNCTION update_table_statistics()
RETURNS VOID AS $$
DECLARE
    table_name TEXT;
BEGIN
    FOR table_name IN 
        SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    LOOP
        EXECUTE 'ANALYZE ' || table_name;
    END LOOP;
END;
$$ LANGUAGE plpgsql;