/**
 * User Acceptance Tests: Multi-Conversation Management
 * Tests managing multiple simultaneous customer conversations and agent workflows
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { MockEvolutionApiService } = require('../../backend/src/test/mocks/evolutionApi.mock');

describe('Multi-Conversation Management UAT', () => {
  let app;
  let db;
  let mockEvolutionApi;
  let testWorkspaceId;
  let testInstanceId;
  let authToken;
  let createdRecords = [];

  // Test agents
  const testAgents = [
    {
      id: null,
      email: 'agent1@testcompany.com',
      name: 'Sarah Agent',
      role: 'senior_agent',
      skills: ['technical_support', 'billing', 'sales'],
      status: 'available'
    },
    {
      id: null,
      email: 'agent2@testcompany.com',
      name: 'Mike Agent',
      role: 'agent',
      skills: ['general_support', 'sales'],
      status: 'available'
    },
    {
      id: null,
      email: 'supervisor@testcompany.com',
      name: 'Lisa Supervisor',
      role: 'supervisor',
      skills: ['all'],
      status: 'available'
    }
  ];

  // Test customers
  const testCustomers = [
    {
      phone: '+5511987654321',
      name: 'Alice Customer',
      priority: 'high',
      inquiry_type: 'technical_support',
      message: 'Hi, I\'m having trouble with my account login. Can someone help me?'
    },
    {
      phone: '+5511987654322',
      name: 'Bob Customer',
      priority: 'medium',
      inquiry_type: 'billing',
      message: 'Hello, I have a question about my last invoice. The charges seem incorrect.'
    },
    {
      phone: '+5511987654323',
      name: 'Carol Customer',
      priority: 'low',
      inquiry_type: 'general_inquiry',
      message: 'Hi there! I\'m interested in learning more about your premium features.'
    },
    {
      phone: '+5511987654324',
      name: 'David Customer',
      priority: 'urgent',
      inquiry_type: 'technical_support',
      message: 'URGENT: My production system is down! I need immediate assistance!'
    },
    {
      phone: '+5511987654325',
      name: 'Eva Customer',
      priority: 'medium',
      inquiry_type: 'sales',
      message: 'Hi, I\'d like to schedule a demo for your enterprise package.'
    }
  ];

  let conversationIds = [];
  let messageIds = [];

  beforeAll(async () => {
    console.log('🎯 Starting Multi-Conversation Management UAT...');
    
    app = createApp();
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    mockEvolutionApi = new MockEvolutionApiService();
    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    authToken = 'Bearer multi-conversation-test-jwt';

    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    console.log('✅ Multi-Conversation Management UAT completed!');
  });

  beforeEach(() => {
    mockEvolutionApi.reset();
  });

  async function setupTestData() {
    // Create test workspace
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status, settings) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING',
      [
        testWorkspaceId,
        'Multi-Conversation Test Workspace',
        'multi-conv-test',
        'active',
        JSON.stringify({
          auto_assignment: true,
          max_concurrent_conversations: 5,
          priority_routing: true,
          skill_based_routing: true,
          business_hours: {
            enabled: true,
            timezone: 'America/New_York',
            monday: { start: '09:00', end: '17:00' }
          }
        })
      ]
    );

    // Create test WhatsApp instance
    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, phone_number, status) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Multi-Conv Test Instance', 'multi_conv_test_instance', '+5511999000222', 'connected']
    );

    // Create test agents
    for (let agent of testAgents) {
      const agentResult = await db.query(
        'INSERT INTO users (workspace_id, email, name, role, status, skills, settings) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [
          testWorkspaceId,
          agent.email,
          agent.name,
          agent.role,
          agent.status,
          JSON.stringify(agent.skills),
          JSON.stringify({ max_concurrent_conversations: agent.role === 'senior_agent' ? 8 : 5 })
        ]
      );
      agent.id = agentResult.rows[0].id;
      createdRecords.push({ table: 'users', id: agent.id });
    }
  }

  async function cleanupTestData() {
    // Clean up in reverse dependency order
    for (const record of createdRecords.reverse()) {
      await db.query(`DELETE FROM ${record.table} WHERE id = $1`, [record.id]);
    }
  }

  describe('Simultaneous Customer Conversations', () => {
    it('MULTI 1: Multiple customers start conversations simultaneously', async () => {
      console.log('🌊 MULTI 1: Testing simultaneous conversation initiation...');

      // All customers send initial messages at nearly the same time
      const webhookPromises = testCustomers.map((customer, index) => {
        const webhookPayload = {
          instanceKey: 'multi_conv_test_instance',
          data: {
            key: {
              remoteJid: `${customer.phone.replace('+', '')}@s.whatsapp.net`,
              fromMe: false,
              id: `MULTI_INIT_${index}_${Date.now()}`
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

      // Verify all conversations were created successfully
      responses.forEach((response, index) => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.conversationId).toBeDefined();
        expect(response.body.contactId).toBeDefined();

        conversationIds.push(response.body.conversationId);
        messageIds.push(response.body.messageId);
        
        createdRecords.push({ table: 'contacts', id: response.body.contactId });
        createdRecords.push({ table: 'conversations', id: response.body.conversationId });
        createdRecords.push({ table: 'messages', id: response.body.messageId });
      });

      // Verify all conversations are in the queue
      const conversationQuery = await db.query(
        'SELECT COUNT(*) as count FROM conversations WHERE workspace_id = $1 AND status IN ($2, $3)',
        [testWorkspaceId, 'active', 'waiting']
      );

      expect(parseInt(conversationQuery.rows[0].count)).toBe(testCustomers.length);

      console.log(`✅ ${testCustomers.length} simultaneous conversations created successfully`);
    });

    it('MULTI 2: Automatic conversation prioritization and routing', async () => {
      console.log('🎯 MULTI 2: Testing automatic prioritization and routing...');

      // Check conversation queue with priorities
      const queueResponse = await request(app)
        .get('/api/conversations/queue')
        .set('Authorization', authToken)
        .query({ workspaceId: testWorkspaceId })
        .expect(200);

      expect(queueResponse.body.success).toBe(true);
      expect(queueResponse.body.queue).toBeDefined();

      const queue = queueResponse.body.queue;
      expect(queue.length).toBe(testCustomers.length);

      // Verify conversations are prioritized correctly (urgent first, then high, medium, low)
      const priorities = queue.map(conv => conv.priority);
      const urgentIndex = priorities.indexOf('urgent');
      const highIndex = priorities.indexOf('high');
      const lowIndex = priorities.indexOf('low');

      expect(urgentIndex).toBeLessThan(highIndex);
      expect(highIndex).toBeLessThan(lowIndex);

      // Verify skill-based routing assignments
      const technicalSupportConv = queue.find(conv => 
        conv.inquiry_type === 'technical_support' && conv.priority === 'urgent'
      );
      expect(technicalSupportConv.suggested_agent_id).toBeDefined();

      console.log('✅ Conversation prioritization and routing working correctly');
    });

    it('MULTI 3: Agent assignment and load balancing', async () => {
      console.log('⚖️ MULTI 3: Testing agent assignment and load balancing...');

      // Assign conversations to agents
      const assignmentResults = [];

      for (let i = 0; i < conversationIds.length; i++) {
        const conversationId = conversationIds[i];
        const customer = testCustomers[i];

        // Find best available agent for this conversation
        const assignmentResponse = await request(app)
          .post(`/api/conversations/${conversationId}/auto-assign`)
          .set('Authorization', authToken)
          .expect(200);

        expect(assignmentResponse.body.success).toBe(true);
        expect(assignmentResponse.body.assignedAgentId).toBeDefined();

        assignmentResults.push({
          conversationId,
          agentId: assignmentResponse.body.assignedAgentId,
          customer: customer
        });

        // Small delay to simulate realistic assignment timing
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Verify load balancing - no agent should be overloaded
      const agentAssignmentCounts = {};
      assignmentResults.forEach(result => {
        agentAssignmentCounts[result.agentId] = (agentAssignmentCounts[result.agentId] || 0) + 1;
      });

      // No agent should have more than their configured maximum
      for (const [agentId, count] of Object.entries(agentAssignmentCounts)) {
        const agent = testAgents.find(a => a.id === agentId);
        const maxConcurrent = agent?.role === 'senior_agent' ? 8 : 5;
        expect(count).toBeLessThanOrEqual(maxConcurrent);
      }

      // Verify skill-based assignments
      const urgentTechSupport = assignmentResults.find(r => 
        r.customer.priority === 'urgent' && r.customer.inquiry_type === 'technical_support'
      );
      const assignedAgent = testAgents.find(a => a.id === urgentTechSupport.agentId);
      expect(assignedAgent.skills).toContain('technical_support');

      console.log('✅ Agent assignment and load balancing working correctly');
      console.log(`Agent assignment distribution:`, agentAssignmentCounts);
    });
  });

  describe('Agent Multi-Conversation Management', () => {
    it('MULTI 4: Agent dashboard shows all assigned conversations', async () => {
      console.log('📊 MULTI 4: Testing agent multi-conversation dashboard...');

      const agent1 = testAgents[0];

      // Get agent's assigned conversations
      const dashboardResponse = await request(app)
        .get('/api/agent/dashboard')
        .set('Authorization', authToken)
        .query({ agentId: agent1.id })
        .expect(200);

      expect(dashboardResponse.body.success).toBe(true);
      expect(dashboardResponse.body.conversations).toBeDefined();

      const assignedConversations = dashboardResponse.body.conversations;
      expect(assignedConversations.length).toBeGreaterThan(0);

      // Verify conversation details
      assignedConversations.forEach(conversation => {
        expect(conversation.id).toBeDefined();
        expect(conversation.contact).toBeDefined();
        expect(conversation.last_message).toBeDefined();
        expect(conversation.unread_count).toBeGreaterThanOrEqual(0);
        expect(conversation.priority).toBeDefined();
        expect(conversation.assigned_to).toBe(agent1.id);
      });

      // Verify dashboard statistics
      expect(dashboardResponse.body.stats).toBeDefined();
      expect(dashboardResponse.body.stats.active_conversations).toBeDefined();
      expect(dashboardResponse.body.stats.pending_conversations).toBeDefined();
      expect(dashboardResponse.body.stats.avg_response_time).toBeDefined();

      console.log(`✅ Agent dashboard shows ${assignedConversations.length} assigned conversations`);
    });

    it('MULTI 5: Agent switches between multiple conversations', async () => {
      console.log('🔀 MULTI 5: Testing conversation switching workflow...');

      const agent1 = testAgents[0];

      // Get agent's first two conversations
      const agentConversations = await db.query(
        'SELECT id FROM conversations WHERE assigned_to = $1 LIMIT 2',
        [agent1.id]
      );

      expect(agentConversations.rows.length).toBeGreaterThanOrEqual(2);

      const conv1Id = agentConversations.rows[0].id;
      const conv2Id = agentConversations.rows[1].id;

      // Agent opens first conversation
      const conv1Response = await request(app)
        .get(`/api/conversations/${conv1Id}/messages`)
        .set('Authorization', authToken)
        .expect(200);

      expect(conv1Response.body.success).toBe(true);
      expect(conv1Response.body.messages.length).toBeGreaterThan(0);

      // Mock WhatsApp message sending
      mockEvolutionApi.sendMessage = jest.fn().mockResolvedValue({
        success: true,
        messageId: `AGENT_REPLY_${Date.now()}`,
        status: 'sent'
      });

      // Agent replies to first conversation
      const reply1Response = await request(app)
        .post(`/api/conversations/${conv1Id}/messages`)
        .set('Authorization', authToken)
        .send({
          content: 'Thank you for contacting us! I\'m looking into your request right now.',
          type: 'text'
        })
        .expect(201);

      expect(reply1Response.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: reply1Response.body.messageId });

      // Agent switches to second conversation
      const conv2Response = await request(app)
        .get(`/api/conversations/${conv2Id}/messages`)
        .set('Authorization', authToken)
        .expect(200);

      expect(conv2Response.body.success).toBe(true);

      // Agent replies to second conversation
      const reply2Response = await request(app)
        .post(`/api/conversations/${conv2Id}/messages`)
        .set('Authorization', authToken)
        .send({
          content: 'Hi! I\'m here to help you with your inquiry. Let me check the details.',
          type: 'text'
        })
        .expect(201);

      expect(reply2Response.body.success).toBe(true);
      createdRecords.push({ table: 'messages', id: reply2Response.body.messageId });

      // Verify both messages were sent successfully
      expect(mockEvolutionApi.sendMessage).toHaveBeenCalledTimes(2);

      console.log('✅ Agent conversation switching working correctly');
    });

    it('MULTI 6: Conversation status management and updates', async () => {
      console.log('📝 MULTI 6: Testing conversation status management...');

      const agent1 = testAgents[0];

      // Get one of agent's conversations
      const conversationQuery = await db.query(
        'SELECT id FROM conversations WHERE assigned_to = $1 LIMIT 1',
        [agent1.id]
      );

      const conversationId = conversationQuery.rows[0].id;

      // Agent updates conversation status to "in_progress"
      const statusUpdateResponse = await request(app)
        .put(`/api/conversations/${conversationId}/status`)
        .set('Authorization', authToken)
        .send({
          status: 'in_progress',
          notes: 'Working on resolving the customer\'s technical issue'
        })
        .expect(200);

      expect(statusUpdateResponse.body.success).toBe(true);

      // Verify status was updated
      const updatedConversationQuery = await db.query(
        'SELECT status, status_notes FROM conversations WHERE id = $1',
        [conversationId]
      );

      expect(updatedConversationQuery.rows[0].status).toBe('in_progress');
      expect(updatedConversationQuery.rows[0].status_notes).toContain('technical issue');

      // Agent adds internal note
      const noteResponse = await request(app)
        .post(`/api/conversations/${conversationId}/notes`)
        .set('Authorization', authToken)
        .send({
          content: 'Customer is experiencing login issues. Investigating database connectivity.',
          type: 'internal',
          priority: 'medium'
        })
        .expect(201);

      expect(noteResponse.body.success).toBe(true);
      createdRecords.push({ table: 'conversation_notes', id: noteResponse.body.noteId });

      // Later, agent resolves the conversation
      const resolveResponse = await request(app)
        .put(`/api/conversations/${conversationId}/resolve`)
        .set('Authorization', authToken)
        .send({
          resolution_notes: 'Login issue resolved. Password reset sent to customer email.',
          satisfaction_requested: true
        })
        .expect(200);

      expect(resolveResponse.body.success).toBe(true);

      // Verify conversation was resolved
      const resolvedConversationQuery = await db.query(
        'SELECT status, resolved_at, resolution_notes FROM conversations WHERE id = $1',
        [conversationId]
      );

      expect(resolvedConversationQuery.rows[0].status).toBe('resolved');
      expect(resolvedConversationQuery.rows[0].resolved_at).toBeTruthy();
      expect(resolvedConversationQuery.rows[0].resolution_notes).toContain('Password reset');

      console.log('✅ Conversation status management working correctly');
    });
  });

  describe('Queue Management and Escalation', () => {
    it('MULTI 7: Conversation queue management and redistribution', async () => {
      console.log('📋 MULTI 7: Testing queue management and redistribution...');

      // Create a high-priority conversation that needs immediate attention
      const urgentWebhookPayload = {
        instanceKey: 'multi_conv_test_instance',
        data: {
          key: {
            remoteJid: '5511999888000@s.whatsapp.net',
            fromMe: false,
            id: `URGENT_QUEUE_MSG_${Date.now()}`
          },
          message: {
            conversation: 'CRITICAL: Our entire system is down and affecting all our customers!'
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: 'Enterprise Customer'
        }
      };

      const urgentResponse = await request(app)
        .post('/webhook/whatsapp')
        .send(urgentWebhookPayload)
        .expect(200);

      const urgentConversationId = urgentResponse.body.conversationId;
      createdRecords.push({ table: 'contacts', id: urgentResponse.body.contactId });
      createdRecords.push({ table: 'conversations', id: urgentConversationId });
      createdRecords.push({ table: 'messages', id: urgentResponse.body.messageId });

      // Mark as urgent priority
      await request(app)
        .put(`/api/conversations/${urgentConversationId}/priority`)
        .set('Authorization', authToken)
        .send({ priority: 'critical' })
        .expect(200);

      // Check queue reordering
      const queueResponse = await request(app)
        .get('/api/conversations/queue')
        .set('Authorization', authToken)
        .query({ workspaceId: testWorkspaceId })
        .expect(200);

      const queue = queueResponse.body.queue;
      const criticalConversation = queue.find(conv => conv.id === urgentConversationId);
      
      expect(criticalConversation).toBeDefined();
      expect(criticalConversation.priority).toBe('critical');
      expect(queue.indexOf(criticalConversation)).toBe(0); // Should be first in queue

      // Test automatic reassignment to senior agent
      const reassignResponse = await request(app)
        .post(`/api/conversations/${urgentConversationId}/escalate`)
        .set('Authorization', authToken)
        .send({
          escalation_reason: 'Critical system outage requires senior agent',
          target_role: 'senior_agent'
        })
        .expect(200);

      expect(reassignResponse.body.success).toBe(true);
      expect(reassignResponse.body.reassigned_to).toBeDefined();

      // Verify it was assigned to a senior agent
      const seniorAgent = testAgents.find(agent => agent.role === 'senior_agent');
      expect(reassignResponse.body.reassigned_to).toBe(seniorAgent.id);

      console.log('✅ Queue management and redistribution working correctly');
    });

    it('MULTI 8: Supervisor oversight and intervention', async () => {
      console.log('👨‍💼 MULTI 8: Testing supervisor oversight capabilities...');

      const supervisor = testAgents.find(agent => agent.role === 'supervisor');

      // Supervisor views all active conversations
      const supervisorDashboardResponse = await request(app)
        .get('/api/supervisor/dashboard')
        .set('Authorization', authToken)
        .query({ supervisorId: supervisor.id })
        .expect(200);

      expect(supervisorDashboardResponse.body.success).toBe(true);
      expect(supervisorDashboardResponse.body.all_conversations).toBeDefined();
      expect(supervisorDashboardResponse.body.agent_performance).toBeDefined();

      const allConversations = supervisorDashboardResponse.body.all_conversations;
      expect(allConversations.length).toBeGreaterThan(0);

      // Supervisor identifies a conversation that needs intervention
      const problematicConversation = allConversations.find(conv => 
        conv.status === 'in_progress' && conv.duration_minutes > 30
      );

      if (problematicConversation) {
        // Supervisor intervenes and reassigns conversation
        const interventionResponse = await request(app)
          .post(`/api/conversations/${problematicConversation.id}/supervisor-intervention`)
          .set('Authorization', authToken)
          .send({
            supervisorId: supervisor.id,
            action: 'reassign',
            targetAgentId: testAgents[1].id,
            intervention_notes: 'Reassigning due to extended duration without resolution',
            notify_customer: true
          })
          .expect(200);

        expect(interventionResponse.body.success).toBe(true);

        // Verify reassignment
        const reassignedConvQuery = await db.query(
          'SELECT assigned_to, supervisor_notes FROM conversations WHERE id = $1',
          [problematicConversation.id]
        );

        expect(reassignedConvQuery.rows[0].assigned_to).toBe(testAgents[1].id);
        expect(reassignedConvQuery.rows[0].supervisor_notes).toContain('extended duration');
      }

      // Supervisor reviews performance metrics
      const performanceResponse = await request(app)
        .get('/api/supervisor/performance-metrics')
        .set('Authorization', authToken)
        .query({
          supervisorId: supervisor.id,
          timeframe: '1d'
        })
        .expect(200);

      expect(performanceResponse.body.success).toBe(true);
      expect(performanceResponse.body.metrics).toBeDefined();

      const metrics = performanceResponse.body.metrics;
      expect(metrics.total_conversations).toBeGreaterThan(0);
      expect(metrics.avg_response_time).toBeDefined();
      expect(metrics.agent_performance).toBeDefined();

      console.log('✅ Supervisor oversight and intervention working correctly');
    });
  });

  describe('Performance and Analytics', () => {
    it('MULTI 9: Real-time conversation analytics and metrics', async () => {
      console.log('📈 MULTI 9: Testing real-time analytics...');

      // Get comprehensive analytics
      const analyticsResponse = await request(app)
        .get('/api/analytics/conversations')
        .set('Authorization', authToken)
        .query({
          workspaceId: testWorkspaceId,
          timeframe: '1h',
          includeRealtime: true
        })
        .expect(200);

      expect(analyticsResponse.body.success).toBe(true);
      expect(analyticsResponse.body.data).toBeDefined();

      const analytics = analyticsResponse.body.data;

      // Verify key metrics are present
      expect(analytics.active_conversations).toBeGreaterThan(0);
      expect(analytics.avg_response_time_seconds).toBeDefined();
      expect(analytics.conversations_by_priority).toBeDefined();
      expect(analytics.conversations_by_status).toBeDefined();
      expect(analytics.agent_workload).toBeDefined();

      // Verify priority distribution
      const priorityStats = analytics.conversations_by_priority;
      expect(priorityStats.urgent + priorityStats.high + priorityStats.medium + priorityStats.low)
        .toEqual(analytics.total_conversations);

      // Verify agent workload metrics
      const agentWorkload = analytics.agent_workload;
      expect(Array.isArray(agentWorkload)).toBe(true);
      agentWorkload.forEach(agent => {
        expect(agent.agent_id).toBeDefined();
        expect(agent.active_conversations).toBeDefined();
        expect(agent.avg_response_time).toBeDefined();
      });

      console.log('✅ Real-time analytics:', {
        active: analytics.active_conversations,
        avgResponseTime: analytics.avg_response_time_seconds,
        totalConversations: analytics.total_conversations
      });
    });

    it('MULTI 10: Performance benchmarking and SLA monitoring', async () => {
      console.log('⏱️ MULTI 10: Testing performance benchmarking...');

      // Set SLA targets
      const slaTargets = {
        first_response_time_minutes: 2,
        avg_response_time_minutes: 5,
        resolution_time_hours: 24,
        customer_satisfaction_min: 4.0
      };

      // Get SLA compliance report
      const slaResponse = await request(app)
        .get('/api/analytics/sla-compliance')
        .set('Authorization', authToken)
        .query({
          workspaceId: testWorkspaceId,
          timeframe: '1d'
        })
        .expect(200);

      expect(slaResponse.body.success).toBe(true);
      expect(slaResponse.body.sla_metrics).toBeDefined();

      const slaMetrics = slaResponse.body.sla_metrics;

      // Verify SLA metrics structure
      expect(slaMetrics.first_response_time).toBeDefined();
      expect(slaMetrics.avg_response_time).toBeDefined();
      expect(slaMetrics.resolution_time).toBeDefined();
      expect(slaMetrics.compliance_percentage).toBeDefined();

      // Check first response time compliance
      if (slaMetrics.first_response_time.avg_minutes) {
        const firstResponseCompliant = slaMetrics.first_response_time.avg_minutes <= slaTargets.first_response_time_minutes;
        console.log(`First Response Time: ${slaMetrics.first_response_time.avg_minutes}min (Target: ${slaTargets.first_response_time_minutes}min) - ${firstResponseCompliant ? 'PASS' : 'FAIL'}`);
      }

      // Get performance benchmarks against industry standards
      const benchmarkResponse = await request(app)
        .get('/api/analytics/performance-benchmark')
        .set('Authorization', authToken)
        .query({
          workspaceId: testWorkspaceId,
          industry: 'technology',
          company_size: 'medium'
        })
        .expect(200);

      expect(benchmarkResponse.body.success).toBe(true);
      expect(benchmarkResponse.body.benchmark_data).toBeDefined();

      const benchmarks = benchmarkResponse.body.benchmark_data;
      expect(benchmarks.industry_avg_response_time).toBeDefined();
      expect(benchmarks.percentile_ranking).toBeDefined();
      expect(benchmarks.improvement_suggestions).toBeDefined();

      console.log('✅ Performance benchmarking completed:', {
        compliancePercentage: slaMetrics.compliance_percentage,
        industryRanking: benchmarks.percentile_ranking
      });
    });
  });

  describe('Scale and Stress Testing', () => {
    it('MULTI 11: High-volume concurrent conversation handling', async () => {
      console.log('🚀 MULTI 11: Testing high-volume concurrent conversations...');

      const highVolumeCustomers = [];
      for (let i = 0; i < 20; i++) {
        highVolumeCustomers.push({
          phone: `+5511${888000000 + i}`,
          name: `Volume Test Customer ${i}`,
          message: `High volume test message ${i}. This is to test system capacity under load.`
        });
      }

      // Send all messages simultaneously
      const startTime = Date.now();
      const highVolumePromises = highVolumeCustomers.map((customer, index) => {
        const webhookPayload = {
          instanceKey: 'multi_conv_test_instance',
          data: {
            key: {
              remoteJid: `${customer.phone.replace('+', '')}@s.whatsapp.net`,
              fromMe: false,
              id: `HIGH_VOLUME_${index}_${Date.now()}`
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

      const responses = await Promise.allSettled(highVolumePromises);
      const processingTime = Date.now() - startTime;

      // Analyze results
      const successful = responses.filter(r => 
        r.status === 'fulfilled' && r.value.status === 200
      ).length;

      const failed = responses.length - successful;

      console.log(`📊 High Volume Results:`);
      console.log(`- Total messages: ${responses.length}`);
      console.log(`- Successful: ${successful}`);
      console.log(`- Failed: ${failed}`);
      console.log(`- Processing time: ${processingTime}ms`);
      console.log(`- Throughput: ${(successful / processingTime * 1000).toFixed(2)} messages/second`);

      // Performance assertions
      expect(successful / responses.length).toBeGreaterThan(0.95); // 95% success rate
      expect(processingTime).toBeLessThan(30000); // Complete within 30 seconds

      // Add successful records to cleanup
      responses.forEach(response => {
        if (response.status === 'fulfilled' && response.value.body.success) {
          createdRecords.push({ table: 'contacts', id: response.value.body.contactId });
          createdRecords.push({ table: 'conversations', id: response.value.body.conversationId });
          createdRecords.push({ table: 'messages', id: response.value.body.messageId });
        }
      });

      console.log('✅ High-volume concurrent conversation handling completed');
    });

    it('MULTI 12: Agent capacity and workload balancing under stress', async () => {
      console.log('⚖️ MULTI 12: Testing agent capacity under stress...');

      // Get all active conversations
      const activeConversationsQuery = await db.query(
        'SELECT id, assigned_to FROM conversations WHERE workspace_id = $1 AND status IN ($2, $3, $4)',
        [testWorkspaceId, 'active', 'waiting', 'in_progress']
      );

      const totalActiveConversations = activeConversationsQuery.rows.length;

      // Check agent workload distribution
      const workloadResponse = await request(app)
        .get('/api/analytics/agent-workload')
        .set('Authorization', authToken)
        .query({ workspaceId: testWorkspaceId })
        .expect(200);

      expect(workloadResponse.body.success).toBe(true);
      const agentWorkloads = workloadResponse.body.workloads;

      // Verify workload balancing
      const workloadCounts = agentWorkloads.map(agent => agent.active_conversations);
      const maxWorkload = Math.max(...workloadCounts);
      const minWorkload = Math.min(...workloadCounts);
      const workloadVariance = maxWorkload - minWorkload;

      console.log(`📊 Agent Workload Distribution:`);
      agentWorkloads.forEach(agent => {
        console.log(`- Agent ${agent.agent_name}: ${agent.active_conversations} conversations`);
      });
      console.log(`- Workload variance: ${workloadVariance} conversations`);
      console.log(`- Total conversations: ${totalActiveConversations}`);

      // Workload should be reasonably balanced (variance shouldn't exceed 3 conversations)
      expect(workloadVariance).toBeLessThanOrEqual(3);

      // Test auto-rebalancing when agent becomes unavailable
      const overloadedAgent = agentWorkloads.find(agent => agent.active_conversations > 0);
      if (overloadedAgent) {
        // Mark agent as unavailable
        await request(app)
          .put(`/api/agents/${overloadedAgent.agent_id}/status`)
          .set('Authorization', authToken)
          .send({ status: 'unavailable' })
          .expect(200);

        // Trigger conversation redistribution
        const redistributeResponse = await request(app)
          .post('/api/conversations/redistribute')
          .set('Authorization', authToken)
          .send({
            fromAgentId: overloadedAgent.agent_id,
            reason: 'agent_unavailable'
          })
          .expect(200);

        expect(redistributeResponse.body.success).toBe(true);
        expect(redistributeResponse.body.redistributed_count).toBeGreaterThan(0);

        console.log(`✅ Redistributed ${redistributeResponse.body.redistributed_count} conversations`);

        // Restore agent availability for cleanup
        await request(app)
          .put(`/api/agents/${overloadedAgent.agent_id}/status`)
          .set('Authorization', authToken)
          .send({ status: 'available' })
          .expect(200);
      }

      console.log('✅ Agent capacity and workload balancing under stress completed');
    });
  });
});