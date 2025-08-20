/**
 * End-to-End Test: WhatsApp Message → Bitrix24 Sync Flow
 * 
 * This test simulates the complete user journey:
 * 1. WhatsApp message received via Evolution API webhook
 * 2. Message processed and stored in database
 * 3. Contact synced to Bitrix24
 * 4. Agent responds via web interface
 * 5. Response sent back to WhatsApp
 * 6. Activity logged in Bitrix24
 */

const request = require('supertest');
const { WebSocket } = require('ws');
const { createApp } = require('../backend/src/app');
const { DatabaseService } = require('../backend/src/services/database');

describe('WhatsApp to Bitrix24 E2E Flow', () => {
  let app;
  let db;
  let authToken;
  let testWorkspaceId;
  let mockBitrix24Responses;
  let mockEvolutionResponses;
  let wsClient;

  beforeAll(async () => {
    // Setup test environment
    process.env.NODE_ENV = 'test';
    
    app = createApp();
    db = new DatabaseService();
    await db.connect();

    // Setup test workspace and user
    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    
    // Create test user and get auth token
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({
        email: 'agent@demo.com',
        password: 'password123'
      });

    authToken = loginResponse.body.token;

    // Setup WebSocket connection for real-time tests
    wsClient = new WebSocket('ws://localhost:3001');
    await new Promise(resolve => wsClient.on('open', resolve));

    // Setup mock responses
    setupMockResponses();
  });

  afterAll(async () => {
    await db.disconnect();
    wsClient.close();
  });

  beforeEach(() => {
    // Reset mocks before each test
    jest.clearAllMocks();
  });

  function setupMockResponses() {
    // Mock Bitrix24 API responses
    mockBitrix24Responses = {
      createContact: {
        data: {
          result: 123,
          time: { start: Date.now(), finish: Date.now() + 100 }
        }
      },
      createLead: {
        data: {
          result: 456,
          time: { start: Date.now(), finish: Date.now() + 100 }
        }
      },
      addActivity: {
        data: {
          result: 789,
          time: { start: Date.now(), finish: Date.now() + 100 }
        }
      }
    };

    // Mock Evolution API responses
    mockEvolutionResponses = {
      sendMessage: {
        success: true,
        messageId: 'evolution_msg_123',
        status: 'sent'
      }
    };

    // Mock external services
    jest.mock('../backend/src/services/bitrix24Client', () => {
      return jest.fn().mockImplementation(() => ({
        createContact: jest.fn().mockResolvedValue({ ID: 123 }),
        createLead: jest.fn().mockResolvedValue({ ID: 456 }),
        addActivity: jest.fn().mockResolvedValue({ ID: 789 })
      }));
    });

    jest.mock('../backend/src/services/evolutionApi', () => {
      return jest.fn().mockImplementation(() => ({
        sendMessage: jest.fn().mockResolvedValue(mockEvolutionResponses.sendMessage)
      }));
    });
  }

  describe('Complete WhatsApp → Bitrix24 Flow', () => {
    it('should process complete customer journey successfully', async () => {
      const testPhoneNumber = '+5511999888777';
      const customerName = 'Carlos Silva';
      const initialMessage = 'Hello! I am interested in your enterprise software solutions. Can you help me?';

      // Step 1: Simulate incoming WhatsApp message webhook
      console.log('Step 1: Incoming WhatsApp message...');
      
      const whatsappWebhook = {
        instanceKey: 'demo_main_instance',
        data: {
          key: {
            remoteJid: `${testPhoneNumber.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: '3EB0123456789ABCDEF'
          },
          message: {
            conversation: initialMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: customerName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(whatsappWebhook)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      
      const { contactId, conversationId, messageId } = webhookResponse.body;
      expect(contactId).toBeDefined();
      expect(conversationId).toBeDefined();
      expect(messageId).toBeDefined();

      // Step 2: Verify contact was created in database
      console.log('Step 2: Verifying contact creation...');
      
      const contactQuery = await db.query(
        'SELECT * FROM contacts WHERE phone_number = $1',
        [testPhoneNumber]
      );
      
      expect(contactQuery.rows).toHaveLength(1);
      expect(contactQuery.rows[0].name).toBe(customerName);
      expect(contactQuery.rows[0].bitrix24_contact_id).toBe('123');

      // Step 3: Verify conversation was created
      console.log('Step 3: Verifying conversation creation...');
      
      const conversationQuery = await db.query(
        'SELECT * FROM conversations WHERE id = $1',
        [conversationId]
      );
      
      expect(conversationQuery.rows).toHaveLength(1);
      expect(conversationQuery.rows[0].status).toBe('active');
      expect(conversationQuery.rows[0].message_count).toBe(1);
      expect(conversationQuery.rows[0].unread_count).toBe(1);

      // Step 4: Verify message was stored
      console.log('Step 4: Verifying message storage...');
      
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [messageId]
      );
      
      expect(messageQuery.rows).toHaveLength(1);
      expect(messageQuery.rows[0].content).toBe(initialMessage);
      expect(messageQuery.rows[0].direction).toBe('inbound');

      // Step 5: Agent views conversation list
      console.log('Step 5: Agent viewing conversations...');
      
      const conversationsResponse = await request(app)
        .get('/api/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(conversationsResponse.body.success).toBe(true);
      const conversations = conversationsResponse.body.data;
      const testConversation = conversations.find(c => c.id === conversationId);
      
      expect(testConversation).toBeDefined();
      expect(testConversation.contact.name).toBe(customerName);
      expect(testConversation.unreadCount).toBe(1);

      // Step 6: Agent views messages
      console.log('Step 6: Agent viewing messages...');
      
      const messagesResponse = await request(app)
        .get(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(messagesResponse.body.success).toBe(true);
      const messages = messagesResponse.body.data;
      
      expect(messages).toHaveLength(1);
      expect(messages[0].content).toBe(initialMessage);
      expect(messages[0].direction).toBe('inbound');

      // Step 7: Agent sends response
      console.log('Step 7: Agent sending response...');
      
      const agentResponse = 'Thank you for your interest! I would be happy to help you with our enterprise solutions. Can you tell me more about your specific requirements?';
      
      const sendMessageResponse = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          content: agentResponse,
          type: 'text'
        })
        .expect(201);

      expect(sendMessageResponse.body.success).toBe(true);
      const outgoingMessageId = sendMessageResponse.body.messageId;

      // Step 8: Verify outgoing message was stored
      console.log('Step 8: Verifying outgoing message storage...');
      
      const outgoingMessageQuery = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [outgoingMessageId]
      );
      
      expect(outgoingMessageQuery.rows).toHaveLength(1);
      expect(outgoingMessageQuery.rows[0].content).toBe(agentResponse);
      expect(outgoingMessageQuery.rows[0].direction).toBe('outbound');
      expect(outgoingMessageQuery.rows[0].whatsapp_message_id).toBe('evolution_msg_123');

      // Step 9: Verify conversation counters updated
      console.log('Step 9: Verifying conversation updates...');
      
      const updatedConversationQuery = await db.query(
        'SELECT * FROM conversations WHERE id = $1',
        [conversationId]
      );
      
      expect(updatedConversationQuery.rows[0].message_count).toBe(2);
      expect(updatedConversationQuery.rows[0].last_agent_message_at).toBeDefined();

      // Step 10: Simulate customer response
      console.log('Step 10: Simulating customer response...');
      
      const customerResponse = 'We are a 200-person tech company looking for a CRM system with WhatsApp integration. Our budget is around $50k annually.';
      
      const customerWebhook = {
        instanceKey: 'demo_main_instance',
        data: {
          key: {
            remoteJid: `${testPhoneNumber.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: '3EB0987654321FEDCBA'
          },
          message: {
            conversation: customerResponse
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: customerName
        }
      };

      const customerWebhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(customerWebhook)
        .expect(200);

      expect(customerWebhookResponse.body.success).toBe(true);
      expect(customerWebhookResponse.body.conversationId).toBe(conversationId);

      // Step 11: Verify final conversation state
      console.log('Step 11: Verifying final state...');
      
      const finalConversationQuery = await db.query(
        'SELECT * FROM conversations WHERE id = $1',
        [conversationId]
      );
      
      expect(finalConversationQuery.rows[0].message_count).toBe(3);
      expect(finalConversationQuery.rows[0].unread_count).toBe(1); // Customer's last message is unread

      // Step 12: Verify all messages are in sequence
      const allMessagesQuery = await db.query(
        'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
        [conversationId]
      );
      
      const allMessages = allMessagesQuery.rows;
      expect(allMessages).toHaveLength(3);
      expect(allMessages[0].content).toBe(initialMessage);
      expect(allMessages[0].direction).toBe('inbound');
      expect(allMessages[1].content).toBe(agentResponse);
      expect(allMessages[1].direction).toBe('outbound');
      expect(allMessages[2].content).toBe(customerResponse);
      expect(allMessages[2].direction).toBe('inbound');

      console.log('✅ Complete WhatsApp → Bitrix24 flow test passed!');
    });
  });

  describe('Real-time Updates', () => {
    it('should broadcast updates via WebSocket', (done) => {
      const testConversationId = '550e8400-e29b-41d4-a716-446655440040';
      let updateReceived = false;

      // Listen for WebSocket updates
      wsClient.on('message', (data) => {
        const message = JSON.parse(data.toString());
        
        if (message.type === 'conversation:updated' && message.data.id === testConversationId) {
          expect(message.data.unreadCount).toBeGreaterThan(0);
          updateReceived = true;
          done();
        }
      });

      // Simulate incoming message that should trigger update
      setTimeout(async () => {
        await request(app)
          .post('/webhook/whatsapp')
          .send({
            instanceKey: 'demo_main_instance',
            data: {
              key: {
                remoteJid: '5511999888777@s.whatsapp.net',
                fromMe: false,
                id: '3EB0REALTIME123'
              },
              message: {
                conversation: 'Real-time test message'
              },
              messageTimestamp: Math.floor(Date.now() / 1000),
              pushName: 'Test User'
            }
          });
      }, 100);

      // Timeout protection
      setTimeout(() => {
        if (!updateReceived) {
          done(new Error('WebSocket update not received within timeout'));
        }
      }, 5000);
    });
  });

  describe('Error Handling', () => {
    it('should handle Bitrix24 API failures gracefully', async () => {
      // Mock Bitrix24 failure
      jest.doMock('../backend/src/services/bitrix24Client', () => {
        return jest.fn().mockImplementation(() => ({
          createContact: jest.fn().mockRejectedValue(new Error('Bitrix24 API unavailable'))
        }));
      });

      const webhookData = {
        instanceKey: 'demo_main_instance',
        data: {
          key: {
            remoteJid: '5511888777666@s.whatsapp.net',
            fromMe: false,
            id: '3EB0ERROR123'
          },
          message: {
            conversation: 'Test message during Bitrix24 outage'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Test User'
        }
      };

      const response = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookData)
        .expect(200);

      // Should still process message even if Bitrix24 fails
      expect(response.body.success).toBe(true);
      expect(response.body.contactId).toBeDefined();
      expect(response.body.messageId).toBeDefined();

      // Verify message was stored despite Bitrix24 failure
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE whatsapp_message_id = $1',
        ['3EB0ERROR123']
      );
      
      expect(messageQuery.rows).toHaveLength(1);
      expect(messageQuery.rows[0].content).toBe('Test message during Bitrix24 outage');
    });

    it('should handle Evolution API failures gracefully', async () => {
      // Mock Evolution API failure
      jest.doMock('../backend/src/services/evolutionApi', () => {
        return jest.fn().mockImplementation(() => ({
          sendMessage: jest.fn().mockRejectedValue(new Error('Evolution API timeout'))
        }));
      });

      // First create a conversation
      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send({
          instanceKey: 'demo_main_instance',
          data: {
            key: {
              remoteJid: '5511777666555@s.whatsapp.net',
              fromMe: false,
              id: '3EB0SETUP123'
            },
            message: {
              conversation: 'Setup message'
            },
            messageTimestamp: Math.floor(Date.now() / 1000)
          }
        });

      const conversationId = webhookResponse.body.conversationId;

      // Try to send response (should fail gracefully)
      const sendResponse = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          content: 'Response that will fail to send',
          type: 'text'
        })
        .expect(500);

      expect(sendResponse.body.success).toBe(false);
      expect(sendResponse.body.error).toContain('Evolution API timeout');

      // Message should still be stored with failed status
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE conversation_id = $1 AND direction = $2 ORDER BY created_at DESC LIMIT 1',
        [conversationId, 'outbound']
      );
      
      expect(messageQuery.rows).toHaveLength(1);
      expect(messageQuery.rows[0].status).toBe('failed');
      expect(messageQuery.rows[0].error_message).toContain('Evolution API timeout');
    });
  });

  describe('Analytics and Metrics', () => {
    it('should track conversation metrics', async () => {
      // Create a test conversation
      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send({
          instanceKey: 'demo_main_instance',
          data: {
            key: {
              remoteJid: '5511666555444@s.whatsapp.net',
              fromMe: false,
              id: '3EB0METRICS123'
            },
            message: {
              conversation: 'Metrics test message'
            },
            messageTimestamp: Math.floor(Date.now() / 1000)
          }
        });

      const conversationId = webhookResponse.body.conversationId;

      // Send agent response
      await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          content: 'Agent response for metrics',
          type: 'text'
        });

      // Check if metrics were recorded
      const metricsQuery = await db.query(
        'SELECT * FROM conversation_metrics WHERE conversation_id = $1',
        [conversationId]
      );

      expect(metricsQuery.rows).toHaveLength(1);
      expect(metricsQuery.rows[0].first_response_time).toBeDefined();
      expect(metricsQuery.rows[0].message_count).toBe(2);
    });
  });
});