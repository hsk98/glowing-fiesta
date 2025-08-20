-- Seed data for WhatsApp CRM Database
-- This script creates initial development data

-- =============================================================================
-- DEMO WORKSPACE
-- =============================================================================

-- Insert demo workspace
INSERT INTO workspaces (id, name, slug, description, settings, plan, status) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440000',
    'Demo Company',
    'demo-company',
    'Demo workspace for testing WhatsApp CRM functionality',
    '{
        "timezone": "UTC",
        "language": "en",
        "business_hours": {
            "enabled": true,
            "monday": {"start": "09:00", "end": "17:00"},
            "tuesday": {"start": "09:00", "end": "17:00"},
            "wednesday": {"start": "09:00", "end": "17:00"},
            "thursday": {"start": "09:00", "end": "17:00"},
            "friday": {"start": "09:00", "end": "17:00"},
            "saturday": {"start": "10:00", "end": "14:00"},
            "sunday": {"start": "", "end": ""}
        },
        "auto_assignment": true,
        "default_response_templates": [
            "Thank you for contacting us! We will get back to you shortly.",
            "We have received your message and will respond within 24 hours.",
            "Hello! How can we help you today?"
        ]
    }',
    'premium',
    'connected'
);

-- =============================================================================
-- DEMO USERS
-- =============================================================================

-- Insert demo users (password is 'password123' hashed with bcrypt)
INSERT INTO users (id, workspace_id, username, email, password_hash, first_name, last_name, role, phone, is_active, email_verified, settings) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440001',
    '550e8400-e29b-41d4-a716-446655440000',
    'admin',
    'admin@demo.com',
    '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    'John',
    'Administrator',
    'admin',
    '+1234567890',
    true,
    true,
    '{
        "notifications": {
            "email": true,
            "browser": true,
            "sound": true
        },
        "theme": "light",
        "language": "en"
    }'
),
(
    '550e8400-e29b-41d4-a716-446655440002',
    '550e8400-e29b-41d4-a716-446655440000',
    'manager1',
    'manager@demo.com',
    '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    'Sarah',
    'Manager',
    'manager',
    '+1234567891',
    true,
    true,
    '{
        "notifications": {
            "email": true,
            "browser": true,
            "sound": false
        },
        "theme": "light",
        "language": "en"
    }'
),
(
    '550e8400-e29b-41d4-a716-446655440003',
    '550e8400-e29b-41d4-a716-446655440000',
    'agent1',
    'agent1@demo.com',
    '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    'Mike',
    'Agent',
    'agent',
    '+1234567892',
    true,
    true,
    '{
        "notifications": {
            "email": false,
            "browser": true,
            "sound": true
        },
        "theme": "dark",
        "language": "en"
    }'
),
(
    '550e8400-e29b-41d4-a716-446655440004',
    '550e8400-e29b-41d4-a716-446655440000',
    'agent2',
    'agent2@demo.com',
    '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    'Lisa',
    'Support',
    'agent',
    '+1234567893',
    true,
    true,
    '{
        "notifications": {
            "email": true,
            "browser": true,
            "sound": true
        },
        "theme": "light",
        "language": "en"
    }'
);

-- =============================================================================
-- WHATSAPP INSTANCES
-- =============================================================================

-- Insert demo WhatsApp instances
INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, phone_number, status, settings) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440010',
    '550e8400-e29b-41d4-a716-446655440000',
    'Main Business Line',
    'demo_main_instance',
    '+1555123456',
    'connected',
    '{
        "webhook_enabled": true,
        "auto_reply": {
            "enabled": true,
            "message": "Thank you for your message. We will respond shortly during business hours.",
            "delay_seconds": 5
        },
        "typing_simulation": true,
        "read_receipts": true
    }'
),
(
    '550e8400-e29b-41d4-a716-446655440011',
    '550e8400-e29b-41d4-a716-446655440000',
    'Support Line',
    'demo_support_instance',
    '+1555123457',
    'disconnected',
    '{
        "webhook_enabled": true,
        "auto_reply": {
            "enabled": false
        },
        "typing_simulation": false,
        "read_receipts": true
    }'
);

-- =============================================================================
-- BITRIX24 CONNECTIONS
-- =============================================================================

-- Insert demo Bitrix24 connection
INSERT INTO bitrix24_connections (id, workspace_id, name, domain, status, settings) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440020',
    '550e8400-e29b-41d4-a716-446655440000',
    'Main CRM',
    'democompany.bitrix24.com',
    'connected',
    '{
        "sync_contacts": true,
        "sync_deals": true,
        "auto_create_leads": true,
        "default_responsible": 1,
        "lead_source": "WhatsApp",
        "contact_fields_mapping": {
            "PHONE": "phone_number",
            "NAME": "name",
            "EMAIL": "email"
        }
    }'
);

-- =============================================================================
-- DEMO CONTACTS
-- =============================================================================

-- Insert demo contacts
INSERT INTO contacts (id, workspace_id, phone_number, name, email, tags, custom_fields, notes, first_message_at, last_message_at, last_seen_at) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440000',
    '+5511999888777',
    'Carlos Silva',
    'carlos@example.com',
    ARRAY['customer', 'vip'],
    '{
        "company": "Tech Solutions Inc",
        "position": "CTO",
        "interest": "Enterprise Software",
        "budget": "high"
    }',
    'VIP customer, priority support required',
    CURRENT_TIMESTAMP - INTERVAL '7 days',
    CURRENT_TIMESTAMP - INTERVAL '2 hours',
    CURRENT_TIMESTAMP - INTERVAL '1 hour'
),
(
    '550e8400-e29b-41d4-a716-446655440031',
    '550e8400-e29b-41d4-a716-446655440000',
    '+5511888777666',
    'Maria Santos',
    'maria@example.com',
    ARRAY['prospect', 'lead'],
    '{
        "company": "Marketing Plus",
        "position": "Marketing Director",
        "interest": "CRM Integration",
        "budget": "medium"
    }',
    'Interested in CRM integration solutions',
    CURRENT_TIMESTAMP - INTERVAL '3 days',
    CURRENT_TIMESTAMP - INTERVAL '4 hours',
    CURRENT_TIMESTAMP - INTERVAL '2 hours'
),
(
    '550e8400-e29b-41d4-a716-446655440032',
    '550e8400-e29b-41d4-a716-446655440000',
    '+5511777666555',
    'João Oliveira',
    NULL,
    ARRAY['customer', 'support'],
    '{
        "company": "Small Business Co",
        "position": "Owner",
        "interest": "Support",
        "budget": "low"
    }',
    'Regular customer, needs technical support',
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    CURRENT_TIMESTAMP - INTERVAL '30 minutes',
    CURRENT_TIMESTAMP - INTERVAL '15 minutes'
),
(
    '550e8400-e29b-41d4-a716-446655440033',
    '550e8400-e29b-41d4-a716-446655440000',
    '+5511666555444',
    'Ana Costa',
    'ana@startup.com',
    ARRAY['prospect', 'startup'],
    '{
        "company": "Startup XYZ",
        "position": "Founder",
        "interest": "WhatsApp API",
        "budget": "medium"
    }',
    'Startup founder looking for WhatsApp automation',
    CURRENT_TIMESTAMP - INTERVAL '5 hours',
    CURRENT_TIMESTAMP - INTERVAL '1 hour',
    CURRENT_TIMESTAMP - INTERVAL '45 minutes'
);

-- =============================================================================
-- DEMO CONVERSATIONS
-- =============================================================================

-- Insert demo conversations
INSERT INTO conversations (id, workspace_id, contact_id, whatsapp_instance_id, reference, title, status, assigned_to, priority, tags, metadata, message_count, unread_count, last_message_at, last_customer_message_at) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440040',
    '550e8400-e29b-41d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440010',
    'CONV-VIP001',
    'Enterprise Software Inquiry',
    'active',
    '550e8400-e29b-41d4-a716-446655440003',
    1,
    ARRAY['vip', 'sales', 'enterprise'],
    '{
        "source": "website",
        "utm_campaign": "enterprise_2024",
        "estimated_value": 50000,
        "urgency": "high"
    }',
    8,
    2,
    CURRENT_TIMESTAMP - INTERVAL '2 hours',
    CURRENT_TIMESTAMP - INTERVAL '2 hours'
),
(
    '550e8400-e29b-41d4-a716-446655440041',
    '550e8400-e29b-41d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-446655440031',
    '550e8400-e29b-41d4-a716-446655440010',
    'CONV-LEAD002',
    'CRM Integration Questions',
    'active',
    '550e8400-e29b-41d4-a716-446655440004',
    0,
    ARRAY['lead', 'integration'],
    '{
        "source": "referral",
        "estimated_value": 15000,
        "urgency": "medium"
    }',
    5,
    1,
    CURRENT_TIMESTAMP - INTERVAL '4 hours',
    CURRENT_TIMESTAMP - INTERVAL '4 hours'
),
(
    '550e8400-e29b-41d4-a716-446655440042',
    '550e8400-e29b-41d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-446655440032',
    '550e8400-e29b-41d4-a716-446655440010',
    'CONV-SUPP003',
    'Technical Support Request',
    'active',
    '550e8400-e29b-41d4-a716-446655440003',
    2,
    ARRAY['support', 'technical'],
    '{
        "source": "existing_customer",
        "issue_type": "bug_report",
        "urgency": "high"
    }',
    12,
    3,
    CURRENT_TIMESTAMP - INTERVAL '30 minutes',
    CURRENT_TIMESTAMP - INTERVAL '30 minutes'
),
(
    '550e8400-e29b-41d4-a716-446655440043',
    '550e8400-e29b-41d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-446655440033',
    '550e8400-e29b-41d4-a716-446655440010',
    'CONV-START004',
    'WhatsApp API Integration',
    'closed',
    '550e8400-e29b-41d4-a716-446655440004',
    0,
    ARRAY['startup', 'api'],
    '{
        "source": "social_media",
        "estimated_value": 5000,
        "urgency": "low",
        "closed_reason": "demo_completed"
    }',
    6,
    0,
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    CURRENT_TIMESTAMP - INTERVAL '1 day'
);

-- =============================================================================
-- DEMO MESSAGES
-- =============================================================================

-- Insert demo messages for the first conversation (VIP Customer)
INSERT INTO messages (id, conversation_id, contact_id, whatsapp_instance_id, type, content, direction, status, from_number, to_number, created_at) VALUES 
-- Customer inquiry
(
    '550e8400-e29b-41d4-a716-446655440050',
    '550e8400-e29b-41d4-a716-446655440040',
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'Hello! I''m interested in your enterprise software solutions. We''re a tech company looking for a comprehensive CRM system.',
    'inbound',
    'read',
    '+5511999888777',
    '+1555123456',
    CURRENT_TIMESTAMP - INTERVAL '6 hours'
),
-- Agent response
(
    '550e8400-e29b-41d4-a716-446655440051',
    '550e8400-e29b-41d4-a716-446655440040',
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'Hi Carlos! Thank you for reaching out. I''d be happy to help you with our enterprise CRM solutions. Can you tell me more about your specific requirements?',
    'outbound',
    'read',
    '+1555123456',
    '+5511999888777',
    CURRENT_TIMESTAMP - INTERVAL '5 hours 50 minutes'
),
-- Customer details
(
    '550e8400-e29b-41d4-a716-446655440052',
    '550e8400-e29b-41d4-a716-446655440040',
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'We have about 200 employees and need WhatsApp integration, automated workflows, and detailed reporting. Budget is around $50k annually.',
    'inbound',
    'read',
    '+5511999888777',
    '+1555123456',
    CURRENT_TIMESTAMP - INTERVAL '5 hours 30 minutes'
),
-- Recent messages
(
    '550e8400-e29b-41d4-a716-446655440053',
    '550e8400-e29b-41d4-a716-446655440040',
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'Perfect! That sounds like exactly what our enterprise solution can provide. I''ll prepare a customized proposal for you.',
    'outbound',
    'delivered',
    '+1555123456',
    '+5511999888777',
    CURRENT_TIMESTAMP - INTERVAL '3 hours'
),
(
    '550e8400-e29b-41d4-a716-446655440054',
    '550e8400-e29b-41d4-a716-446655440040',
    '550e8400-e29b-41d4-a716-446655440030',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'Great! When can we schedule a demo? Also, do you have any case studies from similar sized companies?',
    'inbound',
    'delivered',
    '+5511999888777',
    '+1555123456',
    CURRENT_TIMESTAMP - INTERVAL '2 hours'
);

-- Insert messages for support conversation
INSERT INTO messages (id, conversation_id, contact_id, whatsapp_instance_id, type, content, direction, status, from_number, to_number, created_at) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440060',
    '550e8400-e29b-41d4-a716-446655440042',
    '550e8400-e29b-41d4-a716-446655440032',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'Hi, I''m having trouble with the message sync feature. Messages are not appearing in the dashboard.',
    'inbound',
    'read',
    '+5511777666555',
    '+1555123456',
    CURRENT_TIMESTAMP - INTERVAL '1 hour'
),
(
    '550e8400-e29b-41d4-a716-446655440061',
    '550e8400-e29b-41d4-a716-446655440042',
    '550e8400-e29b-41d4-a716-446655440032',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'Hello João! I''m sorry to hear about the sync issue. Let me help you troubleshoot this. Can you tell me when this started happening?',
    'outbound',
    'read',
    '+1555123456',
    '+5511777666555',
    CURRENT_TIMESTAMP - INTERVAL '55 minutes'
),
(
    '550e8400-e29b-41d4-a716-446655440062',
    '550e8400-e29b-41d4-a716-446655440042',
    '550e8400-e29b-41d4-a716-446655440032',
    '550e8400-e29b-41d4-a716-446655440010',
    'text',
    'It started this morning around 9 AM. I noticed because I was expecting some important customer messages.',
    'inbound',
    'delivered',
    '+5511777666555',
    '+1555123456',
    CURRENT_TIMESTAMP - INTERVAL '30 minutes'
);

-- =============================================================================
-- DEMO ANALYTICS DATA
-- =============================================================================

-- Insert conversation metrics
INSERT INTO conversation_metrics (workspace_id, conversation_id, first_response_time, avg_response_time, resolution_time, message_count, date) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-446655440040',
    600, -- 10 minutes
    450, -- 7.5 minutes
    NULL, -- Not resolved yet
    8,
    CURRENT_DATE
),
(
    '550e8400-e29b-41d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-446655440043',
    900, -- 15 minutes
    720, -- 12 minutes
    7200, -- 2 hours
    6,
    CURRENT_DATE - INTERVAL '1 day'
);

-- Insert daily stats
INSERT INTO daily_stats (workspace_id, date, total_conversations, new_conversations, closed_conversations, total_messages, inbound_messages, outbound_messages, unique_contacts, avg_response_time) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440000',
    CURRENT_DATE,
    3,
    2,
    0,
    15,
    8,
    7,
    3,
    525
),
(
    '550e8400-e29b-41d4-a716-446655440000',
    CURRENT_DATE - INTERVAL '1 day',
    4,
    1,
    1,
    18,
    10,
    8,
    4,
    680
),
(
    '550e8400-e29b-41d4-a716-446655440000',
    CURRENT_DATE - INTERVAL '2 days',
    2,
    1,
    1,
    12,
    6,
    6,
    2,
    420
);

-- =============================================================================
-- DEMO WEBHOOK LOGS
-- =============================================================================

-- Insert webhook logs
INSERT INTO webhook_logs (workspace_id, source, event_type, payload, status, processing_time) VALUES 
(
    '550e8400-e29b-41d4-a716-446655440000',
    'whatsapp',
    'message.received',
    '{
        "instanceKey": "demo_main_instance",
        "data": {
            "key": {
                "remoteJid": "5511999888777@s.whatsapp.net",
                "fromMe": false,
                "id": "3EB0123456789ABCDEF"
            },
            "message": {
                "conversation": "Hello! I am interested in your enterprise software solutions."
            },
            "messageTimestamp": 1640995200
        }
    }',
    'processed',
    150
),
(
    '550e8400-e29b-41d4-a716-446655440000',
    'bitrix24',
    'contact.created',
    '{
        "contact_id": 123,
        "fields": {
            "NAME": "Carlos Silva",
            "PHONE": [{"VALUE": "+5511999888777", "VALUE_TYPE": "MOBILE"}],
            "EMAIL": [{"VALUE": "carlos@example.com", "VALUE_TYPE": "WORK"}]
        }
    }',
    'processed',
    89
);

-- Update sequences to prevent conflicts
SELECT setval(pg_get_serial_sequence('workspaces', 'id'), 1000, false);
SELECT setval(pg_get_serial_sequence('users', 'id'), 1000, false);
SELECT setval(pg_get_serial_sequence('contacts', 'id'), 1000, false);
SELECT setval(pg_get_serial_sequence('conversations', 'id'), 1000, false);
SELECT setval(pg_get_serial_sequence('messages', 'id'), 1000, false);