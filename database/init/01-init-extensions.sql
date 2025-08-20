-- Initialize PostgreSQL Extensions for WhatsApp CRM
-- This script sets up required extensions

-- UUID extension for generating UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Full text search extension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Case insensitive text extension
CREATE EXTENSION IF NOT EXISTS "citext";

-- JSON functions extension (PostgreSQL 12+)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'jsonb_plpython3u') THEN
        CREATE EXTENSION IF NOT EXISTS "jsonb_plpython3u";
    END IF;
END$$;

-- Create custom types
DO $$
BEGIN
    -- Message direction enum
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'message_direction') THEN
        CREATE TYPE message_direction AS ENUM ('inbound', 'outbound');
    END IF;

    -- Message status enum
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'message_status') THEN
        CREATE TYPE message_status AS ENUM ('pending', 'sent', 'delivered', 'read', 'failed');
    END IF;

    -- User role enum
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
        CREATE TYPE user_role AS ENUM ('admin', 'manager', 'agent', 'viewer');
    END IF;

    -- Connection status enum
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'connection_status') THEN
        CREATE TYPE connection_status AS ENUM ('connected', 'disconnected', 'connecting', 'error');
    END IF;

    -- Conversation status enum
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'conversation_status') THEN
        CREATE TYPE conversation_status AS ENUM ('active', 'closed', 'archived', 'pending');
    END IF;
END$$;

-- Grant permissions to database user
GRANT ALL PRIVILEGES ON DATABASE whatsapp_crm TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO postgres;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO postgres;

-- Create custom functions for common operations
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Function to generate short UUIDs (8 characters)
CREATE OR REPLACE FUNCTION generate_short_uuid()
RETURNS TEXT AS $$
BEGIN
    RETURN encode(gen_random_bytes(4), 'hex');
END;
$$ LANGUAGE plpgsql;

-- Function to create conversation reference
CREATE OR REPLACE FUNCTION generate_conversation_ref()
RETURNS TEXT AS $$
BEGIN
    RETURN 'CONV-' || UPPER(encode(gen_random_bytes(4), 'hex'));
END;
$$ LANGUAGE plpgsql;

-- Function to sanitize phone numbers
CREATE OR REPLACE FUNCTION sanitize_phone_number(phone_input TEXT)
RETURNS TEXT AS $$
BEGIN
    -- Remove all non-digit characters except +
    RETURN regexp_replace(phone_input, '[^\d+]', '', 'g');
END;
$$ LANGUAGE plpgsql;