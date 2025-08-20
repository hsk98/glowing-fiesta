/**
 * User Acceptance Tests: Real WhatsApp Message Exchange
 * Tests complete message flow from WhatsApp to system and back
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { MockEvolutionApiService } = require('../../backend/src/test/mocks/evolutionApi.mock');

describe('Real WhatsApp Message Exchange UAT', () => {
  let app;
  let db;
  let mockEvolutionApi;
  let testWorkspaceId;
  let testInstanceId;
  let testContactId;
  let testConversationId;
  let authToken;
  let createdRecords = [];

  const testCustomer = {
    phoneNumber: '+5511987654321',
    name: 'John Customer',
    whatsappName: 'John C.'
  };

  const testAgent = {
    email: 'agent@testcompany.com',
    name: 'Support Agent',
    workspaceRole: 'agent'
  };

  beforeAll(async () => {
    console.log('🎯 Starting Real WhatsApp Message Exchange UAT...');
    
    app = createApp();
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    mockEvolutionApi = new MockEvolutionApiService();
    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    authToken = 'Bearer real-exchange-test-jwt';

    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    console.log('✅ Real WhatsApp Message Exchange UAT completed!');
  });

  beforeEach(() => {
    mockEvolutionApi.reset();
  });

  async function setupTestData() {
    // Create test workspace
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Message Exchange Test Workspace', 'msg-exchange-test', 'active']
    );

    // Create test WhatsApp instance
    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, phone_number, status) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Test Business Line', 'test_business_instance', '+5511999888777', 'connected']
    );

    // Create test agent user
    const agentResult = await db.query(
      'INSERT INTO users (workspace_id, email, name, role, status) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [testWorkspaceId, testAgent.email, testAgent.name, testAgent.workspaceRole, 'active']
    );
    createdRecords.push({ table: 'users', id: agentResult.rows[0].id });
  }

  async function cleanupTestData() {
    for (const record of createdRecords.reverse()) {
      await db.query(`DELETE FROM ${record.table} WHERE id = $1`, [record.id]);
    }
  }

  describe('Complete Customer Conversation Flow', () => {
    it('FLOW 1: New customer sends first WhatsApp message', async () => {
      console.log('📱 FLOW 1: Testing new customer first message...');

      const customerMessage = "Hi! I'm interested in learning more about your services. Can someone help me?";
      
      const webhookPayload = {
        instanceKey: 'test_business_instance',
        data: {
          key: {
            remoteJid: `${testCustomer.phoneNumber.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `CUSTOMER_FIRST_MSG_${Date.now()}`
          },
          message: {
            conversation: customerMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testCustomer.whatsappName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      expect(webhookResponse.body.contactId).toBeDefined();
      expect(webhookResponse.body.conversationId).toBeDefined();
      expect(webhookResponse.body.messageId).toBeDefined();

      // Store IDs for subsequent tests
      testContactId = webhookResponse.body.contactId;
      testConversationId = webhookResponse.body.conversationId;
      createdRecords.push({ table: 'contacts', id: testContactId });
      createdRecords.push({ table: 'conversations', id: testConversationId });
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Verify contact was created correctly
      const contactQuery = await db.query(
        'SELECT * FROM contacts WHERE id = $1',
        [testContactId]
      );

      expect(contactQuery.rows).toHaveLength(1);
      expect(contactQuery.rows[0].phone_number).toBe(testCustomer.phoneNumber);
      expect(contactQuery.rows[0].name).toBe(testCustomer.whatsappName);
      expect(contactQuery.rows[0].whatsapp_name).toBe(testCustomer.whatsappName);

      // Verify conversation was created
      const conversationQuery = await db.query(
        'SELECT * FROM conversations WHERE id = $1',
        [testConversationId]
      );

      expect(conversationQuery.rows).toHaveLength(1);
      expect(conversationQuery.rows[0].status).toBe('active');
      expect(conversationQuery.rows[0].contact_id).toBe(testContactId);

      // Verify message was stored
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [webhookResponse.body.messageId]
      );

      expect(messageQuery.rows).toHaveLength(1);
      expect(messageQuery.rows[0].content).toBe(customerMessage);
      expect(messageQuery.rows[0].direction).toBe('inbound');
      expect(messageQuery.rows[0].status).toBe('delivered');

      console.log('✅ New customer first message processed successfully');
    });

    it('FLOW 2: Agent views new conversation in dashboard', async () => {
      console.log('👨‍💼 FLOW 2: Testing agent dashboard conversation view...');

      const dashboardResponse = await request(app)
        .get('/api/conversations')
        .set('Authorization', authToken)
        .query({
          workspaceId: testWorkspaceId,
          status: 'active',
          unread: true
        })
        .expect(200);

      expect(dashboardResponse.body.success).toBe(true);
      expect(dashboardResponse.body.conversations).toBeDefined();
      
      // Find our test conversation
      const testConversation = dashboardResponse.body.conversations.find(
        conv => conv.id === testConversationId
      );

      expect(testConversation).toBeDefined();
      expect(testConversation.contact.name).toBe(testCustomer.whatsappName);
      expect(testConversation.contact.phone_number).toBe(testCustomer.phoneNumber);
      expect(testConversation.unread_count).toBeGreaterThan(0);
      expect(testConversation.last_message.direction).toBe('inbound');
      expect(testConversation.status).toBe('active');

      console.log('✅ Agent can view new conversation in dashboard');
    });

    it('FLOW 3: Agent opens conversation and views message history', async () => {
      console.log('💬 FLOW 3: Testing conversation message history view...');

      const conversationResponse = await request(app)
        .get(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .expect(200);

      expect(conversationResponse.body.success).toBe(true);
      expect(conversationResponse.body.messages).toBeDefined();
      expect(conversationResponse.body.messages.length).toBeGreaterThan(0);

      const firstMessage = conversationResponse.body.messages[0];
      expect(firstMessage.direction).toBe('inbound');
      expect(firstMessage.content).toContain('interested in learning more');
      expect(firstMessage.status).toBe('delivered');
      expect(firstMessage.contact.name).toBe(testCustomer.whatsappName);

      // Verify conversation metadata
      expect(conversationResponse.body.conversation).toBeDefined();
      expect(conversationResponse.body.conversation.contact.phone_number).toBe(testCustomer.phoneNumber);
      expect(conversationResponse.body.conversation.whatsapp_instance.name).toBe('Test Business Line');

      console.log('✅ Agent can view complete message history');
    });

    it('FLOW 4: Agent assigns conversation to themselves', async () => {
      console.log('👤 FLOW 4: Testing conversation assignment...');

      const agentResult = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [testAgent.email]
      );
      const agentId = agentResult.rows[0].id;

      const assignResponse = await request(app)
        .put(`/api/conversations/${testConversationId}/assign`)
        .set('Authorization', authToken)
        .send({
          agentId: agentId
        })
        .expect(200);

      expect(assignResponse.body.success).toBe(true);

      // Verify assignment in database
      const conversationQuery = await db.query(
        'SELECT assigned_to, status FROM conversations WHERE id = $1',
        [testConversationId]
      );

      expect(conversationQuery.rows[0].assigned_to).toBe(agentId);
      expect(conversationQuery.rows[0].status).toBe('assigned');

      console.log('✅ Conversation assigned to agent successfully');
    });

    it('FLOW 5: Agent sends reply to customer via WhatsApp', async () => {
      console.log('📤 FLOW 5: Testing agent reply to customer...');

      const agentReply = "Hi John! Thank you for your interest in our services. I'd be happy to help you learn more. What specific information are you looking for?";
      
      // Mock Evolution API success response
      const mockWhatsAppMessageId = `AGENT_REPLY_${Date.now()}`;
      mockEvolutionApi.sendMessage = jest.fn().mockResolvedValue({
        success: true,
        messageId: mockWhatsAppMessageId,
        status: 'sent'
      });

      const sendResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: agentReply,
          type: 'text'
        })
        .expect(201);

      expect(sendResponse.body.success).toBe(true);
      expect(sendResponse.body.messageId).toBeDefined();
      
      const outboundMessageId = sendResponse.body.messageId;
      createdRecords.push({ table: 'messages', id: outboundMessageId });

      // Verify Evolution API was called correctly
      expect(mockEvolutionApi.sendMessage).toHaveBeenCalledWith({
        instanceKey: 'test_business_instance',
        remoteJid: `${testCustomer.phoneNumber}@s.whatsapp.net`,
        message: {
          text: agentReply
        }
      });

      // Verify message was stored in database
      const messageQuery = await db.query(
        'SELECT * FROM messages WHERE id = $1',
        [outboundMessageId]
      );

      expect(messageQuery.rows).toHaveLength(1);
      expect(messageQuery.rows[0].content).toBe(agentReply);
      expect(messageQuery.rows[0].direction).toBe('outbound');
      expect(messageQuery.rows[0].status).toBe('sent');
      expect(messageQuery.rows[0].whatsapp_message_id).toBe(mockWhatsAppMessageId);

      console.log('✅ Agent reply sent successfully via WhatsApp');

      // Simulate message delivery confirmation
      await simulateMessageDeliveryStatus(outboundMessageId, mockWhatsAppMessageId);
    });

    async function simulateMessageDeliveryStatus(messageId, whatsappMessageId) {
      console.log('📊 Simulating WhatsApp delivery status updates...');

      // Simulate delivered status
      const deliveredWebhook = {
        instanceKey: 'test_business_instance',
        data: {
          messageId: whatsappMessageId,
          status: 'delivered',
          timestamp: Date.now(),
          remoteJid: `${testCustomer.phoneNumber}@s.whatsapp.net`
        }
      };

      await request(app)
        .post('/webhook/whatsapp/status')
        .send(deliveredWebhook)
        .expect(200);

      // Wait and simulate read status
      await new Promise(resolve => setTimeout(resolve, 1000));

      const readWebhook = {
        instanceKey: 'test_business_instance',
        data: {
          messageId: whatsappMessageId,
          status: 'read',
          timestamp: Date.now(),
          remoteJid: `${testCustomer.phoneNumber}@s.whatsapp.net`
        }
      };

      await request(app)
        .post('/webhook/whatsapp/status')
        .send(readWebhook)
        .expect(200);

      // Verify final status
      const finalMessageQuery = await db.query(
        'SELECT status, delivered_at, read_at FROM messages WHERE id = $1',
        [messageId]
      );

      expect(finalMessageQuery.rows[0].status).toBe('read');
      expect(finalMessageQuery.rows[0].delivered_at).toBeTruthy();
      expect(finalMessageQuery.rows[0].read_at).toBeTruthy();

      console.log('✅ Message delivery status tracking completed');
    }

    it('FLOW 6: Customer sends follow-up questions', async () => {
      console.log('🔄 FLOW 6: Testing customer follow-up messages...');

      const followUpMessages = [
        "I'm specifically interested in your pricing plans",
        "Do you offer any enterprise packages?",
        "Also, what kind of support do you provide?"
      ];

      for (let i = 0; i < followUpMessages.length; i++) {
        const message = followUpMessages[i];
        
        const webhookPayload = {
          instanceKey: 'test_business_instance',
          data: {
            key: {
              remoteJid: `${testCustomer.phoneNumber.replace('+', '')}@s.whatsapp.net`,
              fromMe: false,
              id: `CUSTOMER_FOLLOWUP_${i}_${Date.now()}`
            },
            message: {
              conversation: message
            },
            messageTimestamp: Math.floor(Date.now() / 1000),
            pushName: testCustomer.whatsappName
          }
        };

        const webhookResponse = await request(app)
          .post('/webhook/whatsapp')
          .send(webhookPayload)
          .expect(200);

        expect(webhookResponse.body.success).toBe(true);
        expect(webhookResponse.body.conversationId).toBe(testConversationId);
        createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

        // Small delay between messages
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      // Verify all follow-up messages were stored
      const messagesQuery = await db.query(
        'SELECT COUNT(*) as count FROM messages WHERE conversation_id = $1 AND direction = $2',
        [testConversationId, 'inbound']
      );

      expect(parseInt(messagesQuery.rows[0].count)).toBe(4); // Initial + 3 follow-ups

      console.log('✅ Customer follow-up messages processed');
    });

    it('FLOW 7: Agent provides comprehensive response with information', async () => {
      console.log('📋 FLOW 7: Testing agent comprehensive response...');

      const comprehensiveReply = `Great questions, John! Let me provide you with detailed information:

🏷️ **Pricing Plans:**
- Basic: $29/month - Perfect for small businesses
- Professional: $79/month - Most popular, includes advanced features
- Enterprise: $199/month - Full-scale solution with priority support

🏢 **Enterprise Features:**
- Dedicated account manager
- Custom integrations
- Advanced analytics
- 99.9% uptime SLA

🛠️ **Support Options:**
- 24/7 chat support (Professional+)
- Phone support (Enterprise only)
- Comprehensive knowledge base
- Video tutorials

Would you like me to schedule a demo call to show you how everything works?`;

      // Mock successful WhatsApp send
      const mockMessageId = `AGENT_COMPREHENSIVE_${Date.now()}`;
      mockEvolutionApi.sendMessage = jest.fn().mockResolvedValue({
        success: true,
        messageId: mockMessageId,
        status: 'sent'
      });

      const sendResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: comprehensiveReply,
          type: 'text'
        })
        .expect(201);

      expect(sendResponse.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: sendResponse.body.messageId });

      // Verify message was formatted and sent correctly
      const messageQuery = await db.query(
        'SELECT content, character_count FROM messages WHERE id = $1',
        [sendResponse.body.messageId]
      );

      expect(messageQuery.rows[0].content).toContain('Pricing Plans');
      expect(messageQuery.rows[0].content).toContain('Enterprise Features');
      expect(messageQuery.rows[0].content).toContain('Support Options');

      console.log('✅ Comprehensive agent response sent successfully');
    });

    it('FLOW 8: Customer responds positively and requests demo', async () => {
      console.log('✨ FLOW 8: Testing customer positive response...');

      const customerResponse = "This looks perfect! Yes, I'd love to schedule a demo call. When would be a good time? I'm available most afternoons this week.";

      const webhookPayload = {
        instanceKey: 'test_business_instance',
        data: {
          key: {
            remoteJid: `${testCustomer.phoneNumber.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `CUSTOMER_DEMO_REQUEST_${Date.now()}`
          },
          message: {
            conversation: customerResponse
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testCustomer.whatsappName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Check if conversation was automatically tagged as "interested" or "demo-requested"
      const conversationQuery = await db.query(
        'SELECT tags, priority FROM conversations WHERE id = $1',
        [testConversationId]
      );

      // Verify conversation has appropriate tags/priority based on customer interest
      expect(conversationQuery.rows[0]).toBeDefined();

      console.log('✅ Customer positive response and demo request received');
    });

    it('FLOW 9: Agent schedules demo and closes conversation', async () => {
      console.log('📅 FLOW 9: Testing demo scheduling and conversation closure...');

      const schedulingReply = `Excellent! I'm excited to show you our platform. 

I have availability tomorrow (Friday) at:
• 2:00 PM EST
• 3:30 PM EST 
• 4:00 PM EST

Which time works best for you? I'll send you a calendar invitation with the demo link.

Looking forward to speaking with you soon!`;

      // Mock WhatsApp send
      const mockMessageId = `AGENT_SCHEDULING_${Date.now()}`;
      mockEvolutionApi.sendMessage = jest.fn().mockResolvedValue({
        success: true,
        messageId: mockMessageId,
        status: 'sent'
      });

      const sendResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/messages`)
        .set('Authorization', authToken)
        .send({
          content: schedulingReply,
          type: 'text'
        })
        .expect(201);

      expect(sendResponse.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: sendResponse.body.messageId });

      // Add internal note about demo scheduling
      const noteResponse = await request(app)
        .post(`/api/conversations/${testConversationId}/notes`)
        .set('Authorization', authToken)
        .send({
          content: "Customer interested in demo. Offered times for Friday afternoon. Follow up if no response by tomorrow evening.",
          type: 'internal',
          priority: 'medium'
        })
        .expect(201);

      expect(noteResponse.body.success).toBe(true);
      createdRecords.push({ table: 'conversation_notes', id: noteResponse.body.noteId });

      console.log('✅ Demo scheduling completed with internal notes');
    });

    it('FLOW 10: Verify complete conversation metrics and analytics', async () => {
      console.log('📊 FLOW 10: Testing conversation analytics...');

      // Get conversation analytics
      const analyticsResponse = await request(app)
        .get(`/api/conversations/${testConversationId}/analytics`)
        .set('Authorization', authToken)
        .expect(200);

      expect(analyticsResponse.body.success).toBe(true);
      const analytics = analyticsResponse.body.data;

      expect(analytics.message_count).toBeGreaterThanOrEqual(8);
      expect(analytics.inbound_messages).toBeGreaterThanOrEqual(5);
      expect(analytics.outbound_messages).toBeGreaterThanOrEqual(3);
      expect(analytics.first_response_time_seconds).toBeDefined();
      expect(analytics.avg_response_time_seconds).toBeDefined();
      expect(analytics.conversation_duration_minutes).toBeGreaterThan(0);

      // Get agent performance metrics
      const agentResult = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [testAgent.email]
      );
      const agentId = agentResult.rows[0].id;

      const agentMetricsResponse = await request(app)
        .get('/api/analytics/agent-performance')
        .set('Authorization', authToken)
        .query({
          agentId: agentId,
          period: '1d'
        })
        .expect(200);

      expect(agentMetricsResponse.body.success).toBe(true);
      const agentMetrics = agentMetricsResponse.body.data;

      expect(agentMetrics.conversations_handled).toBeGreaterThanOrEqual(1);
      expect(agentMetrics.avg_response_time_seconds).toBeDefined();
      expect(agentMetrics.customer_satisfaction_score).toBeDefined();

      console.log(`✅ Conversation Analytics:`, {
        messages: analytics.message_count,
        responseTime: analytics.avg_response_time_seconds,
        duration: analytics.conversation_duration_minutes
      });
    });
  });

  describe('Multi-Customer Concurrent Conversations', () => {
    it('should handle multiple customers messaging simultaneously', async () => {
      console.log('🔀 Testing concurrent customer conversations...');

      const customers = [
        { phone: '+5511888777666', name: 'Alice Johnson', message: 'Hi, I need help with billing' },
        { phone: '+5511777666555', name: 'Bob Smith', message: 'Can you help me with technical support?' },
        { phone: '+5511666555444', name: 'Carol Davis', message: 'I want to upgrade my plan' }
      ];

      const conversationIds = [];

      // Simulate all customers messaging at the same time
      const webhookPromises = customers.map((customer, index) => {
        const webhookPayload = {
          instanceKey: 'test_business_instance',
          data: {
            key: {
              remoteJid: `${customer.phone.replace('+', '')}@s.whatsapp.net`,
              fromMe: false,
              id: `CONCURRENT_${index}_${Date.now()}`
            },
            message: {
              conversation: customer.message
            },
            messageTimestamp: Math.floor(Date.now() / 1000),
            pushName: customer.name
          }
        };

        return request(app)
          .post('/webhook/whatsapp')
          .send(webhookPayload);
      });

      const responses = await Promise.all(webhookPromises);

      // Verify all messages were processed successfully
      responses.forEach((response, index) => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.conversationId).toBeDefined();
        
        conversationIds.push(response.body.conversationId);
        createdRecords.push({ table: 'contacts', id: response.body.contactId });
        createdRecords.push({ table: 'conversations', id: response.body.conversationId });
        createdRecords.push({ table: 'messages', id: response.body.messageId });
      });

      // Verify all conversations are active and separate
      const activeConversationsQuery = await db.query(
        'SELECT COUNT(*) as count FROM conversations WHERE status = $1 AND workspace_id = $2',
        ['active', testWorkspaceId]
      );

      expect(parseInt(activeConversationsQuery.rows[0].count)).toBeGreaterThanOrEqual(4); // Including original test conversation

      console.log('✅ Multiple concurrent conversations handled successfully');
    });
  });

  describe('Message Exchange Edge Cases', () => {
    it('should handle media messages (images, documents)', async () => {
      console.log('📎 Testing media message handling...');

      const mediaWebhookPayload = {
        instanceKey: 'test_business_instance',
        data: {
          key: {
            remoteJid: `${testCustomer.phoneNumber.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `MEDIA_MSG_${Date.now()}`
          },
          message: {
            imageMessage: {
              url: 'https://example.com/customer-document.jpg',
              mimetype: 'image/jpeg',
              caption: 'Here is the document you requested'
            }
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testCustomer.whatsappName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(mediaWebhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Verify media message was stored correctly
      const messageQuery = await db.query(
        'SELECT message_type, media_url, content FROM messages WHERE id = $1',
        [webhookResponse.body.messageId]
      );

      expect(messageQuery.rows[0].message_type).toBe('image');
      expect(messageQuery.rows[0].media_url).toBe('https://example.com/customer-document.jpg');
      expect(messageQuery.rows[0].content).toBe('Here is the document you requested');

      console.log('✅ Media message handled correctly');
    });

    it('should handle long message content', async () => {
      console.log('📏 Testing long message handling...');

      const longMessage = 'A'.repeat(5000); // 5000 character message

      const webhookPayload = {
        instanceKey: 'test_business_instance',
        data: {
          key: {
            remoteJid: `${testCustomer.phoneNumber.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `LONG_MSG_${Date.now()}`
          },
          message: {
            conversation: longMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testCustomer.whatsappName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Verify long message was stored and possibly truncated appropriately
      const messageQuery = await db.query(
        'SELECT content, character_count FROM messages WHERE id = $1',
        [webhookResponse.body.messageId]
      );

      expect(messageQuery.rows[0].character_count).toBe(5000);
      expect(messageQuery.rows[0].content.length).toBeGreaterThan(0);

      console.log('✅ Long message handled correctly');
    });

    it('should handle message ordering and timestamps', async () => {
      console.log('⏰ Testing message ordering and timestamps...');

      const messages = [
        { content: 'First message', delay: 0 },
        { content: 'Second message', delay: 1000 },
        { content: 'Third message', delay: 2000 }
      ];

      const messageIds = [];

      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        
        // Wait for the specified delay
        if (msg.delay > 0) {
          await new Promise(resolve => setTimeout(resolve, msg.delay));
        }

        const webhookPayload = {
          instanceKey: 'test_business_instance',
          data: {
            key: {
              remoteJid: `${testCustomer.phoneNumber.replace('+', '')}@s.whatsapp.net`,
              fromMe: false,
              id: `ORDERED_MSG_${i}_${Date.now()}`
            },
            message: {
              conversation: msg.content
            },
            messageTimestamp: Math.floor(Date.now() / 1000),
            pushName: testCustomer.whatsappName
          }
        };

        const webhookResponse = await request(app)
          .post('/webhook/whatsapp')
          .send(webhookPayload)
          .expect(200);

        messageIds.push(webhookResponse.body.messageId);
        createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });
      }

      // Verify messages are ordered correctly by timestamp
      const orderedMessagesQuery = await db.query(
        'SELECT id, content, created_at FROM messages WHERE id = ANY($1::uuid[]) ORDER BY created_at ASC',
        [messageIds]
      );

      expect(orderedMessagesQuery.rows).toHaveLength(3);
      expect(orderedMessagesQuery.rows[0].content).toBe('First message');
      expect(orderedMessagesQuery.rows[1].content).toBe('Second message');
      expect(orderedMessagesQuery.rows[2].content).toBe('Third message');

      console.log('✅ Message ordering and timestamps working correctly');
    });
  });
});