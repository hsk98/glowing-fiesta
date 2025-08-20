-- Development Seed Data for WhatsApp-Bitrix24 Integration
-- This file contains sample data for development and testing

-- Clear existing data (for development only)
-- TRUNCATE TABLE messages, conversations, contacts, whatsapp_connections, 
--          bitrix24_configs, automation_rules, webhook_logs, sync_history, 
--          workspace_users, workspaces, users CASCADE;

-- Insert sample users
INSERT INTO users (id, email, password_hash, first_name, last_name, is_active, email_verified) VALUES
('550e8400-e29b-41d4-a716-446655440000', 'admin@example.com', '$2a$10$CwTycUXWue0Thq9StjUMUr82F8Y9h2hKZCY0J.2q6D7.4Y7y7.DZG', 'Admin', 'User', true, true),
('550e8400-e29b-41d4-a716-446655440001', 'john@company.com', '$2a$10$CwTycUXWue0Thq9StjUMUr82F8Y9h2hKZCY0J.2q6D7.4Y7y7.DZG', 'John', 'Smith', true, true),
('550e8400-e29b-41d4-a716-446655440002', 'sarah@company.com', '$2a$10$CwTycUXWue0Thq9StjUMUr82F8Y9h2hKZCY0J.2q6D7.4Y7y7.DZG', 'Sarah', 'Johnson', true, true),
('550e8400-e29b-41d4-a716-446655440003', 'mike@company.com', '$2a$10$CwTycUXWue0Thq9StjUMUr82F8Y9h2hKZCY0J.2q6D7.4Y7y7.DZG', 'Mike', 'Davis', true, false),
('550e8400-e29b-41d4-a716-446655440004', 'demo@example.com', '$2a$10$CwTycUXWue0Thq9StjUMUr82F8Y9h2hKZCY0J.2q6D7.4Y7y7.DZG', 'Demo', 'User', true, true);

-- Insert sample workspaces
INSERT INTO workspaces (id, name, owner_id, bitrix24_domain, description, timezone) VALUES
('660e8400-e29b-41d4-a716-446655440000', 'Acme Corp', '550e8400-e29b-41d4-a716-446655440000', 'acmecorp.bitrix24.com', 'Main company workspace', 'America/New_York'),
('660e8400-e29b-41d4-a716-446655440001', 'Sales Team', '550e8400-e29b-41d4-a716-446655440001', 'acmecorp.bitrix24.com', 'Sales department workspace', 'America/New_York'),
('660e8400-e29b-41d4-a716-446655440002', 'Support Team', '550e8400-e29b-41d4-a716-446655440002', 'acmecorp.bitrix24.com', 'Customer support workspace', 'America/New_York'),
('660e8400-e29b-41d4-a716-446655440003', 'Demo Workspace', '550e8400-e29b-41d4-a716-446655440004', NULL, 'Demonstration workspace', 'UTC');

-- Insert workspace users (relationships)
INSERT INTO workspace_users (workspace_id, user_id, role, invited_by) VALUES
-- Acme Corp workspace
('660e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440000', 'owner', NULL),
('660e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440001', 'admin', '550e8400-e29b-41d4-a716-446655440000'),
('660e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440002', 'member', '550e8400-e29b-41d4-a716-446655440000'),
('660e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440003', 'viewer', '550e8400-e29b-41d4-a716-446655440001'),

-- Sales Team workspace
('660e8400-e29b-41d4-a716-446655440001', '550e8400-e29b-41d4-a716-446655440001', 'owner', NULL),
('660e8400-e29b-41d4-a716-446655440001', '550e8400-e29b-41d4-a716-446655440003', 'member', '550e8400-e29b-41d4-a716-446655440001'),

-- Support Team workspace
('660e8400-e29b-41d4-a716-446655440002', '550e8400-e29b-41d4-a716-446655440002', 'owner', NULL),
('660e8400-e29b-41d4-a716-446655440002', '550e8400-e29b-41d4-a716-446655440003', 'member', '550e8400-e29b-41d4-a716-446655440002'),

-- Demo workspace
('660e8400-e29b-41d4-a716-446655440003', '550e8400-e29b-41d4-a716-446655440004', 'owner', NULL);

-- Insert WhatsApp connections
INSERT INTO whatsapp_connections (id, workspace_id, phone_number, connection_type, status, evolution_instance_id, display_name) VALUES
('770e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', '+15551234567', 'evolution_api', 'connected', 'acme_main', 'Acme Corp Main'),
('770e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440001', '+15551234568', 'evolution_api', 'connected', 'acme_sales', 'Acme Sales'),
('770e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440002', '+15551234569', 'evolution_api', 'connected', 'acme_support', 'Acme Support'),
('770e8400-e29b-41d4-a716-446655440003', '660e8400-e29b-41d4-a716-446655440003', '+15551234570', 'evolution_api', 'disconnected', 'demo_instance', 'Demo Connection');

-- Insert Bitrix24 configurations
INSERT INTO bitrix24_configs (id, workspace_id, portal_url, access_token, client_id, is_active, field_mappings, sync_settings) VALUES
('880e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', 'https://acmecorp.bitrix24.com', 'sample_access_token_123', 'sample_client_id', true, 
 '{"contact_name": "NAME", "contact_phone": "PHONE", "contact_email": "EMAIL"}',
 '{"auto_create_contacts": true, "auto_create_leads": true, "sync_messages": false}'),
('880e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440001', 'https://acmecorp.bitrix24.com', 'sample_access_token_456', 'sample_client_id', true,
 '{"contact_name": "NAME", "contact_phone": "PHONE"}',
 '{"auto_create_contacts": true, "auto_create_leads": true, "sync_messages": true}'),
('880e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440002', 'https://acmecorp.bitrix24.com', 'sample_access_token_789', 'sample_client_id', true,
 '{"contact_name": "NAME", "contact_phone": "PHONE"}',
 '{"auto_create_contacts": false, "auto_create_leads": false, "sync_messages": true}');

-- Insert sample contacts
INSERT INTO contacts (id, workspace_id, phone_number, name, bitrix24_contact_id, is_business, labels) VALUES
('990e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', '+15559876543', 'Customer One', 'CONTACT_123', false, '["customer", "vip"]'),
('990e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440000', '+15559876544', 'Business Partner Ltd', 'CONTACT_124', true, '["partner", "business"]'),
('990e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440000', '+15559876545', 'John Customer', 'CONTACT_125', false, '["customer"]'),
('990e8400-e29b-41d4-a716-446655440003', '660e8400-e29b-41d4-a716-446655440001', '+15559876546', 'Prospect Alpha', 'CONTACT_126', false, '["prospect", "hot"]'),
('990e8400-e29b-41d4-a716-446655440004', '660e8400-e29b-41d4-a716-446655440001', '+15559876547', 'Lead Beta', NULL, false, '["lead"]'),
('990e8400-e29b-41d4-a716-446655440005', '660e8400-e29b-41d4-a716-446655440002', '+15559876548', 'Support User', 'CONTACT_127', false, '["support", "priority"]'),
('990e8400-e29b-41d4-a716-446655440006', '660e8400-e29b-41d4-a716-446655440003', '+15559876549', 'Demo Contact', NULL, false, '["demo"]');

-- Insert sample conversations
INSERT INTO conversations (id, workspace_id, contact_id, whatsapp_connection_id, title, unread_count, assigned_to, last_message_at) VALUES
('aa0e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', '990e8400-e29b-41d4-a716-446655440000', '770e8400-e29b-41d4-a716-446655440000', 'Customer One Inquiry', 2, '550e8400-e29b-41d4-a716-446655440001', NOW() - INTERVAL '2 hours'),
('aa0e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440000', '990e8400-e29b-41d4-a716-446655440001', '770e8400-e29b-41d4-a716-446655440000', 'Partnership Discussion', 0, '550e8400-e29b-41d4-a716-446655440000', NOW() - INTERVAL '1 day'),
('aa0e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440000', '990e8400-e29b-41d4-a716-446655440002', '770e8400-e29b-41d4-a716-446655440000', 'General Questions', 1, NULL, NOW() - INTERVAL '30 minutes'),
('aa0e8400-e29b-41d4-a716-446655440003', '660e8400-e29b-41d4-a716-446655440001', '990e8400-e29b-41d4-a716-446655440003', '770e8400-e29b-41d4-a716-446655440001', 'Sales Inquiry', 3, '550e8400-e29b-41d4-a716-446655440001', NOW() - INTERVAL '45 minutes'),
('aa0e8400-e29b-41d4-a716-446655440004', '660e8400-e29b-41d4-a716-446655440001', '990e8400-e29b-41d4-a716-446655440004', '770e8400-e29b-41d4-a716-446655440001', 'New Lead', 1, NULL, NOW() - INTERVAL '3 hours'),
('aa0e8400-e29b-41d4-a716-446655440005', '660e8400-e29b-41d4-a716-446655440002', '990e8400-e29b-41d4-a716-446655440005', '770e8400-e29b-41d4-a716-446655440002', 'Support Request', 0, '550e8400-e29b-41d4-a716-446655440002', NOW() - INTERVAL '6 hours'),
('aa0e8400-e29b-41d4-a716-446655440006', '660e8400-e29b-41d4-a716-446655440003', '990e8400-e29b-41d4-a716-446655440006', '770e8400-e29b-41d4-a716-446655440003', 'Demo Chat', 0, '550e8400-e29b-41d4-a716-446655440004', NOW() - INTERVAL '1 hour');

-- Insert sample messages
INSERT INTO messages (id, conversation_id, content, direction, message_type, whatsapp_message_id, status, bitrix24_synced, created_at) VALUES
-- Customer One conversation
('bb0e8400-e29b-41d4-a716-446655440000', 'aa0e8400-e29b-41d4-a716-446655440000', 'Hello, I have a question about your product pricing', 'inbound', 'text', 'wamid_001', 'delivered', true, NOW() - INTERVAL '2 hours 15 minutes'),
('bb0e8400-e29b-41d4-a716-446655440001', 'aa0e8400-e29b-41d4-a716-446655440000', 'Hi! I''d be happy to help you with pricing information. What specific product are you interested in?', 'outbound', 'text', 'wamid_002', 'read', false, NOW() - INTERVAL '2 hours 10 minutes'),
('bb0e8400-e29b-41d4-a716-446655440002', 'aa0e8400-e29b-41d4-a716-446655440000', 'I''m looking at your premium subscription plan', 'inbound', 'text', 'wamid_003', 'delivered', false, NOW() - INTERVAL '2 hours 5 minutes'),
('bb0e8400-e29b-41d4-a716-446655440003', 'aa0e8400-e29b-41d4-a716-446655440000', 'Can you provide more details about enterprise features?', 'inbound', 'text', 'wamid_004', 'delivered', false, NOW() - INTERVAL '2 hours'),

-- Partnership Discussion
('bb0e8400-e29b-41d4-a716-446655440004', 'aa0e8400-e29b-41d4-a716-446655440001', 'Good morning! We would like to discuss a potential partnership opportunity.', 'inbound', 'text', 'wamid_005', 'read', true, NOW() - INTERVAL '1 day 2 hours'),
('bb0e8400-e29b-41d4-a716-446655440005', 'aa0e8400-e29b-41d4-a716-446655440001', 'Thank you for reaching out. I''ll connect you with our partnerships team. Let me schedule a call for next week.', 'outbound', 'text', 'wamid_006', 'read', true, NOW() - INTERVAL '1 day'),

-- General Questions
('bb0e8400-e29b-41d4-a716-446655440006', 'aa0e8400-e29b-41d4-a716-446655440002', 'Do you offer technical support for your products?', 'inbound', 'text', 'wamid_007', 'delivered', false, NOW() - INTERVAL '30 minutes'),

-- Sales Inquiry
('bb0e8400-e29b-41d4-a716-446655440007', 'aa0e8400-e29b-41d4-a716-446655440003', 'Hi, I''m interested in your services for my startup', 'inbound', 'text', 'wamid_008', 'delivered', false, NOW() - INTERVAL '1 hour'),
('bb0e8400-e29b-41d4-a716-446655440008', 'aa0e8400-e29b-41d4-a716-446655440003', 'We have special packages for startups. What''s your team size?', 'outbound', 'text', 'wamid_009', 'delivered', false, NOW() - INTERVAL '55 minutes'),
('bb0e8400-e29b-41d4-a716-446655440009', 'aa0e8400-e29b-41d4-a716-446655440003', 'We''re a team of 15 people', 'inbound', 'text', 'wamid_010', 'delivered', false, NOW() - INTERVAL '50 minutes'),
('bb0e8400-e29b-41d4-a716-446655440010', 'aa0e8400-e29b-41d4-a716-446655440003', 'Perfect! I can offer you a 20% discount for the first year', 'outbound', 'text', 'wamid_011', 'delivered', false, NOW() - INTERVAL '45 minutes'),

-- Support Request
('bb0e8400-e29b-41d4-a716-446655440011', 'aa0e8400-e29b-41d4-a716-446655440005', 'I''m having trouble with the integration setup', 'inbound', 'text', 'wamid_012', 'read', true, NOW() - INTERVAL '8 hours'),
('bb0e8400-e29b-41d4-a716-446655440012', 'aa0e8400-e29b-41d4-a716-446655440005', 'I''ve created a support ticket for you. Reference number: SUP-001. Our team will contact you within 2 hours.', 'outbound', 'text', 'wamid_013', 'read', true, NOW() - INTERVAL '6 hours'),

-- Demo Chat
('bb0e8400-e29b-41d4-a716-446655440013', 'aa0e8400-e29b-41d4-a716-446655440006', 'Welcome to our demo! Feel free to explore all features.', 'outbound', 'text', 'wamid_014', 'read', false, NOW() - INTERVAL '1 hour');

-- Insert sample automation rules
INSERT INTO automation_rules (id, workspace_id, name, description, trigger_type, trigger_conditions, actions, created_by) VALUES
('cc0e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', 'Auto-create Lead from New Contact', 'Automatically create a Bitrix24 lead when a new contact sends their first message', 'message_received', 
 '{"is_first_message": true, "contact_exists_in_bitrix": false}',
 '[{"type": "create_bitrix24_lead", "params": {"title": "WhatsApp Lead - {contact_name}", "source": "WhatsApp", "assigned_to": "auto"}}]',
 '550e8400-e29b-41d4-a716-446655440000'),

('cc0e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440000', 'Business Hours Auto-reply', 'Send auto-reply outside business hours', 'message_received',
 '{"outside_business_hours": true, "message_type": "text"}',
 '[{"type": "send_whatsapp_message", "params": {"message": "Thank you for your message. Our business hours are 9 AM - 6 PM EST. We will respond during business hours.", "delay": 0}}]',
 '550e8400-e29b-41d4-a716-446655440000'),

('cc0e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440001', 'Sales Team Assignment', 'Assign sales conversations to team members', 'conversation_created',
 '{"workspace_id": "660e8400-e29b-41d4-a716-446655440001"}',
 '[{"type": "assign_conversation", "params": {"strategy": "round_robin", "team": ["550e8400-e29b-41d4-a716-446655440001", "550e8400-e29b-41d4-a716-446655440003"]}}]',
 '550e8400-e29b-41d4-a716-446655440001'),

('cc0e8400-e29b-41d4-a716-446655440003', '660e8400-e29b-41d4-a716-446655440002', 'Support Ticket Creation', 'Create support ticket for support conversations', 'message_received',
 '{"keywords": ["support", "help", "issue", "problem", "bug"], "workspace_id": "660e8400-e29b-41d4-a716-446655440002"}',
 '[{"type": "create_bitrix24_task", "params": {"title": "WhatsApp Support: {message_preview}", "responsible": "auto", "description": "Support request from WhatsApp: {contact_phone}"}}]',
 '550e8400-e29b-41d4-a716-446655440002');

-- Insert sample webhook logs
INSERT INTO webhook_logs (id, workspace_id, source, event_type, payload, response_status, created_at) VALUES
('dd0e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', 'whatsapp', 'message_received', '{"from": "+15559876543", "message": "Hello", "type": "text"}', 200, NOW() - INTERVAL '2 hours'),
('dd0e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440000', 'bitrix24', 'lead_created', '{"lead_id": "123", "title": "WhatsApp Lead", "source": "WhatsApp"}', 200, NOW() - INTERVAL '1 hour 30 minutes'),
('dd0e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440001', 'whatsapp', 'message_status', '{"message_id": "wamid_009", "status": "delivered"}', 200, NOW() - INTERVAL '55 minutes'),
('dd0e8400-e29b-41d4-a716-446655440003', '660e8400-e29b-41d4-a716-446655440002', 'evolution_api', 'connection_status', '{"instance": "acme_support", "status": "connected"}', 200, NOW() - INTERVAL '30 minutes'),
('dd0e8400-e29b-41d4-a716-446655440004', NULL, 'whatsapp', 'webhook_verification', '{"challenge": "verify_token_123"}', 200, NOW() - INTERVAL '10 minutes');

-- Insert sample sync history
INSERT INTO sync_history (id, workspace_id, sync_type, entity_type, entity_id, direction, status, started_at, completed_at) VALUES
('ee0e8400-e29b-41d4-a716-446655440000', '660e8400-e29b-41d4-a716-446655440000', 'contact_sync', 'contact', 'CONTACT_123', 'whatsapp_to_bitrix24', 'completed', NOW() - INTERVAL '3 hours', NOW() - INTERVAL '2 hours 58 minutes'),
('ee0e8400-e29b-41d4-a716-446655440001', '660e8400-e29b-41d4-a716-446655440000', 'lead_creation', 'lead', 'LEAD_456', 'whatsapp_to_bitrix24', 'completed', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour 58 minutes'),
('ee0e8400-e29b-41d4-a716-446655440002', '660e8400-e29b-41d4-a716-446655440001', 'message_sync', 'message', 'bb0e8400-e29b-41d4-a716-446655440007', 'whatsapp_to_bitrix24', 'failed', NOW() - INTERVAL '1 hour', NULL),
('ee0e8400-e29b-41d4-a716-446655440003', '660e8400-e29b-41d4-a716-446655440002', 'contact_update', 'contact', 'CONTACT_127', 'bitrix24_to_whatsapp', 'processing', NOW() - INTERVAL '30 minutes', NULL),
('ee0e8400-e29b-41d4-a716-446655440004', '660e8400-e29b-41d4-a716-446655440000', 'activity_sync', 'activity', 'ACT_789', 'whatsapp_to_bitrix24', 'completed', NOW() - INTERVAL '15 minutes', NOW() - INTERVAL '10 minutes');

-- Update contact last_interaction based on messages
UPDATE contacts 
SET last_interaction = (
    SELECT MAX(m.created_at)
    FROM messages m
    JOIN conversations c ON m.conversation_id = c.id
    WHERE c.contact_id = contacts.id
);

-- Update conversation last_message_content and last_message_at
UPDATE conversations 
SET 
    last_message_content = (
        SELECT CASE 
            WHEN m.message_type = 'text' THEN m.content
            ELSE CONCAT(UPPER(m.message_type), ' message')
        END
        FROM messages m
        WHERE m.conversation_id = conversations.id
        ORDER BY m.created_at DESC
        LIMIT 1
    ),
    last_message_at = (
        SELECT m.created_at
        FROM messages m
        WHERE m.conversation_id = conversations.id
        ORDER BY m.created_at DESC
        LIMIT 1
    );

-- Update WhatsApp connections last_seen
UPDATE whatsapp_connections 
SET last_seen = (
    SELECT MAX(m.created_at)
    FROM messages m
    JOIN conversations c ON m.conversation_id = c.id
    WHERE c.whatsapp_connection_id = whatsapp_connections.id
    AND m.direction = 'outbound'
);

-- Update workspace users last_activity
UPDATE workspace_users 
SET last_activity = NOW() - INTERVAL '1 hour'
WHERE user_id IN ('550e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440001', '550e8400-e29b-41d4-a716-446655440002');

-- Add some test data for full-text search
UPDATE contacts SET name = 'Alice Johnson' WHERE phone_number = '+15559876543';
UPDATE contacts SET name = 'Bob Wilson' WHERE phone_number = '+15559876544';
UPDATE contacts SET name = 'Charlie Brown' WHERE phone_number = '+15559876545';

-- Update message content for search testing
UPDATE messages SET content = 'Can you help me with integration issues? I am having trouble setting up the API connection.' 
WHERE id = 'bb0e8400-e29b-41d4-a716-446655440006';