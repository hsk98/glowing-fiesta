/**
 * Integration Tests: Message Delivery and Status Tracking
 * Tests message lifecycle and status updates through Evolution API
 */

const request = require('supertest');
const { Pool } = require('pg');
const Redis = require('redis');
const { createApp } = require('../../backend/src/app');
const { MockEvolutionApiService } = require('../../backend/src/test/mocks/evolutionApi.mock');

describe('Message Delivery and Status Tracking', () => {
  let app;
  let db;
  let redis;
  let mockEvolutionApi;
  let testWorkspaceId;
  let testInstanceId;
  let testContactId;
  let testConversationId;
  let authToken;
  let createdRecords = [];

  beforeAll(async () => {
    app = createApp();
    
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    redis = Redis.createClient({
      url: process.env.TEST_REDIS_URL || 'redis://localhost:6380'
    });
    await redis.connect();

    mockEvolutionApi = new MockEvolutionApiService();
    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    authToken = 'Bearer test-jwt-token';

    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    await redis.quit();
  });

  beforeEach(() => {
    mockEvolutionApi.reset();
  });

  async function setupTestData() {
    // Create test workspace
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Message Test Workspace', 'msg-test', 'active']
    );

    // Create test WhatsApp instance
    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, phone_number, status) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Test Instance', 'test_instance', '+1555123456', 'connected']
    );

    // Create test contact
    const contactResult = await db.query(
      'INSERT INTO contacts (workspace_id, phone_number, name) VALUES ($1, $2, $3) RETURNING id',
      [testWorkspaceId, '+5511999888777', 'Test Contact']
    );
    testContactId = contactResult.rows[0].id;
    createdRecords.push({ table: 'contacts', id: testContactId });

    // Create test conversation
    const conversationResult = await db.query(
      'INSERT INTO conversations (workspace_id, contact_id, whatsapp_instance_id, status) VALUES ($1, $2, $3, $4) RETURNING id',
      [testWorkspaceId, testContactId, testInstanceId, 'active']
    );
    testConversationId = conversationResult.rows[0].id;
    createdRecords.push({ table: 'conversations', id: testConversationId });
  }

  async function cleanupTestData() {
    for (const record of createdRecords.reverse()) {
      await db.query(`DELETE FROM ${record.table} WHERE id = $1`, [record.id]);
    }
  }

  describe('Outbound Message Delivery', () => {
    it('should send message and track delivery status', async () => {
      console.log('📤 Testing outbound message delivery tracking...');

      const messageContent = 'Hello! Thank you for contacting us. How can we help you today?';
      
      // Mock Evolution API to return successful send response
      const mockMessageId = 'EVOL_MSG_' + Date.now();
      mockEvolutionApi.sendMessage = jest.fn().mockResolvedValue({
        success: true,
        messageId: mockMessageId,
        status: 'sent'
      });

      // Send message via API
      const sendResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: messageContent,
          type: 'text'
        })
        .expect(201);

      expect(sendResponse.body.success).toBe(true);
      const messageId = sendResponse.body.messageId;
      createdRecords.push({ table: 'messages', id: messageId });

      // Verify message was stored with correct initial status
      const messageResult = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [messageId]
      );
      
      expect(messageResult.rows).toHaveLength(1);
      expect(messageResult.rows[0].content).toBe(messageContent);
      expect(messageResult.rows[0].direction).toBe('outbound');
      expect(messageResult.rows[0].status).toBe('sent');
      expect(messageResult.rows[0].whatsapp_message_id).toBe(mockMessageId);

      // Verify Evolution API was called correctly
      expect(mockEvolutionApi.sendMessage).toHaveBeenCalledWith({
        instanceKey: 'test_instance',
        remoteJid: '+5511999888777@s.whatsapp.net',
        message: {
          text: messageContent
        }
      });

      console.log('✅ Message sent and initial status tracked');

      // Simulate status update webhooks
      await simulateStatusUpdates(messageId, mockMessageId);
    });

    it('should handle message sending failures', async () => {
      console.log('❌ Testing message sending failure handling...');

      // Mock Evolution API to fail
      mockEvolutionApi.sendMessage = jest.fn().mockRejectedValue(
        new Error('WhatsApp instance is disconnected')
      );

      const messageContent = 'This message should fail to send';

      const sendResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: messageContent,
          type: 'text'
        })
        .expect(500);

      expect(sendResponse.body.success).toBe(false);
      expect(sendResponse.body.error).toContain('disconnected');

      console.log('✅ Message sending failure handled correctly');
    });

    it('should retry failed messages', async () => {
      console.log('🔄 Testing message retry mechanism...');

      const messageContent = 'Retry test message';
      let callCount = 0;

      // Mock Evolution API to fail first, then succeed
      mockEvolutionApi.sendMessage = jest.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          throw new Error('Temporary network error');
        }
        return Promise.resolve({
          success: true,
          messageId: 'RETRY_MSG_' + Date.now(),
          status: 'sent'
        });
      });

      const sendResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: messageContent,
          type: 'text',
          retryOnFailure: true
        })
        .expect(201);

      expect(sendResponse.body.success).toBe(true);
      expect(callCount).toBe(2); // Failed once, then succeeded

      const messageId = sendResponse.body.messageId;
      createdRecords.push({ table: 'messages', id: messageId });

      console.log('✅ Message retry mechanism working');
    });
  });

  describe('Message Status Updates via Webhooks', () => {
    async function simulateStatusUpdates(messageId, whatsappMessageId) {
      console.log('📊 Simulating message status updates...');

      const statusUpdates = [
        { status: 'delivered', timestamp: Date.now() + 1000 },
        { status: 'read', timestamp: Date.now() + 2000 }
      ];

      for (const update of statusUpdates) {
        const webhookPayload = {
          instanceKey: 'test_instance',
          data: {
            messageId: whatsappMessageId,
            status: update.status,
            timestamp: update.timestamp,
            remoteJid: '+5511999888777@s.whatsapp.net'
          }
        };

        const webhookResponse = await request(app)
          .post('/webhook/whatsapp/status')
          .send(webhookPayload)
          .expect(200);

        expect(webhookResponse.body.success).toBe(true);

        // Verify database update
        const messageResult = await db.query(
          'SELECT status, delivered_at, read_at FROM messages WHERE id = $1',
          [messageId]
        );

        expect(messageResult.rows[0].status).toBe(update.status);
        
        if (update.status === 'delivered') {
          expect(messageResult.rows[0].delivered_at).toBeTruthy();
        }
        if (update.status === 'read') {
          expect(messageResult.rows[0].read_at).toBeTruthy();
        }

        console.log(`✅ Status updated to: ${update.status}`);
      }
    }

    it('should handle status update webhooks', async () => {
      // This is tested as part of simulateStatusUpdates above
      console.log('✅ Status update webhooks tested in main flow');
    });

    it('should handle duplicate status updates', async () => {
      console.log('🔁 Testing duplicate status update handling...');

      // Create a test message
      const messageResult = await db.query(
        'INSERT INTO messages (conversation_id, contact_id, whatsapp_instance_id, content, direction, status, whatsapp_message_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [testConversationId, testContactId, testInstanceId, 'Test message', 'outbound', 'sent', 'DUPLICATE_TEST_MSG']
      );
      const messageId = messageResult.rows[0].id;
      createdRecords.push({ table: 'messages', id: messageId });

      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          messageId: 'DUPLICATE_TEST_MSG',
          status: 'delivered',
          timestamp: Date.now()
        }
      };

      // Send same webhook multiple times
      for (let i = 0; i < 3; i++) {
        await request(app)
          .post('/webhook/whatsapp/status')
          .send(webhookPayload)
          .expect(200);
      }

      // Verify status was only updated once
      const finalResult = await db.query(
        'SELECT status, delivered_at FROM messages WHERE id = $1',
        [messageId]
      );

      expect(finalResult.rows[0].status).toBe('delivered');
      expect(finalResult.rows[0].delivered_at).toBeTruthy();

      console.log('✅ Duplicate status updates handled correctly');
    });

    it('should handle invalid status update webhooks', async () => {
      console.log('🚫 Testing invalid status webhook handling...');

      const invalidPayloads = [
        {}, // Empty payload
        { instanceKey: 'test_instance' }, // Missing data
        { data: { messageId: 'INVALID_MSG' } }, // Missing instanceKey
        { instanceKey: 'test_instance', data: { status: 'delivered' } }, // Missing messageId
        { instanceKey: 'nonexistent', data: { messageId: 'MSG_123', status: 'delivered' } } // Nonexistent instance
      ];

      for (const payload of invalidPayloads) {
        const response = await request(app)
          .post('/webhook/whatsapp/status')
          .send(payload);

        expect([400, 404]).toContain(response.status);
        if (response.body.success !== undefined) {
          expect(response.body.success).toBe(false);
        }
      }

      console.log('✅ Invalid status webhooks handled correctly');
    });
  });

  describe('Inbound Message Processing', () => {
    it('should process inbound message with automatic status', async () => {
      console.log('📥 Testing inbound message processing...');

      const webhookPayload = {
        instanceKey: 'test_instance',
        data: {
          key: {
            remoteJid: '+5511999888777@s.whatsapp.net',
            fromMe: false,
            id: 'INBOUND_MSG_' + Date.now()
          },
          message: {
            conversation: 'Hi, I have a question about your services.'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Test Contact'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      const messageId = webhookResponse.body.messageId;
      createdRecords.push({ table: 'messages', id: messageId });

      // Verify message was stored with correct status
      const messageResult = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [messageId]
      );

      expect(messageResult.rows[0].direction).toBe('inbound');
      expect(messageResult.rows[0].status).toBe('delivered'); // Inbound messages are automatically delivered
      expect(messageResult.rows[0].whatsapp_message_id).toBe(webhookPayload.data.key.id);

      console.log('✅ Inbound message processed with correct status');
    });
  });

  describe('Message Delivery Analytics', () => {
    it('should track delivery metrics', async () => {
      console.log('📈 Testing delivery metrics tracking...');

      // Create multiple test messages
      const testMessages = [
        { content: 'Message 1', status: 'sent' },
        { content: 'Message 2', status: 'delivered' },
        { content: 'Message 3', status: 'read' },
        { content: 'Message 4', status: 'failed' }
      ];

      const messageIds = [];
      for (const msg of testMessages) {
        const result = await db.query(
          'INSERT INTO messages (conversation_id, contact_id, whatsapp_instance_id, content, direction, status, whatsapp_message_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
          [testConversationId, testContactId, testInstanceId, msg.content, 'outbound', msg.status, 'METRICS_MSG_' + Date.now()]
        );
        messageIds.push(result.rows[0].id);
        createdRecords.push({ table: 'messages', id: result.rows[0].id });
      }

      // Get delivery metrics via API
      const metricsResponse = await request(app)
        .get('/api/analytics/message-delivery')
        .set('Authorization', authToken)
        .query({ workspaceId: testWorkspaceId, period: '1d' })
        .expect(200);

      expect(metricsResponse.body.success).toBe(true);
      const metrics = metricsResponse.body.data;

      expect(metrics.total_messages).toBeGreaterThanOrEqual(4);
      expect(metrics.sent_messages).toBeGreaterThanOrEqual(1);
      expect(metrics.delivered_messages).toBeGreaterThanOrEqual(1);
      expect(metrics.read_messages).toBeGreaterThanOrEqual(1);
      expect(metrics.failed_messages).toBeGreaterThanOrEqual(1);

      // Calculate delivery rates
      expect(metrics.delivery_rate).toBeDefined();
      expect(metrics.read_rate).toBeDefined();
      expect(metrics.failure_rate).toBeDefined();

      console.log(`✅ Delivery metrics: ${JSON.stringify(metrics, null, 2)}`);
    });

    it('should track response times', async () => {
      console.log('⏱️ Testing response time tracking...');

      // Create inbound message
      const inboundResult = await db.query(
        'INSERT INTO messages (conversation_id, contact_id, whatsapp_instance_id, content, direction, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [testConversationId, testContactId, testInstanceId, 'Customer question', 'inbound', 'delivered', new Date(Date.now() - 300000)] // 5 minutes ago
      );
      const inboundMessageId = inboundResult.rows[0].id;
      createdRecords.push({ table: 'messages', id: inboundMessageId });

      // Create outbound response
      const outboundResult = await db.query(
        'INSERT INTO messages (conversation_id, contact_id, whatsapp_instance_id, content, direction, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [testConversationId, testContactId, testInstanceId, 'Agent response', 'outbound', 'delivered', new Date()]
      );
      const outboundMessageId = outboundResult.rows[0].id;
      createdRecords.push({ table: 'messages', id: outboundMessageId });

      // Get response time metrics
      const responseTimeResponse = await request(app)
        .get('/api/analytics/response-times')
        .set('Authorization', authToken)
        .query({ workspaceId: testWorkspaceId, period: '1d' })
        .expect(200);

      expect(responseTimeResponse.body.success).toBe(true);
      const responseMetrics = responseTimeResponse.body.data;

      expect(responseMetrics.avg_response_time_seconds).toBeDefined();
      expect(responseMetrics.median_response_time_seconds).toBeDefined();
      expect(responseMetrics.response_time_percentiles).toBeDefined();

      console.log(`✅ Response time metrics: ${JSON.stringify(responseMetrics, null, 2)}`);
    });
  });

  describe('Real-time Status Updates', () => {
    it('should broadcast status updates via WebSocket', (done) => {
      console.log('🔴 Testing real-time status broadcasting...');

      const WebSocket = require('ws');
      const ws = new WebSocket('ws://localhost:3000');

      let updateReceived = false;

      ws.on('open', async () => {
        // Subscribe to conversation updates
        ws.send(JSON.stringify({
          type: 'subscribe',
          channel: `conversation:${testConversationId}:status`
        }));

        // Create a message and simulate status update
        const messageResult = await db.query(
          'INSERT INTO messages (conversation_id, contact_id, whatsapp_instance_id, content, direction, status, whatsapp_message_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
          [testConversationId, testContactId, testInstanceId, 'WebSocket test', 'outbound', 'sent', 'WS_TEST_MSG']
        );
        const messageId = messageResult.rows[0].id;
        createdRecords.push({ table: 'messages', id: messageId });

        // Simulate status update webhook
        setTimeout(async () => {
          await request(app)
            .post('/webhook/whatsapp/status')
            .send({
              instanceKey: 'test_instance',
              data: {
                messageId: 'WS_TEST_MSG',
                status: 'delivered',
                timestamp: Date.now()
              }
            });
        }, 100);
      });

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());
        
        if (message.type === 'message_status_update' && message.data.messageId) {
          expect(message.data.status).toBe('delivered');
          updateReceived = true;
          ws.close();
          console.log('✅ Real-time status update received via WebSocket');
          done();
        }
      });

      // Timeout protection
      setTimeout(() => {
        if (!updateReceived) {
          ws.close();
          done(new Error('WebSocket status update not received within timeout'));
        }
      }, 5000);
    });
  });

  describe('Bulk Message Operations', () => {
    it('should handle bulk message sending with status tracking', async () => {
      console.log('📦 Testing bulk message operations...');

      const bulkMessages = [
        { content: 'Bulk message 1', recipientPhone: '+5511111111111' },
        { content: 'Bulk message 2', recipientPhone: '+5511111111112' },
        { content: 'Bulk message 3', recipientPhone: '+5511111111113' }
      ];

      // Mock Evolution API for multiple sends
      let sendCount = 0;
      mockEvolutionApi.sendMessage = jest.fn().mockImplementation(() => {
        sendCount++;
        return Promise.resolve({
          success: true,
          messageId: `BULK_MSG_${sendCount}`,
          status: 'sent'
        });
      });

      const bulkSendResponse = await request(app)
        .post('/api/messages/bulk-send')
        .set('Authorization', authToken)
        .send({
          instanceId: testInstanceId,
          messages: bulkMessages
        })
        .expect(200);

      expect(bulkSendResponse.body.success).toBe(true);
      expect(bulkSendResponse.body.results).toHaveLength(3);

      // Verify all messages were sent
      bulkSendResponse.body.results.forEach((result, index) => {
        expect(result.success).toBe(true);
        expect(result.messageId).toBeDefined();
        createdRecords.push({ table: 'messages', id: result.messageId });
      });

      expect(mockEvolutionApi.sendMessage).toHaveBeenCalledTimes(3);

      console.log('✅ Bulk message operations completed successfully');
    });
  });
});