-- Seed data for WhatsApp-Bitrix24 Integration

-- Insert sample users
INSERT INTO users (email, password_hash, first_name, last_name, role) VALUES
('admin@example.com', '$2a$10$K7L/HqYGEaaCdLO1IqgJKOz3S0T9U0i.PXwV8Yp7P1CdZ5k6c7l8m', 'Admin', 'User', 'admin'),
('user@example.com', '$2a$10$K7L/HqYGEaaCdLO1IqgJKOz3S0T9U0i.PXwV8Yp7P1CdZ5k6c7l8m', 'John', 'Doe', 'user'),
('demo@example.com', '$2a$10$K7L/HqYGEaaCdLO1IqgJKOz3S0T9U0i.PXwV8Yp7P1CdZ5k6c7l8m', 'Demo', 'User', 'user');

-- Insert sample WhatsApp configurations
INSERT INTO whatsapp_configs (user_id, phone_number, webhook_url, verify_token, business_account_id) 
SELECT 
    id, 
    '+1234567890', 
    'https://your-app.com/webhook/whatsapp',
    'your_verify_token_here',
    'your_business_account_id_here'
FROM users WHERE email = 'admin@example.com';

-- Insert sample Bitrix24 configurations
INSERT INTO bitrix_configs (user_id, bitrix_domain, client_id, webhook_url) 
SELECT 
    id, 
    'yourcompany.bitrix24.com', 
    'your_client_id_here',
    'https://your-app.com/webhook/bitrix24'
FROM users WHERE email = 'admin@example.com';

-- Insert sample automation rules
INSERT INTO automation_rules (user_id, name, description, trigger_type, trigger_conditions, actions) 
SELECT 
    id,
    'Auto Create Lead from WhatsApp',
    'Automatically create a Bitrix24 lead when a new WhatsApp message is received from an unknown contact',
    'message_received',
    '{"message_type": "text", "from_new_contact": true}',
    '{"create_lead": {"title": "WhatsApp Lead - {from_number}", "source": "WhatsApp", "comments": "{message_content}"}}'
FROM users WHERE email = 'admin@example.com';

INSERT INTO automation_rules (user_id, name, description, trigger_type, trigger_conditions, actions) 
SELECT 
    id,
    'Send WhatsApp Welcome Message',
    'Send a welcome message via WhatsApp when a new lead is created in Bitrix24',
    'entity_created',
    '{"entity_type": "lead", "source": "WhatsApp"}',
    '{"send_whatsapp_message": {"template": "welcome_message", "to": "{lead_phone}"}}'
FROM users WHERE email = 'admin@example.com';