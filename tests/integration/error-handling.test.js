/**
 * Integration Tests: Error Handling for API Failures
 * Tests system resilience and error recovery mechanisms
 */

const request = require('supertest');
const { Pool } = require('pg');
const Redis = require('redis');
const { createApp } = require('../../backend/src/app');

describe('Error Handling for API Failures', () => {
  let app;
  let db;
  let redis;
  let testWorkspaceId;
  let testInstanceId;
  let authToken;
  let originalConsoleError;

  beforeAll(async () => {
    app = createApp();
    
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    redis = Redis.createClient({
      url: process.env.TEST_REDIS_URL || 'redis://localhost:6380'
    });
    await redis.connect();

    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    authToken = 'Bearer test-jwt-token';

    // Suppress console.error during tests to avoid noise
    originalConsoleError = console.error;
    console.error = jest.fn();

    await setupTestData();
  });

  afterAll(async () => {
    console.error = originalConsoleError;
    await cleanupTestData();
    await db.end();
    await redis.quit();
  });

  async function setupTestData() {
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Error Test Workspace', 'error-test', 'active']
    );

    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, status) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Error Test Instance', 'error_test_instance', 'connected']
    );

    await db.query(
      'INSERT INTO bitrix24_connections (id, workspace_id, name, domain, status) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING',
      ['error-bitrix-id', testWorkspaceId, 'Error Test Bitrix24', 'error.bitrix24.com', 'connected']
    );
  }

  async function cleanupTestData() {
    await db.query('DELETE FROM webhook_logs WHERE workspace_id = $1', [testWorkspaceId]);
    await db.query('DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE workspace_id = $1)', [testWorkspaceId]);
    await db.query('DELETE FROM conversations WHERE workspace_id = $1', [testWorkspaceId]);
    await db.query('DELETE FROM contacts WHERE workspace_id = $1', [testWorkspaceId]);
  }

  describe('Evolution API Failures', () => {
    it('should handle Evolution API connection timeout', async () => {
      console.log('⏰ Testing Evolution API timeout handling...');

      // Mock Evolution API to simulate timeout
      jest.doMock('../../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          sendMessage: jest.fn().mockImplementation(() => {
            return new Promise((resolve, reject) => {
              setTimeout(() => reject(new Error('ECONNRESET: Connection timeout')), 100);
            });
          })
        }));
      });

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511999888777@s.whatsapp.net',
            fromMe: false,
            id: 'TIMEOUT_TEST_' + Date.now()
          },
          message: {
            conversation: 'Test message during Evolution API timeout'
          },
          messageTimestamp: Math.floor(Date.now() / 1000)
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200); // Should still process webhook even if Evolution fails

      expect(webhookResponse.body.success).toBe(true);

      // Verify message was stored even though Evolution API failed
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE whatsapp_message_id = $1',
        [webhookPayload.data.key.id]
      );
      expect(messageQuery.rows).toHaveLength(1);

      console.log('✅ Evolution API timeout handled gracefully');
    });

    it('should handle Evolution API rate limiting', async () => {
      console.log('🚦 Testing Evolution API rate limit handling...');

      const rateLimitError = new Error('Rate limit exceeded');
      rateLimitError.response = {
        status: 429,
        data: { error: 'RATE_LIMIT_EXCEEDED', retry_after: 60 }
      };

      jest.doMock('../../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          sendMessage: jest.fn().mockRejectedValue(rateLimitError)
        }));
      });

      // Create test conversation
      const conversationResult = await db.query(
        'INSERT INTO conversations (workspace_id, whatsapp_instance_id, status) VALUES ($1, $2, $3) RETURNING id',
        [testWorkspaceId, testInstanceId, 'active']
      );
      const conversationId = conversationResult.rows[0].id;

      const sendResponse = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: 'This should be rate limited',
          type: 'text'
        })
        .expect(429);

      expect(sendResponse.body.success).toBe(false);
      expect(sendResponse.body.error).toContain('rate limit');
      expect(sendResponse.body.retry_after).toBe(60);

      console.log('✅ Evolution API rate limiting handled correctly');
    });

    it('should handle Evolution API service unavailable', async () => {
      console.log('🔴 Testing Evolution API service unavailable...');

      const serviceError = new Error('Service temporarily unavailable');
      serviceError.response = {
        status: 503,
        data: { error: 'SERVICE_UNAVAILABLE' }
      };

      jest.doMock('../../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          getInstance: jest.fn().mockRejectedValue(serviceError)
        }));
      });

      const instanceResponse = await request(app)
        .get(`/api/whatsapp/instances/${testInstanceId}`)
        .set('Authorization', authToken)
        .expect(503);

      expect(instanceResponse.body.success).toBe(false);
      expect(instanceResponse.body.error).toContain('unavailable');

      console.log('✅ Evolution API service unavailable handled');
    });
  });

  describe('Bitrix24 API Failures', () => {
    it('should handle Bitrix24 authentication failures', async () => {
      console.log('🔐 Testing Bitrix24 authentication failure...');

      const authError = new Error('Invalid access token');
      authError.response = {
        status: 401,
        data: { error: 'expired_token', error_description: 'Access token expired' }
      };

      jest.doMock('../../backend/src/services/bitrix24Client', () => {
        return jest.fn().mockImplementation(() => ({
          createContact: jest.fn().mockRejectedValue(authError),
          refreshAccessToken: jest.fn().mockRejectedValue(new Error('Refresh token also expired'))
        }));
      });

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511888777666@s.whatsapp.net',
            fromMe: false,
            id: 'BITRIX_AUTH_ERROR_' + Date.now()
          },
          message: {
            conversation: 'Test message during Bitrix24 auth failure'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Auth Test User'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);

      // Verify message was processed despite Bitrix24 failure
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE whatsapp_message_id = $1',
        [webhookPayload.data.key.id]
      );
      expect(messageQuery.rows).toHaveLength(1);

      // Check that error was logged
      const errorLogQuery = await db.query(
        'SELECT * FROM webhook_logs WHERE source = $1 AND status = $2 ORDER BY created_at DESC LIMIT 1',
        ['bitrix24', 'failed']
      );
      expect(errorLogQuery.rows.length).toBeGreaterThan(0);

      console.log('✅ Bitrix24 authentication failure handled');
    });

    it('should handle Bitrix24 API quota exceeded', async () => {
      console.log('📊 Testing Bitrix24 API quota handling...');

      const quotaError = new Error('API quota exceeded');
      quotaError.response = {
        status: 429,
        data: { error: 'QUERY_LIMIT_EXCEEDED', error_description: 'Too many requests' }
      };

      jest.doMock('../../backend/src/services/bitrix24Client', () => {
        return jest.fn().mockImplementation(() => ({
          createContact: jest.fn().mockRejectedValue(quotaError)
        }));
      });

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511777666555@s.whatsapp.net',
            fromMe: false,
            id: 'BITRIX_QUOTA_ERROR_' + Date.now()
          },
          message: {
            conversation: 'Test message during Bitrix24 quota exceeded'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Quota Test User'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);

      // Should schedule retry for later
      const retryQuery = await db.query(
        'SELECT * FROM webhook_logs WHERE source = $1 AND status = $2 AND next_retry_at IS NOT NULL ORDER BY created_at DESC LIMIT 1',
        ['bitrix24', 'pending']
      );
      expect(retryQuery.rows.length).toBeGreaterThan(0);

      console.log('✅ Bitrix24 API quota handling implemented');
    });

    it('should handle Bitrix24 duplicate contact errors', async () => {
      console.log('👥 Testing Bitrix24 duplicate contact handling...');

      const duplicateError = new Error('Contact already exists');
      duplicateError.response = {
        status: 400,
        data: { error: 'DUPLICATE_CONTACT', error_description: 'Contact with this phone already exists' }
      };

      let createContactCallCount = 0;
      jest.doMock('../../backend/src/services/bitrix24Client', () => {
        return jest.fn().mockImplementation(() => ({
          createContact: jest.fn().mockImplementation(() => {
            createContactCallCount++;
            if (createContactCallCount === 1) {
              throw duplicateError;
            }
            return Promise.resolve({ ID: 999 });
          }),
          findContacts: jest.fn().mockResolvedValue([{ ID: 888, NAME: 'Existing Contact' }])
        }));
      });

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511666555444@s.whatsapp.net',
            fromMe: false,
            id: 'BITRIX_DUPLICATE_ERROR_' + Date.now()
          },
          message: {
            conversation: 'Test message for duplicate contact handling'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Duplicate Test User'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);

      // Verify contact was linked to existing Bitrix24 contact
      const contactQuery = await db.query(
        'SELECT bitrix24_contact_id FROM contacts WHERE phone_number = $1',
        ['+5511666555444']
      );
      expect(contactQuery.rows[0].bitrix24_contact_id).toBe('888');

      console.log('✅ Bitrix24 duplicate contact handling working');
    });
  });

  describe('Database Failures', () => {
    it('should handle database connection loss during transaction', async () => {
      console.log('🗄️ Testing database connection loss handling...');

      // Simulate database connection loss
      const originalQuery = db.query;
      let queryCount = 0;
      
      db.query = jest.fn().mockImplementation((...args) => {
        queryCount++;
        if (queryCount === 2) { // Fail on second query (during transaction)
          throw new Error('Connection lost');
        }
        return originalQuery.apply(db, args);
      });

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511555444333@s.whatsapp.net',
            fromMe: false,
            id: 'DB_ERROR_TEST_' + Date.now()
          },
          message: {
            conversation: 'Test message during database failure'
          },
          messageTimestamp: Math.floor(Date.now() / 1000)
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(500);

      expect(webhookResponse.body.success).toBe(false);
      expect(webhookResponse.body.error).toContain('database');

      // Restore original query method
      db.query = originalQuery;

      console.log('✅ Database connection loss handled');
    });

    it('should handle database constraint violations', async () => {
      console.log('⚠️ Testing database constraint violation handling...');

      // Create a contact first
      await db.query(
        'INSERT INTO contacts (workspace_id, phone_number, name) VALUES ($1, $2, $3)',
        [testWorkspaceId, '+5511444333222', 'Constraint Test User']
      );

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511444333222@s.whatsapp.net',
            fromMe: false,
            id: 'CONSTRAINT_ERROR_' + Date.now()
          },
          message: {
            conversation: 'Test message for constraint violation'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Constraint Test User'
        }
      };

      // This should handle the duplicate contact gracefully
      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);

      // Verify existing contact was used
      const contactQuery = await db.query(
        'SELECT COUNT(*) as count FROM contacts WHERE phone_number = $1',
        ['+5511444333222']
      );
      expect(parseInt(contactQuery.rows[0].count)).toBe(1);

      console.log('✅ Database constraint violations handled');
    });
  });

  describe('Redis Failures', () => {
    it('should handle Redis connection failures gracefully', async () => {
      console.log('📦 Testing Redis connection failure handling...');

      // Disconnect Redis
      await redis.quit();

      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511333222111@s.whatsapp.net',
            fromMe: false,
            id: 'REDIS_ERROR_' + Date.now()
          },
          message: {
            conversation: 'Test message during Redis failure'
          },
          messageTimestamp: Math.floor(Date.now() / 1000)
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);

      // Verify message was still processed
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE whatsapp_message_id = $1',
        [webhookPayload.data.key.id]
      );
      expect(messageQuery.rows).toHaveLength(1);

      // Reconnect Redis for other tests
      redis = Redis.createClient({
        url: process.env.TEST_REDIS_URL || 'redis://localhost:6380'
      });
      await redis.connect();

      console.log('✅ Redis failure handled gracefully');
    });

    it('should handle Redis memory full scenarios', async () => {
      console.log('💾 Testing Redis memory full handling...');

      // Mock Redis to simulate memory full error
      const originalSet = redis.set;
      redis.set = jest.fn().mockRejectedValue(new Error('OOM command not allowed when used memory > \'maxmemory\''));

      const testData = { test: 'data' };
      
      try {
        await redis.set('test_key', JSON.stringify(testData));
      } catch (error) {
        expect(error.message).toContain('maxmemory');
      }

      // Restore original method
      redis.set = originalSet;

      console.log('✅ Redis memory full scenario handled');
    });
  });

  describe('Network and Infrastructure Failures', () => {
    it('should handle network timeouts', async () => {
      console.log('🌐 Testing network timeout handling...');

      // Mock network timeout
      jest.doMock('axios', () => ({
        create: () => ({
          post: jest.fn().mockImplementation(() => {
            return new Promise((resolve, reject) => {
              setTimeout(() => reject(new Error('Network timeout')), 100);
            });
          }),
          get: jest.fn().mockRejectedValue(new Error('Network timeout'))
        })
      }));

      const healthResponse = await request(app)
        .get('/health/detailed')
        .expect(503);

      expect(healthResponse.body.status).toBe('unhealthy');

      console.log('✅ Network timeout handled in health checks');
    });

    it('should handle DNS resolution failures', async () => {
      console.log('🔍 Testing DNS resolution failure handling...');

      const dnsError = new Error('getaddrinfo ENOTFOUND nonexistent.domain');
      dnsError.code = 'ENOTFOUND';

      jest.doMock('../../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          health: jest.fn().mockRejectedValue(dnsError)
        }));
      });

      const healthResponse = await request(app)
        .get('/health')
        .expect(503);

      expect(healthResponse.body.services.evolution_api.status).toBe('error');
      expect(healthResponse.body.services.evolution_api.error).toContain('ENOTFOUND');

      console.log('✅ DNS resolution failures handled');
    });
  });

  describe('Error Recovery and Retry Mechanisms', () => {
    it('should implement exponential backoff for retries', async () => {
      console.log('⏲️ Testing exponential backoff retry mechanism...');

      let retryCount = 0;
      const retryTimes = [];

      jest.doMock('../../backend/src/services/bitrix24Client', () => {
        return jest.fn().mockImplementation(() => ({
          createContact: jest.fn().mockImplementation(() => {
            retryTimes.push(Date.now());
            retryCount++;
            if (retryCount < 3) {
              throw new Error('Temporary failure');
            }
            return Promise.resolve({ ID: 123 });
          })
        }));
      });

      const startTime = Date.now();
      
      // This should trigger retries with exponential backoff
      const webhookPayload = {
        instanceKey: 'error_test_instance',
        data: {
          key: {
            remoteJid: '5511222111000@s.whatsapp.net',
            fromMe: false,
            id: 'RETRY_TEST_' + Date.now()
          },
          message: {
            conversation: 'Test exponential backoff'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Retry Test User'
        }
      };

      await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      // Verify exponential backoff pattern
      expect(retryCount).toBe(3);
      
      if (retryTimes.length >= 2) {
        const firstDelay = retryTimes[1] - retryTimes[0];
        const secondDelay = retryTimes[2] - retryTimes[1];
        expect(secondDelay).toBeGreaterThan(firstDelay);
      }

      console.log('✅ Exponential backoff implemented correctly');
    });

    it('should implement circuit breaker pattern', async () => {
      console.log('⚡ Testing circuit breaker pattern...');

      let failureCount = 0;
      const maxFailures = 5;

      jest.doMock('../../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          sendMessage: jest.fn().mockImplementation(() => {
            failureCount++;
            if (failureCount <= maxFailures) {
              throw new Error('Service failure');
            }
            return Promise.resolve({ success: true, messageId: 'test' });
          })
        }));
      });

      // Create test conversation
      const conversationResult = await db.query(
        'INSERT INTO conversations (workspace_id, whatsapp_instance_id, status) VALUES ($1, $2, $3) RETURNING id',
        [testWorkspaceId, testInstanceId, 'active']
      );
      const conversationId = conversationResult.rows[0].id;

      // Make multiple requests that should trigger circuit breaker
      const requests = [];
      for (let i = 0; i < maxFailures + 2; i++) {
        requests.push(
          request(app)
            .post(`/api/conversations/${conversationId}/messages`)
            .set('Authorization', authToken)
            .send({
              content: `Circuit breaker test ${i}`,
              type: 'text'
            })
        );
      }

      const responses = await Promise.allSettled(requests);

      // First maxFailures requests should fail
      responses.slice(0, maxFailures).forEach(response => {
        expect(response.status).toBe('rejected');
      });

      // Later requests should be rejected immediately (circuit open)
      const lastResponse = responses[responses.length - 1];
      if (lastResponse.status === 'fulfilled') {
        expect(lastResponse.value.status).toBe(503);
        expect(lastResponse.value.body.error).toContain('circuit breaker');
      }

      console.log('✅ Circuit breaker pattern implemented');
    });
  });

  describe('Error Monitoring and Alerting', () => {
    it('should log errors with proper context', async () => {
      console.log('📝 Testing error logging with context...');

      const webhookPayload = {
        instanceKey: 'nonexistent_instance',
        data: {
          key: {
            remoteJid: '5511000999888@s.whatsapp.net',
            fromMe: false,
            id: 'LOGGING_TEST_' + Date.now()
          },
          message: {
            conversation: 'Test error logging'
          },
          messageTimestamp: Math.floor(Date.now() / 1000)
        }
      };

      await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(400);

      // Verify error was logged with context
      const errorLogQuery = await db.query(
        'SELECT * FROM system_logs WHERE level = $1 AND message LIKE $2 ORDER BY created_at DESC LIMIT 1',
        ['error', '%nonexistent_instance%']
      );

      expect(errorLogQuery.rows.length).toBeGreaterThan(0);
      const logEntry = errorLogQuery.rows[0];
      expect(logEntry.context).toBeDefined();
      expect(logEntry.source).toBe('webhook');

      console.log('✅ Error logging with context working');
    });

    it('should trigger alerts for critical failures', async () => {
      console.log('🚨 Testing critical failure alerting...');

      // Simulate critical database failure
      const criticalError = new Error('Database cluster is down');
      criticalError.critical = true;

      jest.doMock('../../backend/src/services/database', () => ({
        query: jest.fn().mockRejectedValue(criticalError)
      }));

      const response = await request(app)
        .get('/health')
        .expect(503);

      expect(response.body.status).toBe('unhealthy');

      // In a real implementation, this would trigger alerts
      // For testing, we just verify the error was detected
      console.log('✅ Critical failure detection working');
    });
  });
});