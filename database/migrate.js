#!/usr/bin/env node

/**
 * Database Migration Runner for WhatsApp-Bitrix24 Integration
 * Usage: node migrate.js [up|down|status] [version]
 */

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
require('dotenv').config();

class MigrationRunner {
    constructor() {
        this.client = new Client({
            connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/whatsapp_bitrix_integration'
        });
        this.migrationsDir = path.join(__dirname, 'migrations');
    }

    async connect() {
        try {
            await this.client.connect();
            console.log('Connected to database');
        } catch (error) {
            console.error('Failed to connect to database:', error.message);
            process.exit(1);
        }
    }

    async disconnect() {
        await this.client.end();
        console.log('Disconnected from database');
    }

    async ensureMigrationsTable() {
        const query = `
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(255) PRIMARY KEY,
                description TEXT,
                applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                applied_by VARCHAR(255) DEFAULT CURRENT_USER
            );
        `;
        await this.client.query(query);
    }

    async getAppliedMigrations() {
        const result = await this.client.query(
            'SELECT version FROM schema_migrations ORDER BY version'
        );
        return result.rows.map(row => row.version);
    }

    async getAvailableMigrations() {
        const files = fs.readdirSync(this.migrationsDir)
            .filter(file => file.endsWith('.sql'))
            .sort();
        
        return files.map(file => {
            const version = file.split('_')[0];
            const name = file.replace('.sql', '');
            return {
                version,
                name,
                filename: file,
                path: path.join(this.migrationsDir, file)
            };
        });
    }

    async runMigration(migration) {
        console.log(`Running migration: ${migration.name}`);
        
        try {
            const sql = fs.readFileSync(migration.path, 'utf8');
            await this.client.query(sql);
            console.log(`✓ Migration ${migration.name} completed successfully`);
        } catch (error) {
            console.error(`✗ Migration ${migration.name} failed:`, error.message);
            throw error;
        }
    }

    async migrateUp(targetVersion = null) {
        await this.ensureMigrationsTable();
        
        const applied = await this.getAppliedMigrations();
        const available = await this.getAvailableMigrations();
        
        const pending = available.filter(migration => 
            !applied.includes(migration.version) &&
            (!targetVersion || migration.version <= targetVersion)
        );

        if (pending.length === 0) {
            console.log('No pending migrations to run');
            return;
        }

        console.log(`Running ${pending.length} migration(s):`);
        
        for (const migration of pending) {
            await this.runMigration(migration);
        }
        
        console.log('All migrations completed successfully');
    }

    async migrateDown(targetVersion) {
        // Note: This is a simplified down migration
        // In a real application, you'd want separate down migration files
        console.log('Down migrations not implemented in this example');
        console.log('To rollback, restore from database backup');
    }

    async showStatus() {
        await this.ensureMigrationsTable();
        
        const applied = await this.getAppliedMigrations();
        const available = await this.getAvailableMigrations();
        
        console.log('\nMigration Status:');
        console.log('=================');
        
        available.forEach(migration => {
            const status = applied.includes(migration.version) ? '✓ Applied' : '✗ Pending';
            console.log(`${status} - ${migration.name}`);
        });
        
        console.log(`\nTotal migrations: ${available.length}`);
        console.log(`Applied: ${applied.length}`);
        console.log(`Pending: ${available.length - applied.length}`);
    }

    async createMigration(name) {
        if (!name) {
            console.error('Migration name is required');
            console.log('Usage: node migrate.js create <migration_name>');
            return;
        }

        const available = await this.getAvailableMigrations();
        const lastVersion = available.length > 0 
            ? Math.max(...available.map(m => parseInt(m.version))) 
            : 0;
        
        const newVersion = String(lastVersion + 1).padStart(3, '0');
        const filename = `${newVersion}_${name.toLowerCase().replace(/\s+/g, '_')}.sql`;
        const filepath = path.join(this.migrationsDir, filename);
        
        const template = `-- Migration: ${filename}
-- Description: ${name}
-- Created: ${new Date().toISOString().split('T')[0]}
-- Version: 1.0.0

-- Begin migration
BEGIN;

-- Record migration start
INSERT INTO schema_migrations (version, description) 
VALUES ('${newVersion}', '${name}')
ON CONFLICT (version) DO NOTHING;

-- Add your migration SQL here
-- Example:
-- CREATE TABLE example_table (
--     id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
--     name VARCHAR(255) NOT NULL,
--     created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
-- );

-- Commit migration
COMMIT;
`;

        fs.writeFileSync(filepath, template);
        console.log(`Created migration: ${filename}`);
    }
}

async function main() {
    const command = process.argv[2];
    const version = process.argv[3];
    
    const runner = new MigrationRunner();
    
    try {
        await runner.connect();
        
        switch (command) {
            case 'up':
                await runner.migrateUp(version);
                break;
            case 'down':
                await runner.migrateDown(version);
                break;
            case 'status':
                await runner.showStatus();
                break;
            case 'create':
                await runner.createMigration(version);
                break;
            default:
                console.log('Usage: node migrate.js [up|down|status|create] [version|name]');
                console.log('');
                console.log('Commands:');
                console.log('  up [version]     - Run pending migrations up to version (all if not specified)');
                console.log('  down [version]   - Rollback to version (not implemented)');
                console.log('  status           - Show migration status');
                console.log('  create <name>    - Create a new migration file');
                console.log('');
                console.log('Examples:');
                console.log('  node migrate.js up');
                console.log('  node migrate.js up 003');
                console.log('  node migrate.js status');
                console.log('  node migrate.js create "add user preferences table"');
        }
    } catch (error) {
        console.error('Migration failed:', error.message);
        process.exit(1);
    } finally {
        await runner.disconnect();
    }
}

if (require.main === module) {
    main();
}

module.exports = MigrationRunner;