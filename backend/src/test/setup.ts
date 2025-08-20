import { config } from 'dotenv';

// Load test environment variables
config({ path: '.env.test' });

// Global test setup
beforeAll(async () => {
  // Set test environment
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'error';
});

afterAll(async () => {
  // Cleanup after all tests
});

// Mock external services by default
jest.mock('@services/evolutionApi', () => ({
  EvolutionApiService: jest.fn().mockImplementation(() => ({
    sendMessage: jest.fn().mockResolvedValue({ success: true }),
    getInstance: jest.fn().mockResolvedValue({ status: 'connected' }),
    createInstance: jest.fn().mockResolvedValue({ success: true })
  }))
}));

jest.mock('@services/bitrix24Client', () => ({
  Bitrix24Client: jest.fn().mockImplementation(() => ({
    createContact: jest.fn().mockResolvedValue({ ID: 123 }),
    updateContact: jest.fn().mockResolvedValue({ success: true }),
    createLead: jest.fn().mockResolvedValue({ ID: 456 }),
    createDeal: jest.fn().mockResolvedValue({ ID: 789 })
  }))
}));