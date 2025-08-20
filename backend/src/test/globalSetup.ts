import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export default async (): Promise<void> => {
  console.log('Setting up test environment...');
  
  // Set test database URL
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test';
  process.env.REDIS_URL = process.env.TEST_REDIS_URL || 'redis://localhost:6380';
  
  try {
    // Create test database if it doesn't exist
    await execAsync('createdb whatsapp_crm_test -h localhost -p 5433 -U postgres || true');
    
    // Run migrations on test database
    await execAsync('npm run db:migrate:test');
    
    console.log('Test environment setup complete');
  } catch (error) {
    console.warn('Test setup warning:', error);
  }
};