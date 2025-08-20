/**
 * Test data fixtures for consistent testing
 */

export const TestData = {
  workspaces: {
    demo: {
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Demo Company',
      slug: 'demo-company',
      description: 'Demo workspace for testing',
      settings: {
        timezone: 'UTC',
        language: 'en',
        business_hours: {
          enabled: true,
          monday: { start: '09:00', end: '17:00' },
          tuesday: { start: '09:00', end: '17:00' },
          wednesday: { start: '09:00', end: '17:00' },
          thursday: { start: '09:00', end: '17:00' },
          friday: { start: '09:00', end: '17:00' },
          saturday: { start: '10:00', end: '14:00' },
          sunday: { start: '', end: '' }
        },
        auto_assignment: true,
        default_response_templates: [
          'Thank you for contacting us! We will get back to you shortly.',
          'We have received your message and will respond within 24 hours.'
        ]
      },
      plan: 'premium',
      status: 'connected'
    }
  },

  users: {
    admin: {
      id: '550e8400-e29b-41d4-a716-446655440001',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      username: 'admin',
      email: 'admin@demo.com',
      password_hash: '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', // password123
      first_name: 'John',
      last_name: 'Administrator',
      role: 'admin',
      phone: '+1234567890',
      is_active: true,
      email_verified: true
    },
    agent1: {
      id: '550e8400-e29b-41d4-a716-446655440003',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      username: 'agent1',
      email: 'agent1@demo.com',
      password_hash: '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
      first_name: 'Mike',
      last_name: 'Agent',
      role: 'agent',
      phone: '+1234567892',
      is_active: true,
      email_verified: true
    },
    agent2: {
      id: '550e8400-e29b-41d4-a716-446655440004',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      username: 'agent2',
      email: 'agent2@demo.com',
      password_hash: '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
      first_name: 'Lisa',
      last_name: 'Support',
      role: 'agent',
      phone: '+1234567893',
      is_active: true,
      email_verified: true
    }
  },

  whatsappInstances: {
    main: {
      id: '550e8400-e29b-41d4-a716-446655440010',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Main Business Line',
      instance_key: 'demo_main_instance',
      phone_number: '+1555123456',
      status: 'connected',
      settings: {
        webhook_enabled: true,
        auto_reply: {
          enabled: true,
          message: 'Thank you for your message. We will respond shortly during business hours.',
          delay_seconds: 5
        },
        typing_simulation: true,
        read_receipts: true
      }
    },
    support: {
      id: '550e8400-e29b-41d4-a716-446655440011',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Support Line',
      instance_key: 'demo_support_instance',
      phone_number: '+1555123457',
      status: 'disconnected',
      settings: {
        webhook_enabled: true,
        auto_reply: {
          enabled: false
        },
        typing_simulation: false,
        read_receipts: true
      }
    }
  },

  bitrix24Connections: {
    main: {
      id: '550e8400-e29b-41d4-a716-446655440020',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Main CRM',
      domain: 'democompany.bitrix24.com',
      client_id: 'test_client_id',
      client_secret: 'test_client_secret',
      access_token: 'test_access_token',
      refresh_token: 'test_refresh_token',
      status: 'connected',
      settings: {
        sync_contacts: true,
        sync_deals: true,
        auto_create_leads: true,
        default_responsible: 1,
        lead_source: 'WhatsApp',
        contact_fields_mapping: {
          PHONE: 'phone_number',
          NAME: 'name',
          EMAIL: 'email'
        }
      }
    }
  },

  contacts: {
    carlos: {
      id: '550e8400-e29b-41d4-a716-446655440030',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      phone_number: '+5511999888777',
      name: 'Carlos Silva',
      email: 'carlos@example.com',
      bitrix24_contact_id: '123',
      tags: ['customer', 'vip'],
      custom_fields: {
        company: 'Tech Solutions Inc',
        position: 'CTO',
        interest: 'Enterprise Software',
        budget: 'high'
      },
      notes: 'VIP customer, priority support required'
    },
    maria: {
      id: '550e8400-e29b-41d4-a716-446655440031',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      phone_number: '+5511888777666',
      name: 'Maria Santos',
      email: 'maria@example.com',
      bitrix24_contact_id: '124',
      tags: ['prospect', 'lead'],
      custom_fields: {
        company: 'Marketing Plus',
        position: 'Marketing Director',
        interest: 'CRM Integration',
        budget: 'medium'
      },
      notes: 'Interested in CRM integration solutions'
    },
    joao: {
      id: '550e8400-e29b-41d4-a716-446655440032',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      phone_number: '+5511777666555',
      name: 'João Oliveira',
      email: null,
      bitrix24_contact_id: '125',
      tags: ['customer', 'support'],
      custom_fields: {
        company: 'Small Business Co',
        position: 'Owner',
        interest: 'Support',
        budget: 'low'
      },
      notes: 'Regular customer, needs technical support'
    }
  },

  conversations: {
    enterprise: {
      id: '550e8400-e29b-41d4-a716-446655440040',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      contact_id: '550e8400-e29b-41d4-a716-446655440030',
      whatsapp_instance_id: '550e8400-e29b-41d4-a716-446655440010',
      reference: 'CONV-VIP001',
      title: 'Enterprise Software Inquiry',
      status: 'active',
      assigned_to: '550e8400-e29b-41d4-a716-446655440003',
      priority: 1,
      tags: ['vip', 'sales', 'enterprise'],
      metadata: {
        source: 'website',
        utm_campaign: 'enterprise_2024',
        estimated_value: 50000,
        urgency: 'high'
      },
      message_count: 8,
      unread_count: 2
    },
    integration: {
      id: '550e8400-e29b-41d4-a716-446655440041',
      workspace_id: '550e8400-e29b-41d4-a716-446655440000',
      contact_id: '550e8400-e29b-41d4-a716-446655440031',
      whatsapp_instance_id: '550e8400-e29b-41d4-a716-446655440010',
      reference: 'CONV-LEAD002',
      title: 'CRM Integration Questions',
      status: 'active',
      assigned_to: '550e8400-e29b-41d4-a716-446655440004',
      priority: 0,
      tags: ['lead', 'integration'],
      metadata: {
        source: 'referral',
        estimated_value: 15000,
        urgency: 'medium'
      },
      message_count: 5,
      unread_count: 1
    }
  },

  messages: {
    customerInquiry: {
      id: '550e8400-e29b-41d4-a716-446655440050',
      conversation_id: '550e8400-e29b-41d4-a716-446655440040',
      contact_id: '550e8400-e29b-41d4-a716-446655440030',
      whatsapp_instance_id: '550e8400-e29b-41d4-a716-446655440010',
      type: 'text',
      content: 'Hello! I am interested in your enterprise software solutions. We are a tech company looking for a comprehensive CRM system.',
      direction: 'inbound',
      status: 'read',
      from_number: '+5511999888777',
      to_number: '+1555123456'
    },
    agentResponse: {
      id: '550e8400-e29b-41d4-a716-446655440051',
      conversation_id: '550e8400-e29b-41d4-a716-446655440040',
      contact_id: '550e8400-e29b-41d4-a716-446655440030',
      whatsapp_instance_id: '550e8400-e29b-41d4-a716-446655440010',
      type: 'text',
      content: 'Hi Carlos! Thank you for reaching out. I would be happy to help you with our enterprise CRM solutions. Can you tell me more about your specific requirements?',
      direction: 'outbound',
      status: 'read',
      from_number: '+1555123456',
      to_number: '+5511999888777',
      sent_by_user_id: '550e8400-e29b-41d4-a716-446655440003',
      sent_by_user_name: 'Mike Agent'
    }
  },

  webhookPayloads: {
    whatsappIncoming: {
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
    },
    whatsappStatus: {
      instanceKey: 'demo_main_instance',
      data: {
        messageId: 'MSG_123456789',
        status: 'read',
        timestamp: 1640995500,
        remoteJid: '5511999888777@s.whatsapp.net'
      }
    },
    bitrix24ContactCreated: {
      event: 'ONCRMCONTACTADD',
      data: {
        FIELDS: {
          ID: 123,
          NAME: 'John Doe',
          PHONE: [{ VALUE: '+1234567890', VALUE_TYPE: 'MOBILE' }],
          EMAIL: [{ VALUE: 'john@example.com', VALUE_TYPE: 'WORK' }],
          SOURCE_ID: 'WHATSAPP'
        }
      },
      ts: 1640995200,
      auth: {
        domain: 'demo.bitrix24.com',
        application_token: 'test_app_token'
      }
    }
  },

  apiResponses: {
    evolutionSendMessage: {
      success: true,
      messageId: 'evolution_msg_123',
      status: 'sent',
      data: {
        key: {
          remoteJid: '5511999888777@s.whatsapp.net',
          fromMe: true,
          id: 'evolution_msg_123'
        },
        message: {
          conversation: 'Thank you for your message!'
        }
      }
    },
    bitrix24CreateContact: {
      result: 123,
      time: {
        start: 1640995200.123,
        finish: 1640995200.456,
        duration: 0.333
      }
    },
    bitrix24CreateLead: {
      result: 456,
      time: {
        start: 1640995200.456,
        finish: 1640995200.789,
        duration: 0.333
      }
    }
  },

  // Utility functions
  createTestJWT(userId: string, workspaceId: string, role: string = 'agent') {
    const jwt = require('jsonwebtoken');
    return jwt.sign(
      { userId, workspaceId, role },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );
  },

  getPhoneNumberVariations(baseNumber: string) {
    const cleaned = baseNumber.replace(/\D/g, '');
    return [
      baseNumber,
      `+${cleaned}`,
      cleaned,
      `${cleaned}@s.whatsapp.net`,
      `+${cleaned}@s.whatsapp.net`
    ];
  },

  generateConversationReference() {
    return 'CONV-' + Math.random().toString(36).substr(2, 8).toUpperCase();
  },

  createMockWebhookSignature(payload: string) {
    const crypto = require('crypto');
    const secret = process.env.WEBHOOK_SECRET || 'test-webhook-secret';
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  },

  // Time utilities for testing
  timeUtils: {
    now: () => new Date().toISOString(),
    minutesAgo: (minutes: number) => new Date(Date.now() - minutes * 60 * 1000).toISOString(),
    hoursAgo: (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString(),
    daysAgo: (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
  }
};