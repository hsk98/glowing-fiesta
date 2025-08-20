/**
 * Integration Tests: QR Code Generation and WhatsApp Connection
 * Tests Evolution API integration for instance management
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { MockEvolutionApiService } = require('../../backend/src/test/mocks/evolutionApi.mock');

describe('QR Code Generation and WhatsApp Connection', () => {
  let app;
  let db;
  let mockEvolutionApi;
  let testWorkspaceId;
  let authToken;
  let createdInstances = [];

  beforeAll(async () => {
    app = createApp();
    
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    authToken = 'Bearer test-jwt-token'; // Mock JWT

    // Setup mock Evolution API
    mockEvolutionApi = new MockEvolutionApiService();
    
    // Mock the Evolution API service
    jest.doMock('../../backend/src/services/evolutionApi', () => {
      return jest.fn().mockImplementation(() => mockEvolutionApi);
    });

    await setupTestWorkspace();
  });

  afterAll(async () => {
    await cleanupTestInstances();
    await db.end();
  });

  beforeEach(() => {
    mockEvolutionApi.reset();
  });

  async function setupTestWorkspace() {
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'QR Test Workspace', 'qr-test', 'active']
    );
  }

  async function cleanupTestInstances() {
    for (const instanceId of createdInstances) {
      await db.query('DELETE FROM whatsapp_instances WHERE id = $1', [instanceId]);
    }
  }

  describe('WhatsApp Instance Creation', () => {
    it('should create new WhatsApp instance and generate QR code', async () => {
      console.log('📱 Testing WhatsApp instance creation...');

      const instanceData = {
        name: 'Test Business Line',
        settings: {
          webhook_enabled: true,
          auto_reply: {
            enabled: false
          }
        }
      };

      const response = await request(app)
        .post('/api/whatsapp/instances')
        .set('Authorization', authToken)
        .send(instanceData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.instance).toBeDefined();
      expect(response.body.instance.name).toBe(instanceData.name);
      expect(response.body.instance.status).toBe('disconnected');
      expect(response.body.instance.qr_code).toBeDefined();

      const instanceId = response.body.instance.id;
      createdInstances.push(instanceId);

      // Verify database record
      const dbResult = await db.query(
        'SELECT * FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows).toHaveLength(1);
      expect(dbResult.rows[0].workspace_id).toBe(testWorkspaceId);
      expect(dbResult.rows[0].status).toBe('disconnected');
      expect(dbResult.rows[0].qr_code).toBeTruthy();

      console.log('✅ WhatsApp instance created successfully');
    });

    it('should handle QR code regeneration', async () => {
      console.log('🔄 Testing QR code regeneration...');

      // Create instance first
      const instanceData = {
        name: 'QR Regeneration Test',
        settings: {}
      };

      const createResponse = await request(app)
        .post('/api/whatsapp/instances')
        .set('Authorization', authToken)
        .send(instanceData)
        .expect(201);

      const instanceId = createResponse.body.instance.id;
      createdInstances.push(instanceId);
      const originalQrCode = createResponse.body.instance.qr_code;

      // Wait a moment then regenerate QR code
      await new Promise(resolve => setTimeout(resolve, 100));

      const regenerateResponse = await request(app)
        .post(`/api/whatsapp/instances/${instanceId}/qr-code`)
        .set('Authorization', authToken)
        .expect(200);

      expect(regenerateResponse.body.success).toBe(true);
      expect(regenerateResponse.body.qr_code).toBeDefined();
      expect(regenerateResponse.body.qr_code).not.toBe(originalQrCode);

      // Verify database update
      const dbResult = await db.query(
        'SELECT qr_code FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows[0].qr_code).toBe(regenerateResponse.body.qr_code);

      console.log('✅ QR code regeneration successful');
    });

    it('should validate instance creation parameters', async () => {
      console.log('🔍 Testing instance creation validation...');

      const invalidPayloads = [
        {}, // Missing name
        { name: '' }, // Empty name
        { name: 'Test', settings: 'invalid' }, // Invalid settings format
        { name: 'A'.repeat(256) } // Name too long
      ];

      for (const payload of invalidPayloads) {
        const response = await request(app)
          .post('/api/whatsapp/instances')
          .set('Authorization', authToken)
          .send(payload)
          .expect(400);

        expect(response.body.success).toBe(false);
        expect(response.body.error).toBeDefined();
      }

      console.log('✅ Instance creation validation working');
    });
  });

  describe('WhatsApp Connection Process', () => {
    it('should simulate complete connection flow', async () => {
      console.log('🔗 Testing complete WhatsApp connection flow...');

      // Step 1: Create instance
      const instanceData = {
        name: 'Connection Flow Test',
        settings: {
          webhook_enabled: true
        }
      };

      const createResponse = await request(app)
        .post('/api/whatsapp/instances')
        .set('Authorization', authToken)
        .send(instanceData)
        .expect(201);

      const instanceId = createResponse.body.instance.id;
      createdInstances.push(instanceId);

      expect(createResponse.body.instance.status).toBe('disconnected');

      // Step 2: Initiate connection
      const connectResponse = await request(app)
        .post(`/api/whatsapp/instances/${instanceId}/connect`)
        .set('Authorization', authToken)
        .expect(200);

      expect(connectResponse.body.success).toBe(true);

      // Verify status changed to connecting
      let dbResult = await db.query(
        'SELECT status FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      expect(dbResult.rows[0].status).toBe('connecting');

      // Step 3: Simulate connection completion
      mockEvolutionApi.setInstanceStatus('test_instance_key', 'connected');

      // Step 4: Simulate webhook notification of successful connection
      const connectionWebhook = {
        instanceKey: 'test_instance_key',
        data: {
          status: 'connected',
          phoneNumber: '+1555123456',
          timestamp: Date.now()
        }
      };

      await request(app)
        .post('/webhook/whatsapp/connection')
        .send(connectionWebhook)
        .expect(200);

      // Verify final status
      dbResult = await db.query(
        'SELECT status, phone_number, connected_at FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows[0].status).toBe('connected');
      expect(dbResult.rows[0].phone_number).toBe('+1555123456');
      expect(dbResult.rows[0].connected_at).toBeTruthy();

      console.log('✅ Complete connection flow successful');
    });

    it('should handle connection timeout', async () => {
      console.log('⏰ Testing connection timeout handling...');

      const instanceData = {
        name: 'Timeout Test',
        settings: {}
      };

      const createResponse = await request(app)
        .post('/api/whatsapp/instances')
        .set('Authorization', authToken)
        .send(instanceData)
        .expect(201);

      const instanceId = createResponse.body.instance.id;
      createdInstances.push(instanceId);

      // Initiate connection
      await request(app)
        .post(`/api/whatsapp/instances/${instanceId}/connect`)
        .set('Authorization', authToken)
        .expect(200);

      // Simulate timeout by waiting and checking status
      await new Promise(resolve => setTimeout(resolve, 100));

      // Simulate timeout webhook
      const timeoutWebhook = {
        instanceKey: 'test_instance_key',
        data: {
          status: 'disconnected',
          error: 'Connection timeout',
          timestamp: Date.now()
        }
      };

      await request(app)
        .post('/webhook/whatsapp/connection')
        .send(timeoutWebhook)
        .expect(200);

      // Verify status reverted to disconnected
      const dbResult = await db.query(
        'SELECT status FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows[0].status).toBe('disconnected');

      console.log('✅ Connection timeout handled correctly');
    });

    it('should handle disconnection scenarios', async () => {
      console.log('🔌 Testing disconnection scenarios...');

      // Create connected instance
      const instanceId = await createConnectedInstance('Disconnection Test');

      // Test manual disconnection
      const disconnectResponse = await request(app)
        .post(`/api/whatsapp/instances/${instanceId}/disconnect`)
        .set('Authorization', authToken)
        .expect(200);

      expect(disconnectResponse.body.success).toBe(true);

      // Verify status
      let dbResult = await db.query(
        'SELECT status, connected_at FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows[0].status).toBe('disconnected');
      expect(dbResult.rows[0].connected_at).toBeNull();

      // Test unexpected disconnection via webhook
      const disconnectionWebhook = {
        instanceKey: 'test_instance_key',
        data: {
          status: 'disconnected',
          reason: 'Phone number logged out from another device',
          timestamp: Date.now()
        }
      };

      await request(app)
        .post('/webhook/whatsapp/connection')
        .send(disconnectionWebhook)
        .expect(200);

      console.log('✅ Disconnection scenarios handled correctly');
    });
  });

  describe('Instance Management', () => {
    it('should list all workspace instances', async () => {
      console.log('📋 Testing instance listing...');

      // Create multiple instances
      const instanceNames = ['Instance 1', 'Instance 2', 'Instance 3'];
      const instanceIds = [];

      for (const name of instanceNames) {
        const response = await request(app)
          .post('/api/whatsapp/instances')
          .set('Authorization', authToken)
          .send({ name, settings: {} })
          .expect(201);

        instanceIds.push(response.body.instance.id);
        createdInstances.push(response.body.instance.id);
      }

      // List instances
      const listResponse = await request(app)
        .get('/api/whatsapp/instances')
        .set('Authorization', authToken)
        .expect(200);

      expect(listResponse.body.success).toBe(true);
      expect(listResponse.body.instances.length).toBeGreaterThanOrEqual(3);

      // Verify all created instances are in the list
      const listedIds = listResponse.body.instances.map(i => i.id);
      instanceIds.forEach(id => {
        expect(listedIds).toContain(id);
      });

      console.log('✅ Instance listing successful');
    });

    it('should update instance settings', async () => {
      console.log('⚙️ Testing instance settings update...');

      const instanceId = await createBasicInstance('Settings Update Test');

      const updatedSettings = {
        name: 'Updated Instance Name',
        settings: {
          webhook_enabled: false,
          auto_reply: {
            enabled: true,
            message: 'Updated auto reply message',
            delay_seconds: 10
          },
          typing_simulation: true
        }
      };

      const updateResponse = await request(app)
        .put(`/api/whatsapp/instances/${instanceId}`)
        .set('Authorization', authToken)
        .send(updatedSettings)
        .expect(200);

      expect(updateResponse.body.success).toBe(true);

      // Verify database update
      const dbResult = await db.query(
        'SELECT name, settings FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows[0].name).toBe('Updated Instance Name');
      expect(dbResult.rows[0].settings.auto_reply.enabled).toBe(true);
      expect(dbResult.rows[0].settings.auto_reply.delay_seconds).toBe(10);

      console.log('✅ Instance settings update successful');
    });

    it('should delete instance', async () => {
      console.log('🗑️ Testing instance deletion...');

      const instanceId = await createBasicInstance('Deletion Test');

      // Delete instance
      const deleteResponse = await request(app)
        .delete(`/api/whatsapp/instances/${instanceId}`)
        .set('Authorization', authToken)
        .expect(200);

      expect(deleteResponse.body.success).toBe(true);

      // Verify deletion from database
      const dbResult = await db.query(
        'SELECT * FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      
      expect(dbResult.rows).toHaveLength(0);

      // Remove from cleanup list since it's already deleted
      createdInstances = createdInstances.filter(id => id !== instanceId);

      console.log('✅ Instance deletion successful');
    });
  });

  describe('Error Handling', () => {
    it('should handle Evolution API errors', async () => {
      console.log('❌ Testing Evolution API error handling...');

      // Mock Evolution API to throw errors
      mockEvolutionApi.simulateNetworkError = jest.fn().mockImplementation(() => {
        throw new Error('Evolution API network timeout');
      });

      const instanceData = {
        name: 'Error Test Instance',
        settings: {}
      };

      // Override mock to throw error
      jest.doMock('../../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          createInstance: mockEvolutionApi.simulateNetworkError
        }));
      });

      const response = await request(app)
        .post('/api/whatsapp/instances')
        .set('Authorization', authToken)
        .send(instanceData)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Evolution API');

      console.log('✅ Evolution API error handling verified');
    });

    it('should handle invalid instance operations', async () => {
      console.log('🚫 Testing invalid instance operations...');

      const nonExistentId = '550e8400-e29b-41d4-a716-446655440999';

      // Try to connect non-existent instance
      await request(app)
        .post(`/api/whatsapp/instances/${nonExistentId}/connect`)
        .set('Authorization', authToken)
        .expect(404);

      // Try to update non-existent instance
      await request(app)
        .put(`/api/whatsapp/instances/${nonExistentId}`)
        .set('Authorization', authToken)
        .send({ name: 'Updated' })
        .expect(404);

      // Try to delete non-existent instance
      await request(app)
        .delete(`/api/whatsapp/instances/${nonExistentId}`)
        .set('Authorization', authToken)
        .expect(404);

      console.log('✅ Invalid instance operations handled correctly');
    });
  });

  // Helper functions
  async function createBasicInstance(name) {
    const response = await request(app)
      .post('/api/whatsapp/instances')
      .set('Authorization', authToken)
      .send({ name, settings: {} })
      .expect(201);

    const instanceId = response.body.instance.id;
    createdInstances.push(instanceId);
    return instanceId;
  }

  async function createConnectedInstance(name) {
    const instanceId = await createBasicInstance(name);
    
    // Update status to connected in database
    await db.query(
      'UPDATE whatsapp_instances SET status = $1, phone_number = $2, connected_at = CURRENT_TIMESTAMP WHERE id = $3',
      ['connected', '+1555123456', instanceId]
    );

    return instanceId;
  }
});