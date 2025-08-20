/**
 * Integration Tests: WhatsApp-Database-Bitrix24 Flow
 * Tests the complete message processing pipeline
 */

const request = require('supertest');
const { Pool } = require('pg');
const Redis = require('redis');
const { createApp } = require('../../backend/src/app');
const { TestData } = require('../../backend/src/test/fixtures/testData');

describe('WhatsApp-Database-Bitrix24 Integration Flow', () => {
  let app;
  let db;
  let redis;
  let testWorkspaceId;
  let testInstanceId;
  let authToken;

  // Track created records for cleanup
  const createdRecords = {
    contacts: [],
    conversations: [],
    messages: [],
    webhookLogs: []
  };

  beforeAll(async () => {
    // Initialize test environment
    app = createApp();
    
    // Database connection
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    // Redis connection
    redis = Redis.createClient({
      url: process.env.TEST_REDIS_URL || 'redis://localhost:6380'
    });
    await redis.connect();

    // Setup test workspace and instance
    testWorkspaceId = TestData.workspaces.demo.id;
    testInstanceId = TestData.whatsappInstances.main.id;
    authToken = TestData.createTestJWT(
      TestData.users.agent1.id,
      testWorkspaceId,
      'agent'
    );

    // Clean and setup test data
    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    await redis.quit();
  });

  beforeEach(async () => {
    // Clear Redis cache before each test
    await redis.flushDb();
  });

  async function setupTestData() {
    // Insert test workspace
    await db.query(
      'INSERT INTO workspaces (id, name, slug, settings, status) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Test Workspace', 'test-workspace', '{}', 'active']
    );

    // Insert test WhatsApp instance
    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, status, settings) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Test Instance', 'test_instance', 'connected', '{}']
    );

    // Insert test Bitrix24 connection
    await db.query(
      'INSERT INTO bitrix24_connections (id, workspace_id, name, domain, status, settings) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
      ['test-bitrix-id', testWorkspaceId, 'Test Bitrix24', 'test.bitrix24.com', 'connected', '{}']
    );
  }

  async function cleanupTestData() {
    // Clean up in reverse dependency order
    for (const messageId of createdRecords.messages) {
      await db.query('DELETE FROM messages WHERE id = $1', [messageId]);
    }
    for (const conversationId of createdRecords.conversations) {
      await db.query('DELETE FROM conversations WHERE id = $1', [conversationId]);
    }
    for (const contactId of createdRecords.contacts) {
      await db.query('DELETE FROM contacts WHERE id = $1', [contactId]);
    }
    for (const logId of createdRecords.webhookLogs) {
      await db.query('DELETE FROM webhook_logs WHERE id = $1', [logId]);
    }
  }

  describe('Complete Message Processing Flow', () => {
    it('should process incoming WhatsApp message through complete pipeline', async () => {
      const testPhone = '+5511999888999';
      const testName = 'Integration Test User';
      const testMessage = 'Hello, I need help with your enterprise solutions!';

      console.log('🧪 Starting complete integration flow test...');

      // Step 1: Incoming WhatsApp webhook
      console.log('📱 Step 1: Processing incoming WhatsApp message');
      
      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          key: {
            remoteJid: testPhone.replace('+', '') + '@s.whatsapp.net',
            fromMe: false,
            id: 'INTEGRATION_TEST_' + Date.now()
          },
          message: {
            conversation: testMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      const { contactId, conversationId, messageId } = webhookResponse.body;

      // Track for cleanup
      createdRecords.contacts.push(contactId);
      createdRecords.conversations.push(conversationId);
      createdRecords.messages.push(messageId);

      console.log(`✅ Created: Contact ${contactId}, Conversation ${conversationId}, Message ${messageId}`);

      // Step 2: Verify database records
      console.log('🗄️  Step 2: Verifying database records');

      // Check contact creation
      const contactResult = await db.query(
        'SELECT * FROM contacts WHERE id = $1',
        [contactId]
      );
      expect(contactResult.rows).toHaveLength(1);
      expect(contactResult.rows[0].phone_number).toBe(testPhone);
      expect(contactResult.rows[0].name).toBe(testName);

      // Check conversation creation
      const conversationResult = await db.query(
        'SELECT * FROM conversations WHERE id = $1',
        [conversationId]
      );
      expect(conversationResult.rows).toHaveLength(1);
      expect(conversationResult.rows[0].status).toBe('active');
      expect(conversationResult.rows[0].message_count).toBe(1);
      expect(conversationResult.rows[0].unread_count).toBe(1);

      // Check message storage
      const messageResult = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [messageId]
      );
      expect(messageResult.rows).toHaveLength(1);
      expect(messageResult.rows[0].content).toBe(testMessage);
      expect(messageResult.rows[0].direction).toBe('inbound');
      expect(messageResult.rows[0].status).toBe('delivered');

      console.log('✅ Database records verified');

      // Step 3: Verify Redis cache
      console.log('📦 Step 3: Verifying Redis cache');
      
      const cachedConversation = await redis.get(`conversation:${conversationId}`);
      expect(cachedConversation).not.toBeNull();
      
      const conversationData = JSON.parse(cachedConversation);
      expect(conversationData.id).toBe(conversationId);
      expect(conversationData.unread_count).toBe(1);

      console.log('✅ Redis cache verified');

      // Step 4: Check webhook logs
      console.log('📋 Step 4: Verifying webhook logs');
      
      const webhookLogResult = await db.query(
        'SELECT * FROM webhook_logs WHERE source = $1 AND payload->\'data\'->\'message\'->\'conversation\' = $2',
        ['whatsapp', `"${testMessage}"`]
      );
      expect(webhookLogResult.rows.length).toBeGreaterThan(0);
      expect(webhookLogResult.rows[0].status).toBe('processed');
      
      createdRecords.webhookLogs.push(webhookLogResult.rows[0].id);

      console.log('✅ Webhook logs verified');

      // Step 5: Agent response flow
      console.log('👨‍💼 Step 5: Processing agent response');
      
      const agentResponse = 'Thank you for your interest! Let me connect you with our enterprise solutions specialist.';
      
      const responseResult = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          content: agentResponse,
          type: 'text'
        })
        .expect(201);

      expect(responseResult.body.success).toBe(true);
      const outgoingMessageId = responseResult.body.messageId;
      createdRecords.messages.push(outgoingMessageId);

      console.log(`✅ Agent response sent: Message ${outgoingMessageId}`);

      // Step 6: Verify conversation updates
      console.log('🔄 Step 6: Verifying conversation updates');
      
      const updatedConversation = await db.query(
        'SELECT * FROM conversations WHERE id = $1',
        [conversationId]
      );
      expect(updatedConversation.rows[0].message_count).toBe(2);
      expect(updatedConversation.rows[0].last_agent_message_at).toBeTruthy();

      console.log('✅ Conversation updates verified');

      // Step 7: Verify message sequence
      console.log('📝 Step 7: Verifying message sequence');
      
      const allMessages = await db.query(
        'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
        [conversationId]
      );
      
      expect(allMessages.rows).toHaveLength(2);
      expect(allMessages.rows[0].direction).toBe('inbound');
      expect(allMessages.rows[0].content).toBe(testMessage);
      expect(allMessages.rows[1].direction).toBe('outbound');
      expect(allMessages.rows[1].content).toBe(agentResponse);

      console.log('✅ Message sequence verified');

      // Step 8: Test conversation retrieval via API
      console.log('🔍 Step 8: Testing conversation retrieval');
      
      const conversationsResponse = await request(app)
        .get('/api/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const testConversation = conversationsResponse.body.data.find(
        c => c.id === conversationId
      );
      expect(testConversation).toBeDefined();
      expect(testConversation.contact.name).toBe(testName);
      expect(testConversation.message_count).toBe(2);

      console.log('✅ Conversation retrieval verified');

      console.log('🎉 Complete integration flow test passed!');
    });

    it('should handle Bitrix24 contact synchronization', async () => {
      const testPhone = '+5511888777666';
      const testName = 'Bitrix24 Sync Test';
      const testEmail = 'bitrix24test@example.com';

      console.log('🔄 Testing Bitrix24 contact synchronization...');

      // Mock Bitrix24 responses
      const mockBitrix24CreateContact = jest.fn().mockResolvedValue({
        ID: 999,
        success: true
      });

      const mockBitrix24CreateLead = jest.fn().mockResolvedValue({
        ID: 888,
        success: true
      });

      // Inject mocks
      jest.doMock('../../backend/src/services/bitrix24Client', () => {
        return jest.fn().mockImplementation(() => ({
          createContact: mockBitrix24CreateContact,
          createLead: mockBitrix24CreateLead,
          addActivity: jest.fn().mockResolvedValue({ ID: 777 })
        }));
      });

      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          key: {
            remoteJid: testPhone.replace('+', '') + '@s.whatsapp.net',
            fromMe: false,
            id: 'BITRIX24_SYNC_TEST_' + Date.now()
          },
          message: {
            conversation: `My name is ${testName} and my email is ${testEmail}. I need information about your CRM solutions.`
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      const { contactId, conversationId } = webhookResponse.body;

      // Track for cleanup
      createdRecords.contacts.push(contactId);
      createdRecords.conversations.push(conversationId);

      // Wait for async Bitrix24 processing
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Verify contact has Bitrix24 ID
      const contactResult = await db.query(
        'SELECT * FROM contacts WHERE id = $1',
        [contactId]
      );
      expect(contactResult.rows[0].bitrix24_contact_id).toBe('999');

      // Verify Bitrix24 API calls
      expect(mockBitrix24CreateContact).toHaveBeenCalledWith({
        NAME: testName,
        PHONE: [{ VALUE: testPhone, VALUE_TYPE: 'MOBILE' }],
        SOURCE_ID: 'WHATSAPP'
      });

      expect(mockBitrix24CreateLead).toHaveBeenCalledWith(
        expect.objectContaining({
          TITLE: expect.stringContaining(testName),
          CONTACT_ID: 999,
          SOURCE_ID: 'WHATSAPP'
        })
      );

      console.log('✅ Bitrix24 synchronization verified');
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle database connection failures gracefully', async () => {
      console.log('🔥 Testing database failure handling...');

      // Temporarily close database connection
      await db.end();

      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          key: {
            remoteJid: '5511999888888@s.whatsapp.net',
            fromMe: false,
            id: 'DB_FAILURE_TEST_' + Date.now()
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

      // Reconnect database
      db = new Pool({
        connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
      });

      console.log('✅ Database failure handling verified');
    });

    it('should handle Redis connection failures gracefully', async () => {
      console.log('📦 Testing Redis failure handling...');

      // Disconnect Redis
      await redis.quit();

      const testPhone = '+5511777666555';
      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          key: {
            remoteJid: testPhone.replace('+', '') + '@s.whatsapp.net',
            fromMe: false,
            id: 'REDIS_FAILURE_TEST_' + Date.now()
          },
          message: {
            conversation: 'Test message during Redis failure'
          },
          messageTimestamp: Math.floor(Date.now() / 1000)
        }
      };

      // Should still process message even without Redis
      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      
      // Track for cleanup
      createdRecords.contacts.push(webhookResponse.body.contactId);
      createdRecords.conversations.push(webhookResponse.body.conversationId);
      createdRecords.messages.push(webhookResponse.body.messageId);

      // Reconnect Redis
      redis = Redis.createClient({
        url: process.env.TEST_REDIS_URL || 'redis://localhost:6380'
      });
      await redis.connect();

      console.log('✅ Redis failure handling verified');
    });

    it('should handle malformed webhook data', async () => {
      console.log('❌ Testing malformed webhook handling...');

      const malformedPayloads = [
        {}, // Empty payload
        { instanceKey: 'test' }, // Missing data
        { data: { key: {} } }, // Missing instanceKey
        { instanceKey: 'test', data: { message: 'invalid' } }, // Invalid structure
        null, // Null payload
        'invalid json' // String instead of object
      ];

      for (const payload of malformedPayloads) {
        const response = await request(app)
          .post('/webhook/whatsapp')
          .send(payload);

        expect([400, 500]).toContain(response.status);
        if (response.body.success !== undefined) {
          expect(response.body.success).toBe(false);
        }
      }

      console.log('✅ Malformed webhook handling verified');
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle concurrent webhook processing', async () => {
      console.log('⚡ Testing concurrent webhook processing...');

      const concurrentRequests = 10;
      const requests = [];

      for (let i = 0; i < concurrentRequests; i++) {
        const webhookPayload = {
          instanceKey: 'test_instance',
          data: {
            key: {
              remoteJid: `55119988${i.toString().padStart(4, '0')}@s.whatsapp.net`,
              fromMe: false,
              id: `CONCURRENT_TEST_${i}_${Date.now()}`
            },
            message: {
              conversation: `Concurrent test message ${i}`
            },
            messageTimestamp: Math.floor(Date.now() / 1000),
            pushName: `Test User ${i}`
          }
        };

        requests.push(
          request(app)
            .post('/webhook/whatsapp')
            .send(webhookPayload)
        );
      }

      const startTime = Date.now();
      const responses = await Promise.all(requests);
      const endTime = Date.now();

      // All requests should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        
        // Track for cleanup
        createdRecords.contacts.push(response.body.contactId);
        createdRecords.conversations.push(response.body.conversationId);
        createdRecords.messages.push(response.body.messageId);
      });

      const processingTime = endTime - startTime;
      console.log(`✅ Processed ${concurrentRequests} concurrent requests in ${processingTime}ms`);
      
      // Should complete within reasonable time (5 seconds for 10 requests)
      expect(processingTime).toBeLessThan(5000);
    });

    it('should maintain performance with large message content', async () => {
      console.log('📏 Testing large message handling...');

      // Create a large message (10KB)
      const largeMessage = 'A'.repeat(10 * 1024);
      
      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          key: {
            remoteJid: '5511999888000@s.whatsapp.net',
            fromMe: false,
            id: 'LARGE_MESSAGE_TEST_' + Date.now()
          },
          message: {
            conversation: largeMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000)
        }
      };

      const startTime = Date.now();
      const response = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      const processingTime = Date.now() - startTime;

      expect(response.body.success).toBe(true);
      
      // Track for cleanup
      createdRecords.contacts.push(response.body.contactId);
      createdRecords.conversations.push(response.body.conversationId);
      createdRecords.messages.push(response.body.messageId);

      // Verify message was stored correctly
      const messageResult = await db.query(
        'SELECT content FROM messages WHERE id = $1',
        [response.body.messageId]
      );
      expect(messageResult.rows[0].content).toBe(largeMessage);

      console.log(`✅ Large message (10KB) processed in ${processingTime}ms`);
      
      // Should process within reasonable time
      expect(processingTime).toBeLessThan(2000);
    });
  });
});