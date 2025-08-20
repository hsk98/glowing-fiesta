-- Database Utility Functions and Triggers
-- WhatsApp-Bitrix24 Integration

-- ===========================================
-- UTILITY FUNCTIONS
-- ===========================================

-- Function to validate phone number format
CREATE OR REPLACE FUNCTION validate_phone_number(phone VARCHAR(20))
RETURNS BOOLEAN AS $$
BEGIN
    -- E.164 format: +[country code][number] (max 15 digits total)
    RETURN phone ~ '^\+[1-9]\d{1,14}$';
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to normalize phone number
CREATE OR REPLACE FUNCTION normalize_phone_number(phone VARCHAR(20))
RETURNS VARCHAR(20) AS $$
BEGIN
    -- Remove all non-digit characters except leading +
    phone := regexp_replace(phone, '[^\d+]', '', 'g');
    
    -- Ensure it starts with +
    IF NOT phone ~ '^\+' THEN
        phone := '+' || phone;
    END IF;
    
    RETURN phone;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to check if user has access to workspace
CREATE OR REPLACE FUNCTION user_has_workspace_access(user_id UUID, workspace_id UUID, required_role user_role DEFAULT 'viewer')
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM workspace_users wu
        WHERE wu.user_id = user_has_workspace_access.user_id 
        AND wu.workspace_id = user_has_workspace_access.workspace_id
        AND (
            CASE required_role
                WHEN 'owner' THEN wu.role = 'owner'
                WHEN 'admin' THEN wu.role IN ('owner', 'admin')
                WHEN 'member' THEN wu.role IN ('owner', 'admin', 'member')
                ELSE TRUE -- 'viewer' and any other role
            END
        )
    );
END;
$$ LANGUAGE plpgsql STABLE;

-- Function to get workspace statistics
CREATE OR REPLACE FUNCTION get_workspace_stats(ws_id UUID)
RETURNS TABLE (
    total_contacts INTEGER,
    total_conversations INTEGER,
    active_connections INTEGER,
    messages_today INTEGER,
    unread_conversations INTEGER,
    pending_syncs INTEGER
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
        (SELECT COUNT(*)::INTEGER FROM conversations WHERE workspace_id = ws_id AND unread_count > 0 AND NOT is_archived),
        (SELECT COUNT(*)::INTEGER FROM sync_history WHERE workspace_id = ws_id AND status IN ('pending', 'processing', 'retrying'));
END;
$$ LANGUAGE plpgsql STABLE;

-- Function to mark conversation as read
CREATE OR REPLACE FUNCTION mark_conversation_read(conv_id UUID, user_id UUID)
RETURNS VOID AS $$
DECLARE
    workspace_id UUID;
BEGIN
    -- Get workspace_id and check access
    SELECT c.workspace_id INTO workspace_id
    FROM conversations c
    WHERE c.id = conv_id;
    
    IF workspace_id IS NULL THEN
        RAISE EXCEPTION 'Conversation not found';
    END IF;
    
    IF NOT user_has_workspace_access(user_id, workspace_id, 'viewer') THEN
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
DECLARE
    workspace_id UUID;
BEGIN
    -- Get workspace_id and check access
    SELECT c.workspace_id INTO workspace_id
    FROM conversations c
    WHERE c.id = conv_id;
    
    IF workspace_id IS NULL THEN
        RAISE EXCEPTION 'Conversation not found';
    END IF;
    
    IF NOT user_has_workspace_access(user_id, workspace_id, 'member') THEN
        RAISE EXCEPTION 'User does not have permission to modify this conversation';
    END IF;
    
    UPDATE conversations 
    SET is_archived = archived, updated_at = CURRENT_TIMESTAMP
    WHERE id = conv_id;
END;
$$ LANGUAGE plpgsql;

-- Function to assign conversation to user
CREATE OR REPLACE FUNCTION assign_conversation(conv_id UUID, assignee_user_id UUID, assigner_user_id UUID)
RETURNS VOID AS $$
DECLARE
    workspace_id UUID;
BEGIN
    -- Get workspace_id and check access
    SELECT c.workspace_id INTO workspace_id
    FROM conversations c
    WHERE c.id = conv_id;
    
    IF workspace_id IS NULL THEN
        RAISE EXCEPTION 'Conversation not found';
    END IF;
    
    -- Check if assigner has permission
    IF NOT user_has_workspace_access(assigner_user_id, workspace_id, 'member') THEN
        RAISE EXCEPTION 'User does not have permission to assign conversations';
    END IF;
    
    -- Check if assignee has access to workspace
    IF assignee_user_id IS NOT NULL AND NOT user_has_workspace_access(assignee_user_id, workspace_id, 'viewer') THEN
        RAISE EXCEPTION 'Assignee does not have access to this workspace';
    END IF;
    
    UPDATE conversations 
    SET assigned_to = assignee_user_id, updated_at = CURRENT_TIMESTAMP
    WHERE id = conv_id;
END;
$$ LANGUAGE plpgsql;

-- Function to create or get contact by phone number
CREATE OR REPLACE FUNCTION get_or_create_contact(
    ws_id UUID, 
    phone VARCHAR(20), 
    contact_name VARCHAR(255) DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    contact_id UUID;
    normalized_phone VARCHAR(20);
BEGIN
    normalized_phone := normalize_phone_number(phone);
    
    -- Try to find existing contact
    SELECT id INTO contact_id
    FROM contacts
    WHERE workspace_id = ws_id AND phone_number = normalized_phone;
    
    -- If not found, create new contact
    IF contact_id IS NULL THEN
        INSERT INTO contacts (workspace_id, phone_number, name)
        VALUES (ws_id, normalized_phone, contact_name)
        RETURNING id INTO contact_id;
    ELSE
        -- Update name if provided and current name is null
        IF contact_name IS NOT NULL THEN
            UPDATE contacts 
            SET name = COALESCE(contacts.name, contact_name), updated_at = CURRENT_TIMESTAMP
            WHERE id = contact_id;
        END IF;
    END IF;
    
    RETURN contact_id;
END;
$$ LANGUAGE plpgsql;

-- Function to create or get conversation
CREATE OR REPLACE FUNCTION get_or_create_conversation(
    ws_id UUID,
    contact_id UUID,
    connection_id UUID
)
RETURNS UUID AS $$
DECLARE
    conversation_id UUID;
BEGIN
    -- Try to find existing conversation
    SELECT id INTO conversation_id
    FROM conversations
    WHERE workspace_id = ws_id 
    AND contact_id = get_or_create_conversation.contact_id 
    AND whatsapp_connection_id = connection_id;
    
    -- If not found, create new conversation
    IF conversation_id IS NULL THEN
        INSERT INTO conversations (workspace_id, contact_id, whatsapp_connection_id)
        VALUES (ws_id, contact_id, connection_id)
        RETURNING id INTO conversation_id;
    END IF;
    
    RETURN conversation_id;
END;
$$ LANGUAGE plpgsql;

-- Function to search conversations with filters
CREATE OR REPLACE FUNCTION search_conversations(
    ws_id UUID,
    search_query TEXT DEFAULT NULL,
    is_unread BOOLEAN DEFAULT NULL,
    is_archived BOOLEAN DEFAULT NULL,
    assigned_to_user UUID DEFAULT NULL,
    limit_count INTEGER DEFAULT 50,
    offset_count INTEGER DEFAULT 0
)
RETURNS TABLE (
    conversation_id UUID,
    contact_name VARCHAR(255),
    contact_phone VARCHAR(20),
    last_message_content TEXT,
    last_message_at TIMESTAMP WITH TIME ZONE,
    unread_count INTEGER,
    is_archived BOOLEAN,
    assigned_to UUID
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        c.id,
        ct.name,
        ct.phone_number,
        c.last_message_content,
        c.last_message_at,
        c.unread_count,
        c.is_archived,
        c.assigned_to
    FROM conversations c
    JOIN contacts ct ON c.contact_id = ct.id
    WHERE c.workspace_id = ws_id
    AND (is_unread IS NULL OR (is_unread = TRUE AND c.unread_count > 0) OR (is_unread = FALSE AND c.unread_count = 0))
    AND (is_archived IS NULL OR c.is_archived = search_conversations.is_archived)
    AND (assigned_to_user IS NULL OR c.assigned_to = assigned_to_user)
    AND (search_query IS NULL OR 
         ct.name ILIKE '%' || search_query || '%' OR 
         ct.phone_number ILIKE '%' || search_query || '%' OR
         c.last_message_content ILIKE '%' || search_query || '%')
    ORDER BY c.last_message_at DESC NULLS LAST
    LIMIT limit_count OFFSET offset_count;
END;
$$ LANGUAGE plpgsql STABLE;

-- Function to get message history for a conversation
CREATE OR REPLACE FUNCTION get_conversation_messages(
    conv_id UUID,
    user_id UUID,
    limit_count INTEGER DEFAULT 50,
    offset_count INTEGER DEFAULT 0
)
RETURNS TABLE (
    message_id UUID,
    content TEXT,
    direction message_direction,
    message_type message_type,
    media_url TEXT,
    status VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE,
    read_at TIMESTAMP WITH TIME ZONE
) AS $$
DECLARE
    workspace_id UUID;
BEGIN
    -- Get workspace_id and check access
    SELECT c.workspace_id INTO workspace_id
    FROM conversations c
    WHERE c.id = conv_id;
    
    IF workspace_id IS NULL THEN
        RAISE EXCEPTION 'Conversation not found';
    END IF;
    
    IF NOT user_has_workspace_access(user_id, workspace_id, 'viewer') THEN
        RAISE EXCEPTION 'User does not have access to this conversation';
    END IF;
    
    RETURN QUERY
    SELECT 
        m.id,
        m.content,
        m.direction,
        m.message_type,
        m.media_url,
        m.status,
        m.created_at,
        m.read_at
    FROM messages m
    WHERE m.conversation_id = conv_id
    ORDER BY m.created_at DESC
    LIMIT limit_count OFFSET offset_count;
END;
$$ LANGUAGE plpgsql STABLE;

-- Function to clean old webhook logs
CREATE OR REPLACE FUNCTION cleanup_old_webhook_logs(days_to_keep INTEGER DEFAULT 30)
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM webhook_logs 
    WHERE created_at < CURRENT_DATE - INTERVAL '1 day' * days_to_keep;
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Function to cleanup old sync history
CREATE OR REPLACE FUNCTION cleanup_old_sync_history(days_to_keep INTEGER DEFAULT 90)
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM sync_history 
    WHERE started_at < CURRENT_DATE - INTERVAL '1 day' * days_to_keep
    AND status IN ('completed', 'failed');
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- ===========================================
-- TRIGGER FUNCTIONS
-- ===========================================

-- Updated trigger function for conversation updates when messages are added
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

-- Trigger function to update WhatsApp connection last_seen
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

-- Trigger function to prevent owner removal without replacement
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
            RAISE EXCEPTION 'Cannot remove the last owner of a workspace. Assign another owner first.';
        END IF;
    END IF;
    
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Trigger function to ensure workspace owner is in workspace_users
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
        -- Change old owner to admin (if they exist in workspace_users)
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

-- Trigger function to update workspace_users last_activity
CREATE OR REPLACE FUNCTION update_user_activity()
RETURNS TRIGGER AS $$
BEGIN
    -- Update last_activity when user performs actions
    UPDATE workspace_users 
    SET last_activity = CURRENT_TIMESTAMP
    WHERE user_id = NEW.created_by AND workspace_id = NEW.workspace_id;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger function to validate phone numbers before insert/update
CREATE OR REPLACE FUNCTION validate_phone_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NOT validate_phone_number(NEW.phone_number) THEN
        RAISE EXCEPTION 'Invalid phone number format: %. Must be in E.164 format (+[country code][number])', NEW.phone_number;
    END IF;
    
    -- Normalize the phone number
    NEW.phone_number := normalize_phone_number(NEW.phone_number);
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ===========================================
-- CREATE TRIGGERS
-- ===========================================

-- Drop existing triggers if they exist
DROP TRIGGER IF EXISTS update_conversation_last_message_trigger ON messages;
DROP TRIGGER IF EXISTS update_connection_last_seen_trigger ON messages;
DROP TRIGGER IF EXISTS prevent_owner_removal_trigger ON workspace_users;
DROP TRIGGER IF EXISTS ensure_workspace_owner_trigger ON workspaces;
DROP TRIGGER IF EXISTS validate_contact_phone_trigger ON contacts;
DROP TRIGGER IF EXISTS validate_whatsapp_connection_phone_trigger ON whatsapp_connections;

-- Create triggers
CREATE TRIGGER update_conversation_last_message_trigger
    AFTER INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION update_conversation_last_message();

CREATE TRIGGER update_connection_last_seen_trigger
    AFTER INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION update_connection_last_seen();

CREATE TRIGGER prevent_owner_removal_trigger
    BEFORE UPDATE OR DELETE ON workspace_users
    FOR EACH ROW EXECUTE FUNCTION prevent_owner_removal();

CREATE TRIGGER ensure_workspace_owner_trigger
    AFTER INSERT OR UPDATE ON workspaces
    FOR EACH ROW EXECUTE FUNCTION ensure_workspace_owner();

CREATE TRIGGER validate_contact_phone_trigger
    BEFORE INSERT OR UPDATE ON contacts
    FOR EACH ROW EXECUTE FUNCTION validate_phone_trigger();

CREATE TRIGGER validate_whatsapp_connection_phone_trigger
    BEFORE INSERT OR UPDATE ON whatsapp_connections
    FOR EACH ROW EXECUTE FUNCTION validate_phone_trigger();

-- ===========================================
-- VIEWS FOR COMMON QUERIES
-- ===========================================

-- View for conversation list with contact details
CREATE OR REPLACE VIEW conversation_list AS
SELECT 
    c.id,
    c.workspace_id,
    c.title,
    c.is_archived,
    c.is_pinned,
    c.unread_count,
    c.last_message_content,
    c.last_message_at,
    c.assigned_to,
    c.created_at,
    c.updated_at,
    ct.name as contact_name,
    ct.phone_number as contact_phone,
    ct.profile_picture_url as contact_avatar,
    wc.display_name as connection_name,
    wc.phone_number as connection_phone,
    u.first_name || ' ' || u.last_name as assigned_to_name
FROM conversations c
JOIN contacts ct ON c.contact_id = ct.id
JOIN whatsapp_connections wc ON c.whatsapp_connection_id = wc.id
LEFT JOIN users u ON c.assigned_to = u.id;

-- View for workspace activity summary
CREATE OR REPLACE VIEW workspace_activity AS
SELECT 
    w.id as workspace_id,
    w.name as workspace_name,
    COUNT(DISTINCT ct.id) as total_contacts,
    COUNT(DISTINCT c.id) as total_conversations,
    COUNT(DISTINCT wc.id) as total_connections,
    COUNT(DISTINCT CASE WHEN c.unread_count > 0 THEN c.id END) as unread_conversations,
    COUNT(DISTINCT CASE WHEN m.created_at >= CURRENT_DATE THEN m.id END) as messages_today,
    MAX(m.created_at) as last_message_at
FROM workspaces w
LEFT JOIN contacts ct ON w.id = ct.workspace_id
LEFT JOIN conversations c ON w.id = c.workspace_id AND NOT c.is_archived
LEFT JOIN whatsapp_connections wc ON w.id = wc.workspace_id
LEFT JOIN messages m ON c.id = m.conversation_id
GROUP BY w.id, w.name;

-- View for message statistics
CREATE OR REPLACE VIEW message_stats AS
SELECT 
    c.workspace_id,
    DATE_TRUNC('day', m.created_at) as message_date,
    COUNT(*) as total_messages,
    COUNT(CASE WHEN m.direction = 'inbound' THEN 1 END) as inbound_messages,
    COUNT(CASE WHEN m.direction = 'outbound' THEN 1 END) as outbound_messages,
    COUNT(CASE WHEN m.message_type != 'text' THEN 1 END) as media_messages
FROM messages m
JOIN conversations c ON m.conversation_id = c.id
WHERE m.created_at >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY c.workspace_id, DATE_TRUNC('day', m.created_at)
ORDER BY message_date DESC;