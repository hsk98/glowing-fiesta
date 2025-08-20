-- Migration: 003_indexes_and_constraints.sql
-- Description: Add performance indexes and business logic constraints
-- Created: 2024-01-01
-- Version: 1.0.0

-- Begin migration
BEGIN;

-- Record migration start
INSERT INTO schema_migrations (version, description) 
VALUES ('003', 'Add performance indexes and business logic constraints')
ON CONFLICT (version) DO NOTHING;

-- Basic indexes for foreign keys and common queries
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_active ON users(is_active) WHERE is_active = true;

CREATE INDEX idx_workspaces_owner_id ON workspaces(owner_id);
CREATE INDEX idx_workspaces_active ON workspaces(is_active) WHERE is_active = true;

CREATE INDEX idx_workspace_users_user_id ON workspace_users(user_id);
CREATE INDEX idx_workspace_users_workspace_id ON workspace_users(workspace_id);

CREATE INDEX idx_whatsapp_connections_workspace_id ON whatsapp_connections(workspace_id);
CREATE INDEX idx_whatsapp_connections_status ON whatsapp_connections(status);

CREATE INDEX idx_contacts_workspace_id ON contacts(workspace_id);
CREATE INDEX idx_contacts_phone_number ON contacts(phone_number);
CREATE INDEX idx_contacts_workspace_phone ON contacts(workspace_id, phone_number);

CREATE INDEX idx_conversations_workspace_id ON conversations(workspace_id);
CREATE INDEX idx_conversations_contact_id ON conversations(contact_id);
CREATE INDEX idx_conversations_whatsapp_connection_id ON conversations(whatsapp_connection_id);
CREATE INDEX idx_conversations_last_message_at ON conversations(last_message_at) WHERE last_message_at IS NOT NULL;

CREATE INDEX idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX idx_messages_conversation_created_at ON messages(conversation_id, created_at DESC);
CREATE INDEX idx_messages_direction ON messages(direction);
CREATE INDEX idx_messages_bitrix24_synced ON messages(bitrix24_synced);

CREATE INDEX idx_bitrix24_configs_workspace_id ON bitrix24_configs(workspace_id);
CREATE INDEX idx_bitrix24_configs_active ON bitrix24_configs(is_active) WHERE is_active = true;

CREATE INDEX idx_webhook_logs_workspace_id ON webhook_logs(workspace_id) WHERE workspace_id IS NOT NULL;
CREATE INDEX idx_webhook_logs_source ON webhook_logs(source);
CREATE INDEX idx_webhook_logs_created_at ON webhook_logs(created_at);

CREATE INDEX idx_automation_rules_workspace_id ON automation_rules(workspace_id);
CREATE INDEX idx_automation_rules_active ON automation_rules(is_active) WHERE is_active = true;

CREATE INDEX idx_sync_history_workspace_id ON sync_history(workspace_id);
CREATE INDEX idx_sync_history_status ON sync_history(status);

-- Business logic constraints
ALTER TABLE conversations 
ADD CONSTRAINT conversations_contact_workspace_match 
CHECK (
    workspace_id = (SELECT workspace_id FROM contacts WHERE id = contact_id)
);

ALTER TABLE conversations 
ADD CONSTRAINT conversations_connection_workspace_match 
CHECK (
    workspace_id = (SELECT workspace_id FROM whatsapp_connections WHERE id = whatsapp_connection_id)
);

-- Function to ensure workspace owner is in workspace_users
CREATE OR REPLACE FUNCTION ensure_workspace_owner()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO workspace_users (workspace_id, user_id, role)
        VALUES (NEW.id, NEW.owner_id, 'owner')
        ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = 'owner';
    END IF;
    
    IF TG_OP = 'UPDATE' AND OLD.owner_id != NEW.owner_id THEN
        UPDATE workspace_users 
        SET role = 'admin' 
        WHERE workspace_id = NEW.id AND user_id = OLD.owner_id AND role = 'owner';
        
        INSERT INTO workspace_users (workspace_id, user_id, role)
        VALUES (NEW.id, NEW.owner_id, 'owner')
        ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = 'owner';
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ensure_workspace_owner_trigger
    AFTER INSERT OR UPDATE ON workspaces
    FOR EACH ROW EXECUTE FUNCTION ensure_workspace_owner();

-- Function to update conversation when new message is added
CREATE OR REPLACE FUNCTION update_conversation_last_message()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE conversations 
    SET 
        last_message_at = NEW.created_at,
        last_message_content = CASE 
            WHEN NEW.message_type = 'text' THEN NEW.content
            ELSE CONCAT(UPPER(NEW.message_type), ' message')
        END,
        unread_count = CASE 
            WHEN NEW.direction = 'inbound' THEN unread_count + 1
            ELSE unread_count
        END,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = NEW.conversation_id;
    
    UPDATE contacts 
    SET 
        last_interaction = NEW.created_at,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = (SELECT contact_id FROM conversations WHERE id = NEW.conversation_id);
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_conversation_last_message_trigger
    AFTER INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION update_conversation_last_message();

-- Commit migration
COMMIT;