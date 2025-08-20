import { MessageProcessor } from '../messageProcessor';
import { DatabaseService } from '../database';
import { Bitrix24Client } from '../bitrix24Client';
import { EvolutionApiService } from '../evolutionApi';
import { RedisService } from '../redis';

// Mock external services
jest.mock('../bitrix24Client');
jest.mock('../evolutionApi');
jest.mock('../redis');

const MockedBitrix24Client = Bitrix24Client as jest.MockedClass<typeof Bitrix24Client>;
const MockedEvolutionApi = EvolutionApiService as jest.MockedClass<typeof EvolutionApiService>;
const MockedRedisService = RedisService as jest.MockedClass<typeof RedisService>;

describe('MessageProcessor Integration Tests', () => {
  let messageProcessor: MessageProcessor;
  let mockBitrix24: jest.Mocked<Bitrix24Client>;
  let mockEvolutionApi: jest.Mocked<EvolutionApiService>;
  let mockRedis: jest.Mocked<RedisService>;
  let db: DatabaseService;

  const mockWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
  const mockContactId = '550e8400-e29b-41d4-a716-446655440030';
  const mockConversationId = '550e8400-e29b-41d4-a716-446655440040';
  const mockInstanceId = '550e8400-e29b-41d4-a716-446655440010';

  beforeEach(async () => {
    // Setup mocks
    mockBitrix24 = {
      createContact: jest.fn(),
      updateContact: jest.fn(),
      findContacts: jest.fn(),
      createLead: jest.fn(),
      createDeal: jest.fn(),
      addActivity: jest.fn()
    } as any;

    mockEvolutionApi = {
      sendMessage: jest.fn(),
      getInstance: jest.fn(),
      getMessages: jest.fn()
    } as any;

    mockRedis = {
      get: jest.fn(),
      set: jest.fn(),
      publish: jest.fn(),
      subscribe: jest.fn()
    } as any;

    MockedBitrix24Client.mockImplementation(() => mockBitrix24);
    MockedEvolutionApi.mockImplementation(() => mockEvolutionApi);
    MockedRedisService.mockImplementation(() => mockRedis);

    db = new DatabaseService();
    await db.connect();

    messageProcessor = new MessageProcessor({
      db,
      redis: mockRedis,
      bitrix24: mockBitrix24,
      evolutionApi: mockEvolutionApi
    });
  });

  afterEach(async () => {
    await db.disconnect();
    jest.clearAllMocks();
  });

  describe('processIncomingMessage', () => {
    const mockIncomingMessage = {
      instanceKey: 'demo_main_instance',
      data: {
        key: {
          remoteJid: '5511999888777@s.whatsapp.net',
          fromMe: false,
          id: '3EB0123456789ABCDEF'
        },
        message: {
          conversation: 'Hello! I need help with your product.'
        },
        messageTimestamp: 1640995200,
        pushName: 'Carlos Silva'
      }
    };

    it('should process new message from existing contact', async () => {
      // Mock existing contact in database
      const mockContact = {
        id: mockContactId,
        workspace_id: mockWorkspaceId,
        phone_number: '+5511999888777',
        name: 'Carlos Silva',
        bitrix24_contact_id: '123'
      };

      // Mock existing conversation
      const mockConversation = {
        id: mockConversationId,
        workspace_id: mockWorkspaceId,
        contact_id: mockContactId,
        whatsapp_instance_id: mockInstanceId,
        status: 'active',
        message_count: 5
      };

      // Setup database mocks
      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('SELECT * FROM contacts')) {
          return { rows: [mockContact] };
        }
        if (query.includes('SELECT * FROM conversations')) {
          return { rows: [mockConversation] };
        }
        if (query.includes('INSERT INTO messages')) {
          return { rows: [{ id: 'new-message-id' }] };
        }
        return { rows: [] };
      });

      // Mock Bitrix24 activity creation
      mockBitrix24.addActivity.mockResolvedValue({ ID: 789 });

      const result = await messageProcessor.processIncomingMessage(mockIncomingMessage);

      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();
      expect(result.contactId).toBe(mockContactId);
      expect(result.conversationId).toBe(mockConversationId);

      // Verify Bitrix24 activity was created
      expect(mockBitrix24.addActivity).toHaveBeenCalledWith({
        OWNER_TYPE_ID: 3, // Contact
        OWNER_ID: '123',
        TYPE_ID: 2, // Email
        SUBJECT: 'WhatsApp Message',
        DESCRIPTION: 'Hello! I need help with your product.',
        DIRECTION: 2, // Incoming
        COMMUNICATIONS: [{
          TYPE: 'PHONE',
          VALUE: '+5511999888777'
        }]
      });

      // Verify Redis notification
      expect(mockRedis.publish).toHaveBeenCalledWith(
        `workspace:${mockWorkspaceId}:messages`,
        expect.stringContaining(mockConversationId)
      );
    });

    it('should create new contact and conversation for unknown number', async () => {
      const mockNewMessage = {
        ...mockIncomingMessage,
        data: {
          ...mockIncomingMessage.data,
          key: {
            ...mockIncomingMessage.data.key,
            remoteJid: '5511888777666@s.whatsapp.net'
          }
        }
      };

      // Mock no existing contact
      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('SELECT * FROM contacts')) {
          return { rows: [] };
        }
        if (query.includes('INSERT INTO contacts')) {
          return { rows: [{ id: 'new-contact-id' }] };
        }
        if (query.includes('INSERT INTO conversations')) {
          return { rows: [{ id: 'new-conversation-id' }] };
        }
        if (query.includes('INSERT INTO messages')) {
          return { rows: [{ id: 'new-message-id' }] };
        }
        return { rows: [] };
      });

      // Mock Bitrix24 contact creation
      mockBitrix24.createContact.mockResolvedValue({ ID: 456 });
      mockBitrix24.createLead.mockResolvedValue({ ID: 789 });

      const result = await messageProcessor.processIncomingMessage(mockNewMessage);

      expect(result.success).toBe(true);
      expect(result.contactId).toBe('new-contact-id');
      expect(result.conversationId).toBe('new-conversation-id');

      // Verify Bitrix24 contact creation
      expect(mockBitrix24.createContact).toHaveBeenCalledWith({
        NAME: mockNewMessage.data.pushName,
        PHONE: [{ VALUE: '+5511888777666', VALUE_TYPE: 'MOBILE' }],
        SOURCE_ID: 'WHATSAPP'
      });

      // Verify Bitrix24 lead creation
      expect(mockBitrix24.createLead).toHaveBeenCalledWith({
        TITLE: 'WhatsApp Lead - ' + mockNewMessage.data.pushName,
        CONTACT_ID: 456,
        SOURCE_ID: 'WHATSAPP',
        COMMENTS: 'Hello! I need help with your product.'
      });
    });

    it('should handle message processing errors gracefully', async () => {
      // Mock database error
      jest.spyOn(db, 'query').mockRejectedValue(new Error('Database connection failed'));

      const result = await messageProcessor.processIncomingMessage(mockIncomingMessage);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });

    it('should retry failed Bitrix24 operations', async () => {
      // Mock database responses
      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('SELECT * FROM contacts')) {
          return { rows: [] };
        }
        if (query.includes('INSERT INTO contacts')) {
          return { rows: [{ id: 'new-contact-id' }] };
        }
        return { rows: [] };
      });

      // Mock Bitrix24 failure then success
      mockBitrix24.createContact
        .mockRejectedValueOnce(new Error('Network timeout'))
        .mockResolvedValueOnce({ ID: 456 });

      const result = await messageProcessor.processIncomingMessage(mockIncomingMessage);

      expect(result.success).toBe(true);
      expect(mockBitrix24.createContact).toHaveBeenCalledTimes(2);
    });
  });

  describe('processOutgoingMessage', () => {
    const mockOutgoingMessage = {
      conversationId: mockConversationId,
      content: 'Thank you for your message. How can we help you?',
      type: 'text',
      userId: '550e8400-e29b-41d4-a716-446655440003'
    };

    it('should send message via Evolution API and update database', async () => {
      // Mock conversation data
      const mockConversation = {
        id: mockConversationId,
        contact_id: mockContactId,
        whatsapp_instance_id: mockInstanceId
      };

      const mockContact = {
        id: mockContactId,
        phone_number: '+5511999888777'
      };

      const mockInstance = {
        id: mockInstanceId,
        instance_key: 'demo_main_instance'
      };

      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('SELECT c.*, wi.instance_key FROM conversations')) {
          return { rows: [{ ...mockConversation, ...mockContact, instance_key: 'demo_main_instance' }] };
        }
        if (query.includes('INSERT INTO messages')) {
          return { rows: [{ id: 'new-outgoing-message-id' }] };
        }
        return { rows: [] };
      });

      // Mock Evolution API success
      mockEvolutionApi.sendMessage.mockResolvedValue({
        success: true,
        messageId: 'whatsapp-message-id-123',
        status: 'sent'
      });

      const result = await messageProcessor.processOutgoingMessage(mockOutgoingMessage);

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('new-outgoing-message-id');
      expect(result.whatsappMessageId).toBe('whatsapp-message-id-123');

      // Verify Evolution API call
      expect(mockEvolutionApi.sendMessage).toHaveBeenCalledWith({
        instanceKey: 'demo_main_instance',
        remoteJid: '+5511999888777@s.whatsapp.net',
        message: {
          text: 'Thank you for your message. How can we help you?'
        }
      });
    });

    it('should handle Evolution API failures', async () => {
      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('SELECT c.*, wi.instance_key FROM conversations')) {
          return { rows: [{ 
            id: mockConversationId,
            contact_id: mockContactId,
            phone_number: '+5511999888777',
            instance_key: 'demo_main_instance'
          }] };
        }
        if (query.includes('INSERT INTO messages')) {
          return { rows: [{ id: 'failed-message-id' }] };
        }
        return { rows: [] };
      });

      // Mock Evolution API failure
      mockEvolutionApi.sendMessage.mockRejectedValue(new Error('WhatsApp instance disconnected'));

      const result = await messageProcessor.processOutgoingMessage(mockOutgoingMessage);

      expect(result.success).toBe(false);
      expect(result.error).toContain('WhatsApp instance disconnected');
    });
  });

  describe('syncMessageStatus', () => {
    it('should update message status from Evolution API webhook', async () => {
      const statusUpdate = {
        messageId: 'whatsapp-message-id-123',
        status: 'read',
        timestamp: 1640995500
      };

      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('UPDATE messages SET')) {
          return { rows: [{ id: 'updated-message-id' }] };
        }
        return { rows: [] };
      });

      const result = await messageProcessor.syncMessageStatus(statusUpdate);

      expect(result.success).toBe(true);
      
      // Verify database update
      expect(db.query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE messages SET'),
        expect.arrayContaining(['read', expect.any(Date), 'whatsapp-message-id-123'])
      );
    });
  });

  describe('auto-assignment', () => {
    it('should auto-assign conversations based on workspace rules', async () => {
      const mockMessage = {
        ...mockIncomingMessage,
        data: {
          ...mockIncomingMessage.data,
          key: {
            ...mockIncomingMessage.data.key,
            remoteJid: '5511666555444@s.whatsapp.net'
          }
        }
      };

      // Mock workspace with auto-assignment enabled
      jest.spyOn(db, 'query').mockImplementation(async (query: string) => {
        if (query.includes('SELECT * FROM workspaces')) {
          return { rows: [{ 
            id: mockWorkspaceId,
            settings: { auto_assignment: true, round_robin: true }
          }] };
        }
        if (query.includes('SELECT id FROM users WHERE workspace_id')) {
          return { rows: [
            { id: '550e8400-e29b-41d4-a716-446655440003' },
            { id: '550e8400-e29b-41d4-a716-446655440004' }
          ] };
        }
        if (query.includes('INSERT INTO conversations')) {
          return { rows: [{ id: 'auto-assigned-conversation-id' }] };
        }
        return { rows: [] };
      });

      mockRedis.get.mockResolvedValue('0'); // Last assigned agent index

      const result = await messageProcessor.processIncomingMessage(mockMessage);

      expect(result.success).toBe(true);
      expect(result.assignedTo).toBe('550e8400-e29b-41d4-a716-446655440003');

      // Verify Redis counter was updated
      expect(mockRedis.set).toHaveBeenCalledWith(
        `workspace:${mockWorkspaceId}:last_assigned_agent`,
        '1'
      );
    });
  });
});