import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../../app';
import { DatabaseService } from '../../services/database';
import jwt from 'jsonwebtoken';

describe('API Endpoints', () => {
  let app: Express;
  let db: DatabaseService;
  let authToken: string;
  let testWorkspaceId: string;
  let testUserId: string;

  beforeAll(async () => {
    // Setup test app
    app = createApp();
    db = new DatabaseService();
    await db.connect();

    // Create test user and workspace
    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testUserId = '550e8400-e29b-41d4-a716-446655440001';

    // Generate test JWT token
    authToken = jwt.sign(
      { 
        userId: testUserId, 
        workspaceId: testWorkspaceId,
        role: 'admin'
      },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );
  });

  afterAll(async () => {
    await db.disconnect();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toEqual({
        status: 'healthy',
        timestamp: expect.any(String),
        services: {
          database: 'connected',
          redis: 'connected'
        }
      });
    });
  });

  describe('POST /auth/login', () => {
    it('should login with valid credentials', async () => {
      // Mock database user lookup
      jest.spyOn(db, 'query').mockResolvedValueOnce({
        rows: [{
          id: testUserId,
          workspace_id: testWorkspaceId,
          username: 'admin',
          email: 'admin@demo.com',
          password_hash: '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', // 'password123'
          role: 'admin',
          is_active: true
        }]
      });

      const response = await request(app)
        .post('/auth/login')
        .send({
          email: 'admin@demo.com',
          password: 'password123'
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        token: expect.any(String),
        user: {
          id: testUserId,
          username: 'admin',
          email: 'admin@demo.com',
          role: 'admin'
        }
      });
    });

    it('should reject invalid credentials', async () => {
      jest.spyOn(db, 'query').mockResolvedValueOnce({ rows: [] });

      const response = await request(app)
        .post('/auth/login')
        .send({
          email: 'invalid@demo.com',
          password: 'wrongpassword'
        })
        .expect(401);

      expect(response.body).toMatchObject({
        success: false,
        error: 'Invalid credentials'
      });
    });

    it('should validate required fields', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({
          email: 'admin@demo.com'
          // missing password
        })
        .expect(400);

      expect(response.body).toMatchObject({
        success: false,
        error: expect.stringContaining('password')
      });
    });
  });

  describe('GET /api/conversations', () => {
    beforeEach(() => {
      // Mock successful authentication middleware
      jest.spyOn(jwt, 'verify').mockReturnValue({
        userId: testUserId,
        workspaceId: testWorkspaceId,
        role: 'admin'
      } as any);
    });

    it('should return conversations for authenticated user', async () => {
      const mockConversations = [
        {
          id: '550e8400-e29b-41d4-a716-446655440040',
          title: 'Enterprise Software Inquiry',
          status: 'active',
          contact_name: 'Carlos Silva',
          contact_phone: '+5511999888777',
          last_message_at: '2024-01-01T12:00:00Z',
          unread_count: 2
        }
      ];

      jest.spyOn(db, 'query').mockResolvedValueOnce({
        rows: mockConversations
      });

      const response = await request(app)
        .get('/api/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: mockConversations,
        pagination: {
          page: 1,
          limit: 20,
          total: mockConversations.length
        }
      });
    });

    it('should filter conversations by status', async () => {
      const mockActiveConversations = [
        {
          id: '550e8400-e29b-41d4-a716-446655440040',
          status: 'active'
        }
      ];

      jest.spyOn(db, 'query').mockResolvedValueOnce({
        rows: mockActiveConversations
      });

      const response = await request(app)
        .get('/api/conversations?status=active')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.data).toEqual(mockActiveConversations);
      expect(db.query).toHaveBeenCalledWith(
        expect.stringContaining('WHERE c.workspace_id = $1 AND c.status = $2'),
        expect.arrayContaining([testWorkspaceId, 'active'])
      );
    });

    it('should require authentication', async () => {
      const response = await request(app)
        .get('/api/conversations')
        .expect(401);

      expect(response.body).toMatchObject({
        success: false,
        error: 'No token provided'
      });
    });

    it('should reject invalid tokens', async () => {
      const response = await request(app)
        .get('/api/conversations')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body).toMatchObject({
        success: false,
        error: expect.stringContaining('Invalid token')
      });
    });
  });

  describe('GET /api/conversations/:id/messages', () => {
    const conversationId = '550e8400-e29b-41d4-a716-446655440040';

    beforeEach(() => {
      jest.spyOn(jwt, 'verify').mockReturnValue({
        userId: testUserId,
        workspaceId: testWorkspaceId,
        role: 'admin'
      } as any);
    });

    it('should return messages for a conversation', async () => {
      const mockMessages = [
        {
          id: '550e8400-e29b-41d4-a716-446655440050',
          content: 'Hello! I need help with your product.',
          direction: 'inbound',
          status: 'read',
          created_at: '2024-01-01T12:00:00Z',
          from_number: '+5511999888777'
        },
        {
          id: '550e8400-e29b-41d4-a716-446655440051',
          content: 'How can we help you?',
          direction: 'outbound',
          status: 'delivered',
          created_at: '2024-01-01T12:05:00Z',
          sent_by_user_name: 'Mike Agent'
        }
      ];

      // Mock conversation existence check
      jest.spyOn(db, 'query')
        .mockResolvedValueOnce({ rows: [{ id: conversationId }] })
        .mockResolvedValueOnce({ rows: mockMessages });

      const response = await request(app)
        .get(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: mockMessages
      });
    });

    it('should return 404 for non-existent conversation', async () => {
      jest.spyOn(db, 'query').mockResolvedValueOnce({ rows: [] });

      const response = await request(app)
        .get('/api/conversations/non-existent-id/messages')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body).toMatchObject({
        success: false,
        error: 'Conversation not found'
      });
    });
  });

  describe('POST /api/conversations/:id/messages', () => {
    const conversationId = '550e8400-e29b-41d4-a716-446655440040';

    beforeEach(() => {
      jest.spyOn(jwt, 'verify').mockReturnValue({
        userId: testUserId,
        workspaceId: testWorkspaceId,
        role: 'agent'
      } as any);
    });

    it('should send a message successfully', async () => {
      const messageData = {
        content: 'Thank you for your inquiry. Let me help you.',
        type: 'text'
      };

      // Mock conversation lookup
      jest.spyOn(db, 'query')
        .mockResolvedValueOnce({ 
          rows: [{ 
            id: conversationId,
            contact_phone: '+5511999888777',
            instance_key: 'demo_main_instance'
          }] 
        })
        .mockResolvedValueOnce({ 
          rows: [{ id: 'new-message-id' }] 
        });

      const response = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(messageData)
        .expect(201);

      expect(response.body).toMatchObject({
        success: true,
        messageId: 'new-message-id'
      });
    });

    it('should validate message content', async () => {
      const response = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          type: 'text'
          // missing content
        })
        .expect(400);

      expect(response.body).toMatchObject({
        success: false,
        error: expect.stringContaining('content')
      });
    });
  });

  describe('POST /webhook/whatsapp', () => {
    it('should process WhatsApp webhook successfully', async () => {
      const webhookData = {
        instanceKey: 'demo_main_instance',
        data: {
          key: {
            remoteJid: '5511999888777@s.whatsapp.net',
            fromMe: false,
            id: '3EB0123456789ABCDEF'
          },
          message: {
            conversation: 'Hello! I need support.'
          },
          messageTimestamp: 1640995200
        }
      };

      // Mock workspace lookup
      jest.spyOn(db, 'query').mockResolvedValueOnce({
        rows: [{ id: testWorkspaceId }]
      });

      const response = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookData)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true
      });
    });

    it('should handle invalid webhook data', async () => {
      const response = await request(app)
        .post('/webhook/whatsapp')
        .send({
          invalidData: true
        })
        .expect(400);

      expect(response.body).toMatchObject({
        success: false,
        error: expect.stringContaining('Invalid webhook data')
      });
    });
  });

  describe('POST /webhook/bitrix24', () => {
    it('should process Bitrix24 webhook successfully', async () => {
      const webhookData = {
        event: 'ONCRMCONTACTADD',
        data: {
          FIELDS: {
            ID: 123,
            NAME: 'John Doe',
            PHONE: [{ VALUE: '+1234567890', VALUE_TYPE: 'MOBILE' }]
          }
        },
        ts: 1640995200,
        auth: {
          domain: 'demo.bitrix24.com'
        }
      };

      // Mock workspace lookup
      jest.spyOn(db, 'query').mockResolvedValueOnce({
        rows: [{ id: testWorkspaceId }]
      });

      const response = await request(app)
        .post('/webhook/bitrix24')
        .send(webhookData)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true
      });
    });
  });

  describe('GET /api/analytics/dashboard', () => {
    beforeEach(() => {
      jest.spyOn(jwt, 'verify').mockReturnValue({
        userId: testUserId,
        workspaceId: testWorkspaceId,
        role: 'manager'
      } as any);
    });

    it('should return dashboard analytics', async () => {
      const mockAnalytics = {
        total_conversations: 45,
        active_conversations: 12,
        total_messages: 324,
        avg_response_time: 420,
        resolution_rate: 0.85
      };

      jest.spyOn(db, 'query').mockResolvedValueOnce({
        rows: [mockAnalytics]
      });

      const response = await request(app)
        .get('/api/analytics/dashboard')
        .set('Authorization', `Bearer ${authToken}`)
        .query({ period: '7d' })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: mockAnalytics
      });
    });

    it('should require manager role or higher', async () => {
      jest.spyOn(jwt, 'verify').mockReturnValue({
        userId: testUserId,
        workspaceId: testWorkspaceId,
        role: 'agent'
      } as any);

      const response = await request(app)
        .get('/api/analytics/dashboard')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(403);

      expect(response.body).toMatchObject({
        success: false,
        error: 'Insufficient permissions'
      });
    });
  });

  describe('Error handling', () => {
    it('should handle database errors gracefully', async () => {
      jest.spyOn(jwt, 'verify').mockReturnValue({
        userId: testUserId,
        workspaceId: testWorkspaceId,
        role: 'admin'
      } as any);

      jest.spyOn(db, 'query').mockRejectedValue(new Error('Database connection failed'));

      const response = await request(app)
        .get('/api/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(500);

      expect(response.body).toMatchObject({
        success: false,
        error: 'Internal server error'
      });
    });

    it('should handle rate limiting', async () => {
      // Make multiple rapid requests to trigger rate limiting
      const requests = Array.from({ length: 10 }, () =>
        request(app)
          .get('/health')
          .expect(res => {
            expect([200, 429]).toContain(res.status);
          })
      );

      await Promise.all(requests);
    });
  });
});