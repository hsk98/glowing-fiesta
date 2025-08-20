-- Foreign Key Constraints and Additional Database Rules
-- WhatsApp-Bitrix24 Integration

-- Additional foreign key constraints (some are already defined in schema.sql)

-- Ensure workspace owner is also a workspace member
INSERT INTO workspace_users (workspace_id, user_id, role)
SELECT id, owner_id, 'owner'
FROM workspaces
WHERE NOT EXISTS (
    SELECT 1 FROM workspace_users 
    WHERE workspace_id = workspaces.id AND user_id = workspaces.owner_id
);

-- Additional business logic constraints

-- Ensure contact belongs to the same workspace as conversation
ALTER TABLE conversations 
ADD CONSTRAINT conversations_contact_workspace_match 
CHECK (
    workspace_id = (SELECT workspace_id FROM contacts WHERE id = contact_id)
);

-- Ensure whatsapp_connection belongs to the same workspace as conversation
ALTER TABLE conversations 
ADD CONSTRAINT conversations_connection_workspace_match 
CHECK (
    workspace_id = (SELECT workspace_id FROM whatsapp_connections WHERE id = whatsapp_connection_id)
);

-- Ensure message conversation belongs to the same workspace
ALTER TABLE messages 
ADD CONSTRAINT messages_conversation_workspace_match 
CHECK (
    (SELECT workspace_id FROM conversations WHERE id = conversation_id) IS NOT NULL
);

-- Ensure bitrix24_config belongs to workspace
ALTER TABLE bitrix24_configs 
ADD CONSTRAINT bitrix24_configs_workspace_exists 
CHECK (
    workspace_id IN (SELECT id FROM workspaces)
);

-- Ensure automation rules belong to workspace
ALTER TABLE automation_rules 
ADD CONSTRAINT automation_rules_workspace_exists 
CHECK (
    workspace_id IN (SELECT id FROM workspaces)
);

-- Ensure webhook logs workspace reference is valid (if not null)
ALTER TABLE webhook_logs 
ADD CONSTRAINT webhook_logs_workspace_exists 
CHECK (
    workspace_id IS NULL OR workspace_id IN (SELECT id FROM workspaces)
);

-- Ensure sync history belongs to workspace
ALTER TABLE sync_history 
ADD CONSTRAINT sync_history_workspace_exists 
CHECK (
    workspace_id IN (SELECT id FROM workspaces)
);

-- Business logic constraints

-- Ensure owner cannot be removed from workspace
CREATE OR REPLACE FUNCTION prevent_owner_removal()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.role = 'owner' AND (TG_OP = 'DELETE' OR NEW.role != 'owner') THEN
        -- Check if there are other owners
        IF NOT EXISTS (
            SELECT 1 FROM workspace_users 
            WHERE workspace_id = OLD.workspace_id 
            AND role = 'owner' 
            AND user_id != OLD.user_id
        ) THEN
            RAISE EXCEPTION 'Cannot remove the last owner of a workspace';
        END IF;
    END IF;
    
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER prevent_owner_removal_trigger
    BEFORE UPDATE OR DELETE ON workspace_users
    FOR EACH ROW EXECUTE FUNCTION prevent_owner_removal();

-- Ensure workspace has at least one owner
CREATE OR REPLACE FUNCTION ensure_workspace_owner()
RETURNS TRIGGER AS $$
BEGIN
    -- When inserting a new workspace, ensure owner is added to workspace_users
    IF TG_OP = 'INSERT' THEN
        INSERT INTO workspace_users (workspace_id, user_id, role)
        VALUES (NEW.id, NEW.owner_id, 'owner')
        ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = 'owner';
    END IF;
    
    -- When updating workspace owner, update workspace_users
    IF TG_OP = 'UPDATE' AND OLD.owner_id != NEW.owner_id THEN
        -- Remove old owner role (if they exist)
        UPDATE workspace_users 
        SET role = 'admin' 
        WHERE workspace_id = NEW.id AND user_id = OLD.owner_id AND role = 'owner';
        
        -- Add new owner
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

-- Update conversation last_message_at when new message is added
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
    
    -- Update contact last_interaction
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

-- Update WhatsApp connection last_seen when message is sent
CREATE OR REPLACE FUNCTION update_connection_last_seen()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.direction = 'outbound' THEN
        UPDATE whatsapp_connections 
        SET 
            last_seen = NEW.created_at,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = (SELECT whatsapp_connection_id FROM conversations WHERE id = NEW.conversation_id);
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_connection_last_seen_trigger
    AFTER INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION update_connection_last_seen();

-- Validate phone number format function
CREATE OR REPLACE FUNCTION validate_phone_number(phone VARCHAR(20))
RETURNS BOOLEAN AS $$
BEGIN
    RETURN phone ~ '^\+[1-9]\d{1,14}$';
END;
$$ LANGUAGE plpgsql;

-- Function to mark conversation as read
CREATE OR REPLACE FUNCTION mark_conversation_read(conv_id UUID, user_id UUID)
RETURNS VOID AS $$
BEGIN
    -- Check if user has access to the conversation's workspace
    IF NOT EXISTS (
        SELECT 1 FROM conversations c
        JOIN workspace_users wu ON c.workspace_id = wu.workspace_id
        WHERE c.id = conv_id AND wu.user_id = mark_conversation_read.user_id
    ) THEN
        RAISE EXCEPTION 'User does not have access to this conversation';
    END IF;
    
    -- Reset unread count
    UPDATE conversations 
    SET unread_count = 0, updated_at = CURRENT_TIMESTAMP
    WHERE id = conv_id;
    
    -- Mark all inbound messages as read
    UPDATE messages 
    SET read_at = CURRENT_TIMESTAMP
    WHERE conversation_id = conv_id 
    AND direction = 'inbound' 
    AND read_at IS NULL;
END;
$$ LANGUAGE plpgsql;

-- Function to archive/unarchive conversation
CREATE OR REPLACE FUNCTION set_conversation_archived(conv_id UUID, archived BOOLEAN, user_id UUID)
RETURNS VOID AS $$
BEGIN
    -- Check if user has access to the conversation's workspace
    IF NOT EXISTS (
        SELECT 1 FROM conversations c
        JOIN workspace_users wu ON c.workspace_id = wu.workspace_id
        WHERE c.id = conv_id AND wu.user_id = set_conversation_archived.user_id
        AND wu.role IN ('owner', 'admin', 'member')
    ) THEN
        RAISE EXCEPTION 'User does not have permission to modify this conversation';
    END IF;
    
    UPDATE conversations 
    SET is_archived = archived, updated_at = CURRENT_TIMESTAMP
    WHERE id = conv_id;
END;
$$ LANGUAGE plpgsql;

-- Function to get workspace statistics
CREATE OR REPLACE FUNCTION get_workspace_stats(ws_id UUID)
RETURNS TABLE (
    total_contacts INTEGER,
    total_conversations INTEGER,
    active_connections INTEGER,
    messages_today INTEGER,
    unread_conversations INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        (SELECT COUNT(*)::INTEGER FROM contacts WHERE workspace_id = ws_id),
        (SELECT COUNT(*)::INTEGER FROM conversations WHERE workspace_id = ws_id AND NOT is_archived),
        (SELECT COUNT(*)::INTEGER FROM whatsapp_connections WHERE workspace_id = ws_id AND status = 'connected'),
        (SELECT COUNT(*)::INTEGER FROM messages m 
         JOIN conversations c ON m.conversation_id = c.id 
         WHERE c.workspace_id = ws_id AND m.created_at >= CURRENT_DATE),
        (SELECT COUNT(*)::INTEGER FROM conversations WHERE workspace_id = ws_id AND unread_count > 0 AND NOT is_archived);
END;
$$ LANGUAGE plpgsql;