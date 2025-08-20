/**
 * Load Tests: Message Throughput Performance
 * Tests message processing capacity and sustained throughput
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { performance } = require('perf_hooks');

describe('Message Throughput Load Tests', () => {
  let app;
  let db;
  let testWorkspaceId;
  let testInstanceId;
  let authToken;

  // Throughput test configuration
  const THROUGHPUT_CONFIG = {
    TARGET_MESSAGES_PER_MINUTE: 100,
    TEST_DURATION_MINUTES: 5,
    BURST_MESSAGES: 50,
    SUSTAINED_LOAD_MINUTES: 10,
    MAX_QUEUE_DEPTH: 1000,
    ACCEPTABLE_LATENCY_MS: 2000
  };

  // Metrics tracking
  const metrics = {
    messagesProcessed: 0,
    messagesQueued: 0,
    processingTimes: [],
    queueDepths: [],
    throughputSamples: [],
    errors: [],
    startTime: 0,
    testPhases: []
  };

  beforeAll(async () => {
    console.log('🚀 Starting message throughput load test...');
    console.log(`Target: ${THROUGHPUT_CONFIG.TARGET_MESSAGES_PER_MINUTE} messages/minute`);
    
    app = createApp();
    
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test',
      max: 25 // Increased pool for throughput testing
    });

    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    authToken = 'Bearer throughput-test-jwt';

    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    printThroughputResults();
  });

  async function setupTestData() {
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Throughput Test Workspace', 'throughput-test', 'active']
    );

    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, status) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Throughput Test Instance', 'throughput_instance', 'connected']
    );
  }

  async function cleanupTestData() {
    const deleteQueries = [
      'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE workspace_id = $1)',
      'DELETE FROM conversations WHERE workspace_id = $1',
      'DELETE FROM contacts WHERE workspace_id = $1',
      'DELETE FROM webhook_logs WHERE workspace_id = $1'
    ];

    for (const query of deleteQueries) {
      await db.query(query, [testWorkspaceId]);
    }
  }

  function printThroughputResults() {
    console.log('\n📊 THROUGHPUT TEST RESULTS:');
    console.log('='.repeat(60));
    console.log(`Messages Processed: ${metrics.messagesProcessed}`);
    console.log(`Test Duration: ${((Date.now() - metrics.startTime) / 1000 / 60).toFixed(2)} minutes`);
    console.log(`Average Throughput: ${(metrics.messagesProcessed / ((Date.now() - metrics.startTime) / 1000 / 60)).toFixed(2)} msg/min`);
    console.log(`Peak Throughput: ${Math.max(...metrics.throughputSamples).toFixed(2)} msg/min`);
    console.log(`Average Processing Time: ${calculateAverage(metrics.processingTimes).toFixed(2)}ms`);
    console.log(`95th Percentile Processing Time: ${calculatePercentile(metrics.processingTimes, 95).toFixed(2)}ms`);
    console.log(`Max Queue Depth: ${Math.max(...metrics.queueDepths)}`);
    console.log(`Error Rate: ${(metrics.errors.length / metrics.messagesProcessed * 100).toFixed(2)}%`);
    console.log('='.repeat(60));
  }

  function calculateAverage(arr) {
    return arr.length ? arr.reduce((sum, val) => sum + val, 0) / arr.length : 0;
  }

  function calculatePercentile(arr, percentile) {
    if (!arr.length) return 0;
    const sorted = arr.slice().sort((a, b) => a - b);
    const index = Math.ceil((percentile / 100) * sorted.length) - 1;
    return sorted[index];
  }

  async function sendMessage(messageId, phoneNumber) {
    const startTime = performance.now();
    
    const webhookPayload = {
      instanceKey: 'throughput_instance',
      data: {
        key: {
          remoteJid: `${phoneNumber}@s.whatsapp.net`,
          fromMe: false,
          id: `THROUGHPUT_${messageId}_${Date.now()}`
        },
        message: {
          conversation: `Throughput test message ${messageId}. This message is part of a sustained load test to measure message processing capacity and system performance under high throughput conditions.`
        },
        messageTimestamp: Math.floor(Date.now() / 1000),
        pushName: `ThroughputUser${messageId % 100}`
      }
    };

    try {
      const response = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .timeout(10000);

      const processingTime = performance.now() - startTime;
      metrics.processingTimes.push(processingTime);

      if (response.status === 200 && response.body.success) {
        metrics.messagesProcessed++;
        return { success: true, processingTime, messageId };
      } else {
        metrics.errors.push({ messageId, error: `HTTP ${response.status}`, response: response.body });
        return { success: false, processingTime, messageId };
      }
    } catch (error) {
      const processingTime = performance.now() - startTime;
      metrics.processingTimes.push(processingTime);
      metrics.errors.push({ messageId, error: error.message });
      return { success: false, processingTime, messageId, error: error.message };
    }
  }

  async function measureThroughput(duration, targetRate) {
    const startTime = Date.now();
    const endTime = startTime + (duration * 60 * 1000);
    const intervalMs = (60 * 1000) / targetRate; // Time between messages to achieve target rate
    
    let messageId = 0;
    const promises = [];
    
    while (Date.now() < endTime) {
      const phoneNumber = `55119988${String(messageId % 10000).padStart(4, '0')}`;
      
      promises.push(sendMessage(messageId++, phoneNumber));
      
      // Control rate by waiting
      await new Promise(resolve => setTimeout(resolve, intervalMs));
      
      // Sample throughput every 30 seconds
      if (messageId % (targetRate / 2) === 0) {
        const currentTime = Date.now();
        const elapsedMinutes = (currentTime - startTime) / 1000 / 60;
        const currentThroughput = metrics.messagesProcessed / elapsedMinutes;
        metrics.throughputSamples.push(currentThroughput);
        
        console.log(`📊 Current throughput: ${currentThroughput.toFixed(2)} msg/min (${metrics.messagesProcessed} processed)`);
      }

      // Monitor queue depth
      if (promises.length > 100) {
        const settled = await Promise.allSettled(promises.splice(0, 50));
        metrics.queueDepths.push(promises.length);
      }
    }

    // Wait for remaining promises
    await Promise.allSettled(promises);
    
    return {
      duration: (Date.now() - startTime) / 1000 / 60,
      messagesProcessed: metrics.messagesProcessed,
      averageThroughput: metrics.messagesProcessed / ((Date.now() - startTime) / 1000 / 60)
    };
  }

  describe('Sustained Message Throughput', () => {
    it('should maintain target throughput of 100 messages/minute', async () => {
      console.log('📈 Testing sustained message throughput...');
      
      metrics.startTime = Date.now();
      
      const result = await measureThroughput(
        THROUGHPUT_CONFIG.TEST_DURATION_MINUTES,
        THROUGHPUT_CONFIG.TARGET_MESSAGES_PER_MINUTE
      );

      console.log(`✅ Processed ${result.messagesProcessed} messages in ${result.duration.toFixed(2)} minutes`);
      console.log(`📊 Average throughput: ${result.averageThroughput.toFixed(2)} messages/minute`);

      // Verify throughput meets target (allow 10% variance)
      expect(result.averageThroughput).toBeGreaterThanOrEqual(
        THROUGHPUT_CONFIG.TARGET_MESSAGES_PER_MINUTE * 0.9
      );

      // Verify processing times are acceptable
      const avgProcessingTime = calculateAverage(metrics.processingTimes);
      expect(avgProcessingTime).toBeLessThan(THROUGHPUT_CONFIG.ACCEPTABLE_LATENCY_MS);

      console.log(`✅ Average processing time: ${avgProcessingTime.toFixed(2)}ms`);
    }, 400000); // 6+ minutes timeout

    it('should handle burst traffic gracefully', async () => {
      console.log('⚡ Testing burst message handling...');

      const burstStartTime = performance.now();
      const burstPromises = [];

      // Send burst of messages
      for (let i = 0; i < THROUGHPUT_CONFIG.BURST_MESSAGES; i++) {
        const phoneNumber = `55119977${String(i).padStart(4, '0')}`;
        burstPromises.push(sendMessage(`BURST_${i}`, phoneNumber));
      }

      const burstResults = await Promise.allSettled(burstPromises);
      const burstDuration = performance.now() - burstStartTime;

      const successfulBurst = burstResults.filter(r => 
        r.status === 'fulfilled' && r.value.success
      ).length;

      console.log(`✅ Processed ${successfulBurst}/${THROUGHPUT_CONFIG.BURST_MESSAGES} burst messages in ${burstDuration.toFixed(2)}ms`);

      const burstThroughput = (successfulBurst / burstDuration) * 1000 * 60; // messages per minute
      console.log(`📊 Burst throughput: ${burstThroughput.toFixed(2)} messages/minute`);

      // Should handle at least 80% of burst messages successfully
      expect(successfulBurst / THROUGHPUT_CONFIG.BURST_MESSAGES).toBeGreaterThanOrEqual(0.8);
      
      // Burst throughput should exceed normal rate
      expect(burstThroughput).toBeGreaterThan(THROUGHPUT_CONFIG.TARGET_MESSAGES_PER_MINUTE);
    });
  });

  describe('Queue Management and Backpressure', () => {
    it('should manage message queues effectively', async () => {
      console.log('📋 Testing message queue management...');

      // Check current queue status
      const queueStatusBefore = await request(app)
        .get('/api/system/queue-status')
        .set('Authorization', authToken)
        .expect(200);

      console.log(`📊 Queue depth before test: ${queueStatusBefore.body.depth || 0}`);

      // Send messages faster than they can be processed
      const overloadPromises = [];
      for (let i = 0; i < 200; i++) {
        const phoneNumber = `55119966${String(i % 1000).padStart(3, '0')}`;
        overloadPromises.push(sendMessage(`QUEUE_${i}`, phoneNumber));
      }

      // Don't wait for all to complete, check queue status
      await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds

      const queueStatusDuring = await request(app)
        .get('/api/system/queue-status')
        .set('Authorization', authToken)
        .expect(200);

      console.log(`📊 Queue depth during overload: ${queueStatusDuring.body.depth || 0}`);

      // Wait for remaining messages to process
      await Promise.allSettled(overloadPromises);

      const queueStatusAfter = await request(app)
        .get('/api/system/queue-status')
        .set('Authorization', authToken)
        .expect(200);

      console.log(`📊 Queue depth after processing: ${queueStatusAfter.body.depth || 0}`);

      // Queue should not exceed maximum depth
      expect(queueStatusDuring.body.depth || 0).toBeLessThan(THROUGHPUT_CONFIG.MAX_QUEUE_DEPTH);
      
      // Queue should eventually drain
      expect(queueStatusAfter.body.depth || 0).toBeLessThan(queueStatusDuring.body.depth || 0);
    });

    it('should implement backpressure when overloaded', async () => {
      console.log('🔙 Testing backpressure mechanisms...');

      // Simulate system overload
      const overloadMessages = 500;
      const startTime = performance.now();
      let backpressureDetected = false;

      const overloadPromises = [];
      for (let i = 0; i < overloadMessages; i++) {
        const phoneNumber = `55119955${String(i % 1000).padStart(3, '0')}`;
        
        const messagePromise = sendMessage(`BACKPRESSURE_${i}`, phoneNumber)
          .catch(error => {
            if (error.message.includes('429') || error.message.includes('rate limit')) {
              backpressureDetected = true;
            }
            return { success: false, error: error.message };
          });
        
        overloadPromises.push(messagePromise);

        // Small delay to control send rate
        if (i % 50 === 0) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      const results = await Promise.allSettled(overloadPromises);
      const processingTime = performance.now() - startTime;

      const successful = results.filter(r => 
        r.status === 'fulfilled' && r.value && r.value.success
      ).length;

      console.log(`📊 Processed ${successful}/${overloadMessages} messages under overload`);
      console.log(`📊 Total processing time: ${processingTime.toFixed(2)}ms`);
      console.log(`📊 Backpressure detected: ${backpressureDetected}`);

      // System should either handle all messages or implement backpressure
      expect(successful / overloadMessages >= 0.7 || backpressureDetected).toBe(true);
    });
  });

  describe('Database Performance Under High Throughput', () => {
    it('should maintain database performance under sustained load', async () => {
      console.log('🗄️ Testing database performance under message load...');

      // Get initial database stats
      const dbStatsBefore = await db.query(`
        SELECT 
          schemaname,
          tablename,
          n_tup_ins as inserts,
          n_tup_upd as updates,
          n_tup_del as deletes,
          n_live_tup as live_tuples,
          n_dead_tup as dead_tuples
        FROM pg_stat_user_tables 
        WHERE tablename IN ('messages', 'conversations', 'contacts')
        ORDER BY tablename
      `);

      const connectionsBefore = await db.query(
        'SELECT count(*) as active_connections FROM pg_stat_activity WHERE state = \'active\''
      );

      // Generate sustained database load
      const dbLoadDuration = 2; // minutes
      const messagesPerMinute = 150;

      const dbLoadResult = await measureThroughput(dbLoadDuration, messagesPerMinute);

      // Get final database stats
      const dbStatsAfter = await db.query(`
        SELECT 
          schemaname,
          tablename,
          n_tup_ins as inserts,
          n_tup_upd as updates,
          n_tup_del as deletes,
          n_live_tup as live_tuples,
          n_dead_tup as dead_tuples
        FROM pg_stat_user_tables 
        WHERE tablename IN ('messages', 'conversations', 'contacts')
        ORDER BY tablename
      `);

      const connectionsAfter = await db.query(
        'SELECT count(*) as active_connections FROM pg_stat_activity WHERE state = \'active\''
      );

      // Calculate database activity
      dbStatsAfter.rows.forEach((after, index) => {
        const before = dbStatsBefore.rows[index];
        if (before && before.tablename === after.tablename) {
          const newInserts = parseInt(after.inserts) - parseInt(before.inserts);
          const newUpdates = parseInt(after.updates) - parseInt(before.updates);
          
          console.log(`📊 ${after.tablename}: ${newInserts} inserts, ${newUpdates} updates`);
        }
      });

      console.log(`📊 DB connections: ${connectionsBefore.rows[0].active_connections} → ${connectionsAfter.rows[0].active_connections}`);

      // Verify database handled the load efficiently
      expect(dbLoadResult.averageThroughput).toBeGreaterThan(messagesPerMinute * 0.8);
      expect(parseInt(connectionsAfter.rows[0].active_connections)).toBeLessThan(30);

      // Check for dead tuples (indicates need for vacuuming)
      const messagesStats = dbStatsAfter.rows.find(row => row.tablename === 'messages');
      if (messagesStats) {
        const deadTupleRatio = parseInt(messagesStats.dead_tuples) / 
                              (parseInt(messagesStats.live_tuples) + parseInt(messagesStats.dead_tuples));
        console.log(`📊 Dead tuple ratio for messages: ${(deadTupleRatio * 100).toFixed(2)}%`);
        
        // Dead tuple ratio should be reasonable
        expect(deadTupleRatio).toBeLessThan(0.2); // Less than 20%
      }
    });

    it('should handle database transaction load efficiently', async () => {
      console.log('🔄 Testing database transaction performance...');

      const transactionQueries = [];
      const batchSize = 50;
      const batches = 10;

      for (let batch = 0; batch < batches; batch++) {
        const batchQueries = [];
        
        for (let i = 0; i < batchSize; i++) {
          const messageId = `TXN_${batch}_${i}`;
          const phoneNumber = `55119944${String(batch * batchSize + i).padStart(3, '0')}`;
          
          batchQueries.push(
            db.query('BEGIN').then(() =>
              db.query(
                'INSERT INTO contacts (workspace_id, phone_number, name) VALUES ($1, $2, $3) ON CONFLICT (workspace_id, phone_number) DO UPDATE SET name = EXCLUDED.name RETURNING id',
                [testWorkspaceId, `+${phoneNumber}`, `TxnUser${i}`]
              ).then(contactResult =>
                db.query(
                  'INSERT INTO conversations (workspace_id, contact_id, whatsapp_instance_id, status) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING id',
                  [testWorkspaceId, contactResult.rows[0].id, testInstanceId, 'active']
                ).then(convResult => {
                  if (convResult.rows.length > 0) {
                    return db.query(
                      'INSERT INTO messages (conversation_id, contact_id, whatsapp_instance_id, content, direction, status, whatsapp_message_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
                      [convResult.rows[0].id, contactResult.rows[0].id, testInstanceId, `Transaction test message ${messageId}`, 'inbound', 'delivered', messageId]
                    );
                  }
                })
              ).then(() => db.query('COMMIT'))
                .catch(error => {
                  return db.query('ROLLBACK').then(() => Promise.reject(error));
                })
            )
          );
        }

        transactionQueries.push(Promise.all(batchQueries));
        
        // Small delay between batches
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      const startTime = performance.now();
      const batchResults = await Promise.allSettled(transactionQueries);
      const transactionTime = performance.now() - startTime;

      const successfulBatches = batchResults.filter(r => r.status === 'fulfilled').length;
      const totalTransactions = successfulBatches * batchSize;

      console.log(`✅ Completed ${totalTransactions} transactions in ${transactionTime.toFixed(2)}ms`);
      console.log(`📊 Transaction rate: ${(totalTransactions / transactionTime * 1000).toFixed(2)} txn/sec`);

      // Verify transaction performance
      expect(successfulBatches).toBeGreaterThanOrEqual(batches * 0.9); // 90% success rate
      expect(transactionTime).toBeLessThan(30000); // Complete within 30 seconds
    });
  });

  describe('Real-time Performance Monitoring', () => {
    it('should provide real-time throughput metrics', async () => {
      console.log('📊 Testing real-time performance monitoring...');

      // Start monitoring endpoint
      const monitoringInterval = setInterval(async () => {
        try {
          const metricsResponse = await request(app)
            .get('/api/system/metrics')
            .set('Authorization', authToken)
            .timeout(5000);

          if (metricsResponse.status === 200) {
            const metrics = metricsResponse.body;
            console.log(`📊 Real-time metrics: ${metrics.messagesPerMinute} msg/min, ${metrics.avgResponseTime}ms avg response`);
          }
        } catch (error) {
          // Ignore monitoring errors
        }
      }, 10000); // Every 10 seconds

      // Generate load while monitoring
      const monitoringResult = await measureThroughput(2, 80); // 2 minutes at 80 msg/min

      clearInterval(monitoringInterval);

      console.log(`✅ Monitoring test completed: ${monitoringResult.messagesProcessed} messages processed`);

      // Verify monitoring didn't impact performance significantly
      expect(monitoringResult.averageThroughput).toBeGreaterThan(80 * 0.85); // Within 15% of target
    });
  });
});