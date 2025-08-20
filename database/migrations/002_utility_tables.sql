-- Migration: 002_utility_tables.sql
-- Description: Add utility tables for logging, automation, and sync tracking
-- Created: 2024-01-01
-- Version: 1.0.0

-- Begin migration
BEGIN;

-- Record migration start
INSERT INTO schema_migrations (version, description) 
VALUES ('002', 'Add utility tables for logging, automation, and sync tracking')
ON CONFLICT (version) DO NOTHING;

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

-- Create updated_at trigger for automation_rules
CREATE TRIGGER update_automation_rules_updated_at 
    BEFORE UPDATE ON automation_rules 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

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

-- Commit migration
COMMIT;