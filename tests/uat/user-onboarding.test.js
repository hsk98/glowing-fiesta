/**
 * User Acceptance Tests: Complete User Onboarding Flow
 * Tests the complete user journey from signup to first message
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { JSDOM } = require('jsdom');

describe('User Onboarding User Acceptance Tests', () => {
  let app;
  let db;
  let createdUsers = [];
  let createdWorkspaces = [];
  let createdInstances = [];

  const testUserData = {
    email: 'newuser@example.com',
    password: 'SecurePassword123!',
    firstName: 'John',
    lastName: 'Smith',
    companyName: 'Test Company',
    phone: '+1234567890'
  };

  beforeAll(async () => {
    console.log('🎯 Starting User Onboarding UAT...');
    
    app = createApp();
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test'
    });

    // Clean up any existing test data
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await db.end();
    
    console.log('✅ User Onboarding UAT completed successfully!');
  });

  async function cleanupTestUsers() {
    // Clean up in reverse dependency order
    for (const instanceId of createdInstances) {
      await db.query('DELETE FROM whatsapp_instances WHERE id = $1', [instanceId]);
    }
    for (const userId of createdUsers) {
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    for (const workspaceId of createdWorkspaces) {
      await db.query('DELETE FROM workspaces WHERE id = $1', [workspaceId]);
    }
    
    createdUsers = [];
    createdWorkspaces = [];
    createdInstances = [];
  }

  describe('Complete User Journey: From Signup to First Message', () => {
    let userToken;
    let workspaceId;
    let userId;

    it('STEP 1: User can register a new account', async () => {
      console.log('👤 STEP 1: Testing user registration...');

      const registrationResponse = await request(app)
        .post('/auth/register')
        .send(testUserData)
        .expect(201);

      expect(registrationResponse.body.success).toBe(true);
      expect(registrationResponse.body.user).toBeDefined();
      expect(registrationResponse.body.user.email).toBe(testUserData.email);
      expect(registrationResponse.body.token).toBeDefined();
      expect(registrationResponse.body.workspace).toBeDefined();

      userId = registrationResponse.body.user.id;
      workspaceId = registrationResponse.body.workspace.id;
      userToken = registrationResponse.body.token;

      createdUsers.push(userId);
      createdWorkspaces.push(workspaceId);

      // Verify user was created in database
      const userQuery = await db.query(
        'SELECT * FROM users WHERE id = $1',
        [userId]
      );
      expect(userQuery.rows).toHaveLength(1);
      expect(userQuery.rows[0].email).toBe(testUserData.email);
      expect(userQuery.rows[0].is_active).toBe(true);

      // Verify workspace was created
      const workspaceQuery = await db.query(
        'SELECT * FROM workspaces WHERE id = $1',
        [workspaceId]
      );
      expect(workspaceQuery.rows).toHaveLength(1);
      expect(workspaceQuery.rows[0].name).toBe(testUserData.companyName);

      console.log('✅ User registration successful');
    });

    it('STEP 2: User can verify email and complete profile', async () => {
      console.log('📧 STEP 2: Testing email verification...');

      // Get verification token (in real app, this would be sent via email)
      const tokenQuery = await db.query(
        'SELECT email_verification_token FROM users WHERE id = $1',
        [userId]
      );

      const verificationToken = tokenQuery.rows[0].email_verification_token;

      const verificationResponse = await request(app)
        .post('/auth/verify-email')
        .send({ token: verificationToken })
        .expect(200);

      expect(verificationResponse.body.success).toBe(true);

      // Verify email was marked as verified
      const verifiedUserQuery = await db.query(
        'SELECT email_verified FROM users WHERE id = $1',
        [userId]
      );
      expect(verifiedUserQuery.rows[0].email_verified).toBe(true);

      // Update profile with additional information
      const profileUpdateResponse = await request(app)
        .put('/api/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          timezone: 'America/New_York',
          language: 'en',
          phone: testUserData.phone,
          avatar: 'https://example.com/avatar.jpg'
        })
        .expect(200);

      expect(profileUpdateResponse.body.success).toBe(true);

      console.log('✅ Email verification and profile completion successful');
    });

    it('STEP 3: User can configure workspace settings', async () => {
      console.log('⚙️ STEP 3: Testing workspace configuration...');

      const workspaceSettings = {
        businessHours: {
          enabled: true,
          timezone: 'America/New_York',
          monday: { start: '09:00', end: '17:00' },
          tuesday: { start: '09:00', end: '17:00' },
          wednesday: { start: '09:00', end: '17:00' },
          thursday: { start: '09:00', end: '17:00' },
          friday: { start: '09:00', end: '17:00' },
          saturday: { start: '10:00', end: '14:00' },
          sunday: { start: '', end: '' }
        },
        autoAssignment: true,
        defaultResponseTemplates: [
          'Thank you for contacting us! We will get back to you shortly.',
          'We have received your message and will respond within 24 hours.'
        ],
        language: 'en',
        currency: 'USD'
      };

      const settingsResponse = await request(app)
        .put('/api/workspace/settings')
        .set('Authorization', `Bearer ${userToken}`)
        .send(workspaceSettings)
        .expect(200);

      expect(settingsResponse.body.success).toBe(true);

      // Verify settings were saved
      const workspaceQuery = await db.query(
        'SELECT settings FROM workspaces WHERE id = $1',
        [workspaceId]
      );

      const savedSettings = workspaceQuery.rows[0].settings;
      expect(savedSettings.businessHours.enabled).toBe(true);
      expect(savedSettings.autoAssignment).toBe(true);

      console.log('✅ Workspace configuration successful');
    });

    it('STEP 4: User can connect Bitrix24 integration', async () => {
      console.log('🔗 STEP 4: Testing Bitrix24 integration setup...');

      const bitrixConfig = {
        name: 'My Bitrix24 CRM',
        domain: 'testcompany.bitrix24.com',
        clientId: 'local.test_client_id.12345',
        clientSecret: 'test_client_secret_value',
        settings: {
          syncContacts: true,
          syncDeals: true,
          autoCreateLeads: true,
          defaultResponsible: 1,
          leadSource: 'WhatsApp',
          contactFieldsMapping: {
            PHONE: 'phone_number',
            NAME: 'name',
            EMAIL: 'email'
          }
        }
      };

      const bitrixResponse = await request(app)
        .post('/api/bitrix24/connections')
        .set('Authorization', `Bearer ${userToken}`)
        .send(bitrixConfig)
        .expect(201);

      expect(bitrixResponse.body.success).toBe(true);
      expect(bitrixResponse.body.connection.domain).toBe(bitrixConfig.domain);

      // Test Bitrix24 connection
      const testConnectionResponse = await request(app)
        .post(`/api/bitrix24/connections/${bitrixResponse.body.connection.id}/test`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(testConnectionResponse.body.success).toBe(true);
      expect(testConnectionResponse.body.status).toBe('connected');

      console.log('✅ Bitrix24 integration setup successful');
    });

    it('STEP 5: User can create and configure WhatsApp instance', async () => {
      console.log('📱 STEP 5: Testing WhatsApp instance creation...');

      const whatsappInstanceData = {
        name: 'Main Business Line',
        settings: {
          webhookEnabled: true,
          autoReply: {
            enabled: true,
            message: 'Thank you for contacting us! We will respond shortly during business hours.',
            delaySeconds: 5
          },
          typingSimulation: true,
          readReceipts: true,
          businessHoursOnly: true
        }
      };

      const instanceResponse = await request(app)
        .post('/api/whatsapp/instances')
        .set('Authorization', `Bearer ${userToken}`)
        .send(whatsappInstanceData)
        .expect(201);

      expect(instanceResponse.body.success).toBe(true);
      expect(instanceResponse.body.instance.name).toBe(whatsappInstanceData.name);
      expect(instanceResponse.body.instance.qr_code).toBeDefined();

      const instanceId = instanceResponse.body.instance.id;
      createdInstances.push(instanceId);

      // Verify instance was created in database
      const instanceQuery = await db.query(
        'SELECT * FROM whatsapp_instances WHERE id = $1',
        [instanceId]
      );
      expect(instanceQuery.rows).toHaveLength(1);
      expect(instanceQuery.rows[0].workspace_id).toBe(workspaceId);

      console.log('✅ WhatsApp instance creation successful');
      console.log(`📱 QR Code available for scanning: ${instanceResponse.body.instance.qr_code ? 'Yes' : 'No'}`);
    });

    it('STEP 6: User can view onboarding dashboard and progress', async () => {
      console.log('📊 STEP 6: Testing onboarding dashboard...');

      const dashboardResponse = await request(app)
        .get('/api/onboarding/dashboard')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(dashboardResponse.body.success).toBe(true);
      expect(dashboardResponse.body.progress).toBeDefined();

      const progress = dashboardResponse.body.progress;
      expect(progress.accountCreated).toBe(true);
      expect(progress.emailVerified).toBe(true);
      expect(progress.workspaceConfigured).toBe(true);
      expect(progress.bitrix24Connected).toBe(true);
      expect(progress.whatsappInstanceCreated).toBe(true);
      expect(progress.completionPercentage).toBeGreaterThan(80);

      // Check onboarding checklist
      expect(dashboardResponse.body.checklist).toBeDefined();
      const checklist = dashboardResponse.body.checklist;
      
      const completedItems = checklist.filter(item => item.completed);
      expect(completedItems.length).toBeGreaterThan(4);

      console.log(`✅ Onboarding progress: ${progress.completionPercentage}% complete`);
    });

    it('STEP 7: User receives onboarding completion confirmation', async () => {
      console.log('🎉 STEP 7: Testing onboarding completion...');

      const completionResponse = await request(app)
        .post('/api/onboarding/complete')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(completionResponse.body.success).toBe(true);
      expect(completionResponse.body.message).toContain('congratulations');

      // Verify user onboarding status
      const userQuery = await db.query(
        'SELECT settings FROM users WHERE id = $1',
        [userId]
      );

      const userSettings = userQuery.rows[0].settings;
      expect(userSettings.onboarding_completed).toBe(true);
      expect(userSettings.onboarding_completed_at).toBeDefined();

      // Check if welcome email was queued
      const emailQueueQuery = await db.query(
        'SELECT * FROM email_queue WHERE recipient = $1 AND template = $2',
        [testUserData.email, 'onboarding_complete']
      );
      expect(emailQueueQuery.rows.length).toBeGreaterThan(0);

      console.log('✅ Onboarding completion successful');
    });
  });

  describe('First User Experience Tests', () => {
    let userToken;
    let workspaceId;

    beforeAll(async () => {
      // Create a fully onboarded user for first experience tests
      const user = await createFullyOnboardedUser();
      userToken = user.token;
      workspaceId = user.workspaceId;
    });

    async function createFullyOnboardedUser() {
      const userData = {
        email: 'experienced-user@example.com',
        password: 'SecurePassword123!',
        firstName: 'Jane',
        lastName: 'Doe',
        companyName: 'Experience Test Company'
      };

      const registrationResponse = await request(app)
        .post('/auth/register')
        .send(userData)
        .expect(201);

      createdUsers.push(registrationResponse.body.user.id);
      createdWorkspaces.push(registrationResponse.body.workspace.id);

      return {
        token: registrationResponse.body.token,
        userId: registrationResponse.body.user.id,
        workspaceId: registrationResponse.body.workspace.id
      };
    }

    it('EXPERIENCE 1: User can access and navigate the main dashboard', async () => {
      console.log('🏠 EXPERIENCE 1: Testing main dashboard access...');

      const dashboardResponse = await request(app)
        .get('/api/dashboard')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(dashboardResponse.body.success).toBe(true);
      expect(dashboardResponse.body.data).toBeDefined();

      const dashboardData = dashboardResponse.body.data;
      expect(dashboardData.stats).toBeDefined();
      expect(dashboardData.recentActivity).toBeDefined();
      expect(dashboardData.quickActions).toBeDefined();

      // Verify quick actions are available
      const quickActions = dashboardData.quickActions;
      expect(quickActions.some(action => action.type === 'create_whatsapp_instance')).toBe(true);
      expect(quickActions.some(action => action.type === 'view_conversations')).toBe(true);
      expect(quickActions.some(action => action.type === 'configure_bitrix24')).toBe(true);

      console.log('✅ Main dashboard access successful');
    });

    it('EXPERIENCE 2: User can view and manage team members', async () => {
      console.log('👥 EXPERIENCE 2: Testing team management...');

      // View current team
      const teamResponse = await request(app)
        .get('/api/team/members')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(teamResponse.body.success).toBe(true);
      expect(teamResponse.body.members).toBeDefined();
      expect(teamResponse.body.members.length).toBeGreaterThan(0); // Should include the owner

      // Invite new team member
      const inviteData = {
        email: 'team-member@example.com',
        role: 'agent',
        firstName: 'Team',
        lastName: 'Member'
      };

      const inviteResponse = await request(app)
        .post('/api/team/invite')
        .set('Authorization', `Bearer ${userToken}`)
        .send(inviteData)
        .expect(201);

      expect(inviteResponse.body.success).toBe(true);
      expect(inviteResponse.body.invitation).toBeDefined();

      // Verify invitation was created
      const invitationQuery = await db.query(
        'SELECT * FROM team_invitations WHERE email = $1 AND workspace_id = $2',
        [inviteData.email, workspaceId]
      );
      expect(invitationQuery.rows).toHaveLength(1);

      console.log('✅ Team management successful');
    });

    it('EXPERIENCE 3: User can configure notification preferences', async () => {
      console.log('🔔 EXPERIENCE 3: Testing notification configuration...');

      const notificationSettings = {
        email: {
          newMessage: true,
          assignedConversation: true,
          dailyDigest: true,
          weeklyReport: false
        },
        browser: {
          newMessage: true,
          assignedConversation: true,
          systemAlerts: true
        },
        sound: {
          enabled: true,
          volume: 0.7
        },
        quiet_hours: {
          enabled: true,
          start: '22:00',
          end: '08:00',
          timezone: 'America/New_York'
        }
      };

      const notificationResponse = await request(app)
        .put('/api/user/notifications')
        .set('Authorization', `Bearer ${userToken}`)
        .send(notificationSettings)
        .expect(200);

      expect(notificationResponse.body.success).toBe(true);

      // Verify settings were saved
      const userQuery = await db.query(
        'SELECT settings FROM users WHERE email = $1',
        ['experienced-user@example.com']
      );

      const userSettings = userQuery.rows[0].settings;
      expect(userSettings.notifications.email.newMessage).toBe(true);
      expect(userSettings.notifications.quiet_hours.enabled).toBe(true);

      console.log('✅ Notification configuration successful');
    });

    it('EXPERIENCE 4: User can access help and documentation', async () => {
      console.log('❓ EXPERIENCE 4: Testing help system access...');

      // Get help topics
      const helpTopicsResponse = await request(app)
        .get('/api/help/topics')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(helpTopicsResponse.body.success).toBe(true);
      expect(helpTopicsResponse.body.topics).toBeDefined();
      expect(helpTopicsResponse.body.topics.length).toBeGreaterThan(0);

      // Check for essential help topics
      const topics = helpTopicsResponse.body.topics;
      expect(topics.some(topic => topic.slug.includes('getting-started'))).toBe(true);
      expect(topics.some(topic => topic.slug.includes('whatsapp-setup'))).toBe(true);
      expect(topics.some(topic => topic.slug.includes('bitrix24-integration'))).toBe(true);

      // Get a specific help article
      const articleResponse = await request(app)
        .get('/api/help/articles/getting-started')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(articleResponse.body.success).toBe(true);
      expect(articleResponse.body.article).toBeDefined();
      expect(articleResponse.body.article.title).toBeDefined();
      expect(articleResponse.body.article.content).toBeDefined();

      console.log('✅ Help system access successful');
    });

    it('EXPERIENCE 5: User can submit support request', async () => {
      console.log('🎫 EXPERIENCE 5: Testing support request submission...');

      const supportRequest = {
        category: 'technical',
        subject: 'Issue with WhatsApp connection',
        description: 'I am having trouble connecting my WhatsApp instance. The QR code appears but scanning it does not establish the connection.',
        priority: 'medium',
        attachments: []
      };

      const supportResponse = await request(app)
        .post('/api/support/tickets')
        .set('Authorization', `Bearer ${userToken}`)
        .send(supportRequest)
        .expect(201);

      expect(supportResponse.body.success).toBe(true);
      expect(supportResponse.body.ticket).toBeDefined();
      expect(supportResponse.body.ticket.id).toBeDefined();
      expect(supportResponse.body.ticket.status).toBe('open');

      // Verify ticket was created
      const ticketQuery = await db.query(
        'SELECT * FROM support_tickets WHERE id = $1',
        [supportResponse.body.ticket.id]
      );
      expect(ticketQuery.rows).toHaveLength(1);
      expect(ticketQuery.rows[0].subject).toBe(supportRequest.subject);

      console.log('✅ Support request submission successful');
    });
  });

  describe('User Interface and Usability Tests', () => {
    it('UI 1: Registration form should have proper validation', async () => {
      console.log('🎨 UI 1: Testing registration form validation...');

      // Test with invalid email
      const invalidEmailResponse = await request(app)
        .post('/auth/register')
        .send({
          ...testUserData,
          email: 'invalid-email'
        })
        .expect(400);

      expect(invalidEmailResponse.body.success).toBe(false);
      expect(invalidEmailResponse.body.errors.email).toBeDefined();

      // Test with weak password
      const weakPasswordResponse = await request(app)
        .post('/auth/register')
        .send({
          ...testUserData,
          email: 'test-weak-password@example.com',
          password: '123'
        })
        .expect(400);

      expect(weakPasswordResponse.body.success).toBe(false);
      expect(weakPasswordResponse.body.errors.password).toBeDefined();

      // Test with missing required fields
      const missingFieldsResponse = await request(app)
        .post('/auth/register')
        .send({
          email: 'test-missing@example.com'
        })
        .expect(400);

      expect(missingFieldsResponse.body.success).toBe(false);
      expect(missingFieldsResponse.body.errors).toBeDefined();

      console.log('✅ Registration form validation working correctly');
    });

    it('UI 2: API responses should include helpful error messages', async () => {
      console.log('💬 UI 2: Testing error message quality...');

      // Test duplicate email registration
      const duplicateUser = {
        email: 'duplicate-test@example.com',
        password: 'SecurePassword123!',
        firstName: 'Test',
        lastName: 'User',
        companyName: 'Test Company'
      };

      // Create user first time
      await request(app)
        .post('/auth/register')
        .send(duplicateUser)
        .expect(201);

      // Try to create same user again
      const duplicateResponse = await request(app)
        .post('/auth/register')
        .send(duplicateUser)
        .expect(409);

      expect(duplicateResponse.body.success).toBe(false);
      expect(duplicateResponse.body.message).toContain('already exists');
      expect(duplicateResponse.body.suggestion).toBeDefined();

      console.log('✅ Error messages are user-friendly and helpful');
    });

    it('UI 3: Success responses should include next steps', async () => {
      console.log('🎯 UI 3: Testing success message guidance...');

      const newUser = {
        email: 'success-guidance@example.com',
        password: 'SecurePassword123!',
        firstName: 'Success',
        lastName: 'Test',
        companyName: 'Success Company'
      };

      const response = await request(app)
        .post('/auth/register')
        .send(newUser)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.nextSteps).toBeDefined();
      expect(response.body.nextSteps.length).toBeGreaterThan(0);

      const nextSteps = response.body.nextSteps;
      expect(nextSteps.some(step => step.action === 'verify_email')).toBe(true);
      expect(nextSteps.some(step => step.action === 'setup_whatsapp')).toBe(true);

      console.log('✅ Success responses include helpful next steps');
    });
  });

  describe('Accessibility and Mobile Responsiveness Tests', () => {
    it('A11Y 1: API should support screen reader requirements', async () => {
      console.log('♿ A11Y 1: Testing accessibility support...');

      // Test that API responses include accessibility-friendly descriptions
      const user = await createSimpleTestUser();

      const dashboardResponse = await request(app)
        .get('/api/dashboard')
        .set('Authorization', `Bearer ${user.token}`)
        .expect(200);

      expect(dashboardResponse.body.success).toBe(true);
      
      // Check for accessibility metadata
      expect(dashboardResponse.body.accessibility).toBeDefined();
      expect(dashboardResponse.body.accessibility.description).toBeDefined();
      expect(dashboardResponse.body.accessibility.screenReaderText).toBeDefined();

      console.log('✅ API supports accessibility requirements');
    });

    async function createSimpleTestUser() {
      const userData = {
        email: 'accessibility-test@example.com',
        password: 'SecurePassword123!',
        firstName: 'Access',
        lastName: 'User',
        companyName: 'Access Company'
      };

      const response = await request(app)
        .post('/auth/register')
        .send(userData)
        .expect(201);

      createdUsers.push(response.body.user.id);
      createdWorkspaces.push(response.body.workspace.id);

      return {
        token: response.body.token,
        userId: response.body.user.id,
        workspaceId: response.body.workspace.id
      };
    }
  });

  describe('Performance and User Experience Tests', () => {
    it('PERF 1: Registration and login should be fast', async () => {
      console.log('⚡ PERF 1: Testing registration and login performance...');

      const userData = {
        email: 'performance-test@example.com',
        password: 'SecurePassword123!',
        firstName: 'Performance',
        lastName: 'Test',
        companyName: 'Performance Company'
      };

      const registrationStart = Date.now();
      const registrationResponse = await request(app)
        .post('/auth/register')
        .send(userData)
        .expect(201);
      const registrationTime = Date.now() - registrationStart;

      expect(registrationTime).toBeLessThan(3000); // Should complete within 3 seconds
      
      createdUsers.push(registrationResponse.body.user.id);
      createdWorkspaces.push(registrationResponse.body.workspace.id);

      // Test login performance
      const loginStart = Date.now();
      const loginResponse = await request(app)
        .post('/auth/login')
        .send({
          email: userData.email,
          password: userData.password
        })
        .expect(200);
      const loginTime = Date.now() - loginStart;

      expect(loginTime).toBeLessThan(1000); // Should complete within 1 second
      expect(loginResponse.body.success).toBe(true);

      console.log(`✅ Registration: ${registrationTime}ms, Login: ${loginTime}ms`);
    });

    it('PERF 2: Dashboard should load quickly with data', async () => {
      console.log('📊 PERF 2: Testing dashboard load performance...');

      const user = await createSimpleTestUser();

      const dashboardStart = Date.now();
      const dashboardResponse = await request(app)
        .get('/api/dashboard')
        .set('Authorization', `Bearer ${user.token}`)
        .expect(200);
      const dashboardTime = Date.now() - dashboardStart;

      expect(dashboardTime).toBeLessThan(2000); // Should load within 2 seconds
      expect(dashboardResponse.body.success).toBe(true);
      expect(dashboardResponse.body.data).toBeDefined();

      console.log(`✅ Dashboard loaded in ${dashboardTime}ms`);
    });

    async function createSimpleTestUser() {
      const userData = {
        email: `perf-user-${Date.now()}@example.com`,
        password: 'SecurePassword123!',
        firstName: 'Perf',
        lastName: 'User',
        companyName: 'Perf Company'
      };

      const response = await request(app)
        .post('/auth/register')
        .send(userData)
        .expect(201);

      createdUsers.push(response.body.user.id);
      createdWorkspaces.push(response.body.workspace.id);

      return {
        token: response.body.token,
        userId: response.body.user.id,
        workspaceId: response.body.workspace.id
      };
    }
  });
});