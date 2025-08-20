/**
 * User Acceptance Tests: Bitrix24 Lead Creation and Verification
 * Tests complete integration with Bitrix24 CRM for lead management
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { MockBitrix24Service } = require('../../backend/src/test/mocks/bitrix24.mock');

describe('Bitrix24 Lead Creation and Verification UAT', () => {
  let app;
  let db;
  let mockBitrix24;
  let testWorkspaceId;
  let testInstanceId;
  let testBitrixConnectionId;
  let authToken;
  let createdRecords = [];

  const testLead = {
    customerPhone: '+5511987654321',
    customerName: 'Sarah Williams',
    customerEmail: 'sarah.williams@email.com',
    inquiryType: 'product_demo',
    source: 'WhatsApp'
  };

  const bitrix24Config = {
    domain: 'testcompany.bitrix24.com',
    clientId: 'local.test_app.12345',
    clientSecret: 'test_client_secret',
    accessToken: 'test_access_token_12345',
    refreshToken: 'test_refresh_token_12345',
    settings: {
      autoCreateLeads: true,
      autoCreateContacts: true,
      defaultResponsible: 1,
      leadSource: 'WhatsApp Integration',
      dealStageMapping: {
        'new': 'NEW',
        'qualified': 'PREPAYMENT_INVOICE',
        'proposal': 'INVOICE',
        'closed_won': 'WON',
        'closed_lost': 'LOSE'
      },
      contactFieldsMapping: {
        PHONE: 'phone_number',
        NAME: 'name',
        EMAIL: 'email',
        SOURCE: 'lead_source'
      }
    }
  };

  beforeAll(async () => {
    console.log('🎯 Starting Bitrix24 Lead Creation and Verification UAT...');
    
    app = createApp();
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    mockBitrix24 = new MockBitrix24Service();
    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    testBitrixConnectionId = '550e8400-e29b-41d4-a716-446655440020';
    authToken = 'Bearer bitrix24-test-jwt';

    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    console.log('✅ Bitrix24 Lead Creation and Verification UAT completed!');
  });

  beforeEach(() => {
    mockBitrix24.reset();
  });

  async function setupTestData() {
    // Create test workspace
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Bitrix24 Test Workspace', 'bitrix24-test', 'active']
    );

    // Create test WhatsApp instance
    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, phone_number, status) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Bitrix24 Test Instance', 'bitrix24_test_instance', '+5511999000111', 'connected']
    );

    // Create Bitrix24 connection
    await db.query(
      'INSERT INTO bitrix24_connections (id, workspace_id, name, domain, client_id, client_secret, access_token, refresh_token, status, settings) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING',
      [
        testBitrixConnectionId,
        testWorkspaceId,
        'Test Bitrix24 CRM',
        bitrix24Config.domain,
        bitrix24Config.clientId,
        bitrix24Config.clientSecret,
        bitrix24Config.accessToken,
        bitrix24Config.refreshToken,
        'connected',
        JSON.stringify(bitrix24Config.settings)
      ]
    );
  }

  async function cleanupTestData() {
    for (const record of createdRecords.reverse()) {
      await db.query(`DELETE FROM ${record.table} WHERE id = $1`, [record.id]);
    }
  }

  describe('Lead Creation Flow from WhatsApp Message', () => {
    it('LEAD 1: New WhatsApp message triggers automatic lead creation in Bitrix24', async () => {
      console.log('🎯 LEAD 1: Testing automatic lead creation from WhatsApp message...');

      // Mock Bitrix24 API responses
      const mockContactId = 12345;
      const mockLeadId = 67890;

      mockBitrix24.createContact = jest.fn().mockResolvedValue({
        result: mockContactId,
        time: {
          start: Date.now() / 1000,
          finish: Date.now() / 1000 + 0.1,
          duration: 0.1,
          processing: 0.05,
          date_start: new Date().toISOString(),
          date_finish: new Date().toISOString()
        }
      });

      mockBitrix24.createLead = jest.fn().mockResolvedValue({
        result: mockLeadId,
        time: {
          start: Date.now() / 1000,
          finish: Date.now() / 1000 + 0.1,
          duration: 0.1,
          processing: 0.05,
          date_start: new Date().toISOString(),
          date_finish: new Date().toISOString()
        }
      });

      // Customer sends initial WhatsApp message
      const customerMessage = "Hi! I'm interested in your premium package and would like to schedule a demo. My email is sarah.williams@email.com";

      const webhookPayload = {
        instanceKey: 'bitrix24_test_instance',
        data: {
          key: {
            remoteJid: `${testLead.customerPhone.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `LEAD_CREATION_MSG_${Date.now()}`
          },
          message: {
            conversation: customerMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testLead.customerName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      expect(webhookResponse.body.contactId).toBeDefined();
      expect(webhookResponse.body.conversationId).toBeDefined();

      const contactId = webhookResponse.body.contactId;
      const conversationId = webhookResponse.body.conversationId;
      
      createdRecords.push({ table: 'contacts', id: contactId });
      createdRecords.push({ table: 'conversations', id: conversationId });
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Wait for background Bitrix24 sync to complete
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Verify Bitrix24 contact creation was called
      expect(mockBitrix24.createContact).toHaveBeenCalledWith({
        NAME: testLead.customerName,
        PHONE: [{ VALUE: testLead.customerPhone, VALUE_TYPE: 'WORK' }],
        EMAIL: [{ VALUE: testLead.customerEmail, VALUE_TYPE: 'WORK' }],
        SOURCE_ID: 'WhatsApp Integration',
        COMMENTS: 'Contact created from WhatsApp conversation'
      });

      // Verify Bitrix24 lead creation was called
      expect(mockBitrix24.createLead).toHaveBeenCalledWith({
        TITLE: `WhatsApp Lead - ${testLead.customerName}`,
        NAME: testLead.customerName,
        PHONE: [{ VALUE: testLead.customerPhone, VALUE_TYPE: 'WORK' }],
        EMAIL: [{ VALUE: testLead.customerEmail, VALUE_TYPE: 'WORK' }],
        SOURCE_ID: 'WhatsApp Integration',
        STATUS_ID: 'NEW',
        COMMENTS: expect.stringContaining('premium package'),
        CONTACT_ID: mockContactId,
        ASSIGNED_BY_ID: 1
      });

      // Verify contact was updated with Bitrix24 IDs
      const contactQuery = await db.query(
        'SELECT bitrix24_contact_id, bitrix24_lead_id, lead_status FROM contacts WHERE id = $1',
        [contactId]
      );

      expect(contactQuery.rows[0].bitrix24_contact_id).toBe(mockContactId.toString());
      expect(contactQuery.rows[0].bitrix24_lead_id).toBe(mockLeadId.toString());
      expect(contactQuery.rows[0].lead_status).toBe('new');

      console.log('✅ Automatic lead creation from WhatsApp message successful');
    });

    it('LEAD 2: Agent qualifies lead and updates status in Bitrix24', async () => {
      console.log('✅ LEAD 2: Testing lead qualification and status update...');

      // Get the contact created in previous test
      const contactQuery = await db.query(
        'SELECT id, bitrix24_lead_id FROM contacts WHERE phone_number = $1',
        [testLead.customerPhone]
      );

      const contactId = contactQuery.rows[0].id;
      const bitrix24LeadId = contactQuery.rows[0].bitrix24_lead_id;

      // Mock Bitrix24 lead update
      mockBitrix24.updateLead = jest.fn().mockResolvedValue({
        result: true,
        time: {
          start: Date.now() / 1000,
          finish: Date.now() / 1000 + 0.1,
          duration: 0.1,
          processing: 0.05,
          date_start: new Date().toISOString(),
          date_finish: new Date().toISOString()
        }
      });

      // Agent qualifies the lead
      const qualificationResponse = await request(app)
        .put(`/api/leads/${contactId}/qualify`)
        .set('Authorization', authToken)
        .send({
          leadScore: 85,
          qualificationNotes: 'High-value prospect. Interested in premium package. Has budget and decision-making authority.',
          estimatedValue: 15000,
          expectedCloseDate: '2024-02-15',
          priority: 'high'
        })
        .expect(200);

      expect(qualificationResponse.body.success).toBe(true);

      // Verify Bitrix24 lead update was called
      expect(mockBitrix24.updateLead).toHaveBeenCalledWith(bitrix24LeadId, {
        STATUS_ID: 'QUALIFICATION',
        COMMENTS: expect.stringContaining('High-value prospect'),
        OPPORTUNITY: 15000,
        DATE_CLOSED: '2024-02-15',
        PRIORITY: 'high'
      });

      // Verify lead status updated in database
      const updatedContactQuery = await db.query(
        'SELECT lead_status, lead_score, estimated_value FROM contacts WHERE id = $1',
        [contactId]
      );

      expect(updatedContactQuery.rows[0].lead_status).toBe('qualified');
      expect(updatedContactQuery.rows[0].lead_score).toBe(85);
      expect(parseFloat(updatedContactQuery.rows[0].estimated_value)).toBe(15000);

      console.log('✅ Lead qualification and Bitrix24 status update successful');
    });

    it('LEAD 3: Create deal proposal and sync with Bitrix24', async () => {
      console.log('💼 LEAD 3: Testing deal proposal creation and sync...');

      const contactQuery = await db.query(
        'SELECT id, bitrix24_contact_id FROM contacts WHERE phone_number = $1',
        [testLead.customerPhone]
      );

      const contactId = contactQuery.rows[0].id;
      const bitrix24ContactId = contactQuery.rows[0].bitrix24_contact_id;

      // Mock Bitrix24 deal creation
      const mockDealId = 11111;
      mockBitrix24.createDeal = jest.fn().mockResolvedValue({
        result: mockDealId,
        time: {
          start: Date.now() / 1000,
          finish: Date.now() / 1000 + 0.1,
          duration: 0.1,
          processing: 0.05,
          date_start: new Date().toISOString(),
          date_finish: new Date().toISOString()
        }
      });

      const proposalData = {
        title: 'Premium Package Proposal - Sarah Williams',
        amount: 15000,
        currency: 'USD',
        stage: 'proposal',
        probability: 75,
        expectedCloseDate: '2024-02-28',
        products: [
          {
            name: 'Premium WhatsApp CRM Package',
            quantity: 1,
            price: 12000,
            description: '12-month premium subscription with advanced features'
          },
          {
            name: 'Professional Setup & Training',
            quantity: 1,
            price: 3000,
            description: 'Complete setup and team training package'
          }
        ],
        terms: {
          paymentTerms: '30 days',
          deliveryTimeline: '2 weeks',
          supportLevel: 'Premium 24/7'
        }
      };

      const proposalResponse = await request(app)
        .post(`/api/deals/create-proposal`)
        .set('Authorization', authToken)
        .send({
          contactId: contactId,
          ...proposalData
        })
        .expect(201);

      expect(proposalResponse.body.success).toBe(true);
      expect(proposalResponse.body.dealId).toBeDefined();

      const dealId = proposalResponse.body.dealId;
      createdRecords.push({ table: 'deals', id: dealId });

      // Verify Bitrix24 deal creation was called
      expect(mockBitrix24.createDeal).toHaveBeenCalledWith({
        TITLE: proposalData.title,
        CONTACT_ID: bitrix24ContactId,
        OPPORTUNITY: proposalData.amount,
        CURRENCY_ID: proposalData.currency,
        STAGE_ID: bitrix24Config.settings.dealStageMapping.proposal,
        PROBABILITY: proposalData.probability,
        CLOSEDATE: proposalData.expectedCloseDate,
        COMMENTS: expect.stringContaining('Premium WhatsApp CRM'),
        SOURCE_ID: 'WhatsApp Integration',
        ASSIGNED_BY_ID: 1
      });

      // Verify deal was created in database
      const dealQuery = await db.query(
        'SELECT * FROM deals WHERE id = $1',
        [dealId]
      );

      expect(dealQuery.rows[0].title).toBe(proposalData.title);
      expect(parseFloat(dealQuery.rows[0].amount)).toBe(proposalData.amount);
      expect(dealQuery.rows[0].stage).toBe(proposalData.stage);
      expect(dealQuery.rows[0].bitrix24_deal_id).toBe(mockDealId.toString());

      console.log('✅ Deal proposal creation and Bitrix24 sync successful');
    });

    it('LEAD 4: Customer accepts proposal and deal closes', async () => {
      console.log('🎉 LEAD 4: Testing deal closure and final sync...');

      // Customer sends acceptance message
      const acceptanceMessage = "Great! I'm ready to proceed with the Premium package. Let's move forward with the proposal.";

      const webhookPayload = {
        instanceKey: 'bitrix24_test_instance',
        data: {
          key: {
            remoteJid: `${testLead.customerPhone.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `DEAL_ACCEPTANCE_MSG_${Date.now()}`
          },
          message: {
            conversation: acceptanceMessage
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: testLead.customerName
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      expect(webhookResponse.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Get deal information
      const contactQuery = await db.query(
        'SELECT id FROM contacts WHERE phone_number = $1',
        [testLead.customerPhone]
      );

      const dealQuery = await db.query(
        'SELECT id, bitrix24_deal_id FROM deals WHERE contact_id = $1',
        [contactQuery.rows[0].id]
      );

      const dealId = dealQuery.rows[0].id;
      const bitrix24DealId = dealQuery.rows[0].bitrix24_deal_id;

      // Mock Bitrix24 deal closure
      mockBitrix24.updateDeal = jest.fn().mockResolvedValue({
        result: true,
        time: {
          start: Date.now() / 1000,
          finish: Date.now() / 1000 + 0.1,
          duration: 0.1,
          processing: 0.05,
          date_start: new Date().toISOString(),
          date_finish: new Date().toISOString()
        }
      });

      // Agent closes the deal
      const closureResponse = await request(app)
        .put(`/api/deals/${dealId}/close`)
        .set('Authorization', authToken)
        .send({
          status: 'won',
          closureNotes: 'Customer accepted proposal. Ready to proceed with implementation.',
          actualAmount: 15000,
          closeDate: new Date().toISOString()
        })
        .expect(200);

      expect(closureResponse.body.success).toBe(true);

      // Verify Bitrix24 deal update was called
      expect(mockBitrix24.updateDeal).toHaveBeenCalledWith(bitrix24DealId, {
        STAGE_ID: bitrix24Config.settings.dealStageMapping.closed_won,
        CLOSEDATE: expect.any(String),
        COMMENTS: expect.stringContaining('Customer accepted proposal'),
        PROBABILITY: 100
      });

      // Verify deal closure in database
      const finalDealQuery = await db.query(
        'SELECT stage, status, closed_at FROM deals WHERE id = $1',
        [dealId]
      );

      expect(finalDealQuery.rows[0].stage).toBe('closed');
      expect(finalDealQuery.rows[0].status).toBe('won');
      expect(finalDealQuery.rows[0].closed_at).toBeTruthy();

      console.log('✅ Deal closure and final Bitrix24 sync successful');
    });
  });

  describe('Bitrix24 Data Synchronization', () => {
    it('SYNC 1: Bi-directional contact information sync', async () => {
      console.log('🔄 SYNC 1: Testing bi-directional contact sync...');

      const newCustomerPhone = '+5511888777666';
      const mockBitrix24ContactId = 54321;

      // Mock Bitrix24 contact creation and retrieval
      mockBitrix24.createContact = jest.fn().mockResolvedValue({
        result: mockBitrix24ContactId
      });

      mockBitrix24.getContact = jest.fn().mockResolvedValue({
        result: {
          ID: mockBitrix24ContactId,
          NAME: 'Updated Customer Name',
          EMAIL: [{ VALUE: 'updated.email@company.com', VALUE_TYPE: 'WORK' }],
          PHONE: [{ VALUE: newCustomerPhone, VALUE_TYPE: 'WORK' }],
          COMPANY_TITLE: 'Senior Manager',
          DATE_MODIFY: new Date().toISOString()
        }
      });

      // Create initial contact via WhatsApp
      const webhookPayload = {
        instanceKey: 'bitrix24_test_instance',
        data: {
          key: {
            remoteJid: `${newCustomerPhone.replace('+', '')}@s.whatsapp.net`,
            fromMe: false,
            id: `SYNC_TEST_MSG_${Date.now()}`
          },
          message: {
            conversation: 'Hello, I need some information about your services.'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Original Customer Name'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .expect(200);

      const contactId = webhookResponse.body.contactId;
      createdRecords.push({ table: 'contacts', id: contactId });
      createdRecords.push({ table: 'conversations', id: webhookResponse.body.conversationId });
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Wait for initial sync
      await new Promise(resolve => setTimeout(resolve, 500));

      // Simulate Bitrix24 contact update (external change)
      const syncResponse = await request(app)
        .post('/api/bitrix24/sync-contacts')
        .set('Authorization', authToken)
        .send({
          connectionId: testBitrixConnectionId,
          contactIds: [mockBitrix24ContactId]
        })
        .expect(200);

      expect(syncResponse.body.success).toBe(true);

      // Verify contact was updated with Bitrix24 data
      const updatedContactQuery = await db.query(
        'SELECT name, email, job_title, bitrix24_contact_id FROM contacts WHERE id = $1',
        [contactId]
      );

      expect(updatedContactQuery.rows[0].name).toBe('Updated Customer Name');
      expect(updatedContactQuery.rows[0].email).toBe('updated.email@company.com');
      expect(updatedContactQuery.rows[0].job_title).toBe('Senior Manager');
      expect(updatedContactQuery.rows[0].bitrix24_contact_id).toBe(mockBitrix24ContactId.toString());

      console.log('✅ Bi-directional contact sync working correctly');
    });

    it('SYNC 2: Deal stage updates sync from Bitrix24', async () => {
      console.log('📊 SYNC 2: Testing deal stage sync from Bitrix24...');

      // Get existing deal from previous tests
      const dealQuery = await db.query(
        'SELECT id, bitrix24_deal_id FROM deals WHERE bitrix24_deal_id IS NOT NULL LIMIT 1'
      );

      if (dealQuery.rows.length === 0) {
        console.log('⚠️ No existing deal found, creating one for sync test...');
        // Create a test deal for sync testing
        const contactResult = await db.query(
          'INSERT INTO contacts (workspace_id, phone_number, name, bitrix24_contact_id) VALUES ($1, $2, $3, $4) RETURNING id',
          [testWorkspaceId, '+5511777888999', 'Sync Test Contact', '99999']
        );
        const contactId = contactResult.rows[0].id;
        createdRecords.push({ table: 'contacts', id: contactId });

        const dealResult = await db.query(
          'INSERT INTO deals (contact_id, title, amount, stage, bitrix24_deal_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [contactId, 'Sync Test Deal', 10000, 'proposal', '88888']
        );
        const dealId = dealResult.rows[0].id;
        createdRecords.push({ table: 'deals', id: dealId });

        dealQuery.rows.push({ id: dealId, bitrix24_deal_id: '88888' });
      }

      const dealId = dealQuery.rows[0].id;
      const bitrix24DealId = dealQuery.rows[0].bitrix24_deal_id;

      // Mock Bitrix24 deal retrieval with updated stage
      mockBitrix24.getDeal = jest.fn().mockResolvedValue({
        result: {
          ID: bitrix24DealId,
          TITLE: 'Updated Deal Title',
          STAGE_ID: bitrix24Config.settings.dealStageMapping.qualified,
          OPPORTUNITY: 12000,
          PROBABILITY: 85,
          CLOSEDATE: '2024-03-15',
          COMMENTS: 'Deal progressed to qualified stage in Bitrix24',
          DATE_MODIFY: new Date().toISOString()
        }
      });

      // Sync deal updates from Bitrix24
      const dealSyncResponse = await request(app)
        .post('/api/bitrix24/sync-deals')
        .set('Authorization', authToken)
        .send({
          connectionId: testBitrixConnectionId,
          dealIds: [bitrix24DealId]
        })
        .expect(200);

      expect(dealSyncResponse.body.success).toBe(true);

      // Verify deal was updated with Bitrix24 data
      const updatedDealQuery = await db.query(
        'SELECT title, stage, amount, probability, expected_close_date FROM deals WHERE id = $1',
        [dealId]
      );

      expect(updatedDealQuery.rows[0].title).toBe('Updated Deal Title');
      expect(updatedDealQuery.rows[0].stage).toBe('qualified');
      expect(parseFloat(updatedDealQuery.rows[0].amount)).toBe(12000);
      expect(updatedDealQuery.rows[0].probability).toBe(85);

      console.log('✅ Deal stage sync from Bitrix24 working correctly');
    });

    it('SYNC 3: Activity and communication history sync', async () => {
      console.log('📝 SYNC 3: Testing activity history sync...');

      const contactQuery = await db.query(
        'SELECT id, bitrix24_contact_id FROM contacts WHERE bitrix24_contact_id IS NOT NULL LIMIT 1'
      );

      const contactId = contactQuery.rows[0].id;
      const bitrix24ContactId = contactQuery.rows[0].bitrix24_contact_id;

      // Mock Bitrix24 activities retrieval
      const mockActivities = [
        {
          ID: '1001',
          TYPE_ID: '1',
          SUBJECT: 'Email sent to customer',
          DESCRIPTION: 'Sent product information and pricing details',
          START_TIME: new Date(Date.now() - 86400000).toISOString(), // 1 day ago
          END_TIME: new Date(Date.now() - 86400000 + 3600000).toISOString(),
          COMPLETED: 'Y',
          RESPONSIBLE_ID: '1'
        },
        {
          ID: '1002',
          TYPE_ID: '2',
          SUBJECT: 'Phone call completed',
          DESCRIPTION: 'Discussed requirements and next steps',
          START_TIME: new Date(Date.now() - 43200000).toISOString(), // 12 hours ago
          END_TIME: new Date(Date.now() - 43200000 + 1800000).toISOString(),
          COMPLETED: 'Y',
          RESPONSIBLE_ID: '1'
        }
      ];

      mockBitrix24.getActivities = jest.fn().mockResolvedValue({
        result: mockActivities
      });

      // Sync activities from Bitrix24
      const activitiesSyncResponse = await request(app)
        .post('/api/bitrix24/sync-activities')
        .set('Authorization', authToken)
        .send({
          connectionId: testBitrixConnectionId,
          contactIds: [bitrix24ContactId],
          syncPeriodDays: 7
        })
        .expect(200);

      expect(activitiesSyncResponse.body.success).toBe(true);
      expect(activitiesSyncResponse.body.syncedActivities).toBeGreaterThan(0);

      // Verify activities were stored
      const activitiesQuery = await db.query(
        'SELECT * FROM contact_activities WHERE contact_id = $1 AND bitrix24_activity_id IS NOT NULL',
        [contactId]
      );

      expect(activitiesQuery.rows.length).toBe(2);
      
      const emailActivity = activitiesQuery.rows.find(activity => 
        activity.bitrix24_activity_id === '1001'
      );
      expect(emailActivity.activity_type).toBe('email');
      expect(emailActivity.subject).toBe('Email sent to customer');

      const callActivity = activitiesQuery.rows.find(activity => 
        activity.bitrix24_activity_id === '1002'
      );
      expect(callActivity.activity_type).toBe('call');
      expect(callActivity.subject).toBe('Phone call completed');

      // Add activities to cleanup
      activitiesQuery.rows.forEach(activity => {
        createdRecords.push({ table: 'contact_activities', id: activity.id });
      });

      console.log('✅ Activity history sync working correctly');
    });
  });

  describe('Bitrix24 Integration Health and Monitoring', () => {
    it('HEALTH 1: Connection health check and token refresh', async () => {
      console.log('🏥 HEALTH 1: Testing Bitrix24 connection health...');

      // Mock token validation (expired token)
      mockBitrix24.validateToken = jest.fn().mockResolvedValue({
        result: false,
        error: 'expired_token',
        error_description: 'The access token provided has expired.'
      });

      // Mock token refresh
      mockBitrix24.refreshToken = jest.fn().mockResolvedValue({
        access_token: 'new_access_token_12345',
        refresh_token: 'new_refresh_token_12345',
        expires_in: 3600
      });

      // Check Bitrix24 connection health
      const healthResponse = await request(app)
        .get(`/api/bitrix24/connections/${testBitrixConnectionId}/health`)
        .set('Authorization', authToken)
        .expect(200);

      expect(healthResponse.body.success).toBe(true);
      expect(healthResponse.body.status).toBe('healthy');
      expect(healthResponse.body.token_refreshed).toBe(true);

      // Verify token was refreshed in database
      const connectionQuery = await db.query(
        'SELECT access_token, refresh_token, token_expires_at FROM bitrix24_connections WHERE id = $1',
        [testBitrixConnectionId]
      );

      expect(connectionQuery.rows[0].access_token).toBe('new_access_token_12345');
      expect(connectionQuery.rows[0].refresh_token).toBe('new_refresh_token_12345');
      expect(connectionQuery.rows[0].token_expires_at).toBeTruthy();

      console.log('✅ Connection health check and token refresh working');
    });

    it('HEALTH 2: Integration error monitoring and alerting', async () => {
      console.log('🚨 HEALTH 2: Testing error monitoring...');

      // Mock Bitrix24 API failure
      mockBitrix24.createContact = jest.fn().mockRejectedValue(
        new Error('QUERY_LIMIT_EXCEEDED: Too many requests')
      );

      // Customer sends message (should trigger error)
      const errorTestMessage = {
        instanceKey: 'bitrix24_test_instance',
        data: {
          key: {
            remoteJid: '5511999888777@s.whatsapp.net',
            fromMe: false,
            id: `ERROR_TEST_MSG_${Date.now()}`
          },
          message: {
            conversation: 'This should trigger a Bitrix24 error'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Error Test Customer'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(errorTestMessage)
        .expect(200); // Should still process message despite Bitrix24 error

      expect(webhookResponse.body.success).toBe(true);
      createdRecords.push({ table: 'contacts', id: webhookResponse.body.contactId });
      createdRecords.push({ table: 'conversations', id: webhookResponse.body.conversationId });
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Check integration errors
      const errorsResponse = await request(app)
        .get('/api/bitrix24/integration-errors')
        .set('Authorization', authToken)
        .query({
          connectionId: testBitrixConnectionId,
          last24Hours: true
        })
        .expect(200);

      expect(errorsResponse.body.success).toBe(true);
      expect(errorsResponse.body.errors.length).toBeGreaterThan(0);

      const recentError = errorsResponse.body.errors[0];
      expect(recentError.error_type).toBe('api_error');
      expect(recentError.error_message).toContain('QUERY_LIMIT_EXCEEDED');
      expect(recentError.retry_count).toBeGreaterThan(0);

      console.log('✅ Error monitoring and alerting working correctly');
    });

    it('HEALTH 3: Data consistency validation', async () => {
      console.log('🔍 HEALTH 3: Testing data consistency validation...');

      // Run data consistency check
      const consistencyResponse = await request(app)
        .post('/api/bitrix24/validate-consistency')
        .set('Authorization', authToken)
        .send({
          connectionId: testBitrixConnectionId,
          checkContacts: true,
          checkDeals: true,
          checkActivities: true
        })
        .expect(200);

      expect(consistencyResponse.body.success).toBe(true);
      expect(consistencyResponse.body.validation_results).toBeDefined();

      const results = consistencyResponse.body.validation_results;
      expect(results.contacts_checked).toBeGreaterThan(0);
      expect(results.consistency_score).toBeGreaterThan(0.8); // At least 80% consistent
      
      if (results.inconsistencies && results.inconsistencies.length > 0) {
        console.log('⚠️ Data inconsistencies found:', results.inconsistencies);
      }

      console.log(`✅ Data consistency validation completed: ${(results.consistency_score * 100).toFixed(1)}% consistent`);
    });
  });

  describe('Advanced Bitrix24 Features', () => {
    it('ADVANCED 1: Custom field mapping and data transformation', async () => {
      console.log('🛠️ ADVANCED 1: Testing custom field mapping...');

      // Update Bitrix24 connection with custom field mapping
      const customFieldMapping = {
        ...bitrix24Config.settings,
        customFields: {
          'UF_WHATSAPP_ID': 'whatsapp_contact_id',
          'UF_LEAD_SCORE': 'lead_score',
          'UF_CONVERSATION_COUNT': 'total_conversations',
          'UF_LAST_WHATSAPP_MESSAGE': 'last_message_content'
        }
      };

      await db.query(
        'UPDATE bitrix24_connections SET settings = $1 WHERE id = $2',
        [JSON.stringify(customFieldMapping), testBitrixConnectionId]
      );

      // Mock Bitrix24 API with custom fields
      mockBitrix24.createContact = jest.fn().mockResolvedValue({
        result: 99999
      });

      // Create contact with custom data
      const customDataMessage = {
        instanceKey: 'bitrix24_test_instance',
        data: {
          key: {
            remoteJid: '5511777666555@s.whatsapp.net',
            fromMe: false,
            id: `CUSTOM_FIELDS_MSG_${Date.now()}`
          },
          message: {
            conversation: 'Test message for custom field mapping'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Custom Fields Test User'
        }
      };

      const webhookResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(customDataMessage)
        .expect(200);

      createdRecords.push({ table: 'contacts', id: webhookResponse.body.contactId });
      createdRecords.push({ table: 'conversations', id: webhookResponse.body.conversationId });
      createdRecords.push({ table: 'messages', id: webhookResponse.body.messageId });

      // Wait for sync
      await new Promise(resolve => setTimeout(resolve, 500));

      // Verify custom fields were mapped correctly
      expect(mockBitrix24.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          'UF_WHATSAPP_ID': expect.any(String),
          'UF_CONVERSATION_COUNT': 1,
          'UF_LAST_WHATSAPP_MESSAGE': 'Test message for custom field mapping'
        })
      );

      console.log('✅ Custom field mapping working correctly');
    });

    it('ADVANCED 2: Bulk operations and batch processing', async () => {
      console.log('📦 ADVANCED 2: Testing bulk operations...');

      // Create multiple test contacts for bulk sync
      const bulkContacts = [];
      for (let i = 0; i < 5; i++) {
        const phone = `+551199900${i.toString().padStart(3, '0')}`;
        const contactResult = await db.query(
          'INSERT INTO contacts (workspace_id, phone_number, name, bitrix24_contact_id) VALUES ($1, $2, $3, $4) RETURNING id',
          [testWorkspaceId, phone, `Bulk Test User ${i}`, (10000 + i).toString()]
        );
        bulkContacts.push({
          id: contactResult.rows[0].id,
          bitrix24_id: (10000 + i).toString()
        });
        createdRecords.push({ table: 'contacts', id: contactResult.rows[0].id });
      }

      // Mock bulk Bitrix24 operations
      mockBitrix24.batchUpdate = jest.fn().mockResolvedValue({
        result: {
          result: bulkContacts.map(c => ({ ID: c.bitrix24_id, success: true }))
        }
      });

      // Perform bulk update
      const bulkUpdateResponse = await request(app)
        .post('/api/bitrix24/bulk-update-contacts')
        .set('Authorization', authToken)
        .send({
          connectionId: testBitrixConnectionId,
          updates: bulkContacts.map((contact, index) => ({
            contactId: contact.id,
            data: {
              NAME: `Updated Bulk User ${index}`,
              COMMENTS: 'Updated via bulk operation'
            }
          }))
        })
        .expect(200);

      expect(bulkUpdateResponse.body.success).toBe(true);
      expect(bulkUpdateResponse.body.updated_count).toBe(5);
      expect(bulkUpdateResponse.body.failed_count).toBe(0);

      // Verify batch call was made
      expect(mockBitrix24.batchUpdate).toHaveBeenCalledTimes(1);

      console.log('✅ Bulk operations and batch processing working correctly');
    });
  });
});