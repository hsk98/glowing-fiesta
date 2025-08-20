/**
 * Load Tests: Concurrent Connections and Performance
 * Tests system performance under high load conditions
 */

const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../../backend/src/app');
const { performance } = require('perf_hooks');

describe('Concurrent Connections Load Tests', () => {
  let app;
  let db;
  let testWorkspaceId;
  let testInstanceId;
  let authToken;

  // Load test configuration
  const LOAD_CONFIG = {
    CONCURRENT_CONNECTIONS: 50,
    MESSAGES_PER_CONNECTION: 5,
    TEST_DURATION_MS: 30000,
    MAX_RESPONSE_TIME_MS: 5000,
    MIN_SUCCESS_RATE: 0.95
  };

  // Performance metrics
  const metrics = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    responseTimes: [],
    errors: [],
    startTime: 0,
    endTime: 0,
    peakMemoryUsage: 0,
    connections: []
  };

  beforeAll(async () => {
    console.log('🚀 Starting concurrent connections load test...');
    console.log(`Configuration: ${LOAD_CONFIG.CONCURRENT_CONNECTIONS} connections, ${LOAD_CONFIG.MESSAGES_PER_CONNECTION} messages each`);

    app = createApp();
    
    db = new Pool({
      connectionString: process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5433/whatsapp_crm_test',
      max: 20 // Increase pool size for load testing
    });

    testWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';
    testInstanceId = '550e8400-e29b-41d4-a716-446655440010';
    authToken = 'Bearer load-test-jwt-token';

    await setupTestData();
    startMemoryMonitoring();
  });

  afterAll(async () => {
    await cleanupTestData();
    await db.end();
    
    console.log('\n📊 LOAD TEST RESULTS:');
    console.log('='.repeat(50));
    console.log(`Total Requests: ${metrics.totalRequests}`);
    console.log(`Successful: ${metrics.successfulRequests} (${(metrics.successfulRequests/metrics.totalRequests*100).toFixed(2)}%)`);
    console.log(`Failed: ${metrics.failedRequests} (${(metrics.failedRequests/metrics.totalRequests*100).toFixed(2)}%)`);
    console.log(`Test Duration: ${(metrics.endTime - metrics.startTime).toFixed(2)}ms`);
    console.log(`Average Response Time: ${calculateAverage(metrics.responseTimes).toFixed(2)}ms`);
    console.log(`95th Percentile: ${calculatePercentile(metrics.responseTimes, 95).toFixed(2)}ms`);
    console.log(`99th Percentile: ${calculatePercentile(metrics.responseTimes, 99).toFixed(2)}ms`);
    console.log(`Peak Memory Usage: ${(metrics.peakMemoryUsage / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Requests/second: ${(metrics.totalRequests / ((metrics.endTime - metrics.startTime) / 1000)).toFixed(2)}`);
    console.log('='.repeat(50));
  });

  async function setupTestData() {
    await db.query(
      'INSERT INTO workspaces (id, name, slug, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [testWorkspaceId, 'Load Test Workspace', 'load-test', 'active']
    );

    await db.query(
      'INSERT INTO whatsapp_instances (id, workspace_id, name, instance_key, status) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING',
      [testInstanceId, testWorkspaceId, 'Load Test Instance', 'load_test_instance', 'connected']
    );
  }

  async function cleanupTestData() {
    // Clean up test data in batches to avoid overwhelming the database
    const batchSize = 1000;
    let deletedCount = 0;

    do {
      const result = await db.query(
        'DELETE FROM messages WHERE id IN (SELECT id FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE workspace_id = $1) LIMIT $2)',
        [testWorkspaceId, batchSize]
      );
      deletedCount = result.rowCount;
    } while (deletedCount > 0);

    await db.query('DELETE FROM conversations WHERE workspace_id = $1', [testWorkspaceId]);
    await db.query('DELETE FROM contacts WHERE workspace_id = $1', [testWorkspaceId]);
    await db.query('DELETE FROM webhook_logs WHERE workspace_id = $1', [testWorkspaceId]);
  }

  function startMemoryMonitoring() {
    const monitorMemory = () => {
      const memUsage = process.memoryUsage();
      if (memUsage.heapUsed > metrics.peakMemoryUsage) {
        metrics.peakMemoryUsage = memUsage.heapUsed;
      }
    };

    setInterval(monitorMemory, 1000); // Monitor every second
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

  async function simulateWebhookRequest(connectionId, messageIndex) {
    const startTime = performance.now();
    const phoneNumber = `5511${String(connectionId).padStart(3, '0')}${String(messageIndex).padStart(3, '0')}777`;
    
    const webhookPayload = {
      instanceKey: 'load_test_instance',
      data: {
        key: {
          remoteJid: `${phoneNumber}@s.whatsapp.net`,
          fromMe: false,
          id: `LOAD_TEST_${connectionId}_${messageIndex}_${Date.now()}`
        },
        message: {
          conversation: `Load test message ${messageIndex} from connection ${connectionId}. Testing concurrent webhook processing with realistic payload size and content.`
        },
        messageTimestamp: Math.floor(Date.now() / 1000),
        pushName: `LoadTestUser${connectionId}`
      }
    };

    try {
      metrics.totalRequests++;
      
      const response = await request(app)
        .post('/webhook/whatsapp')
        .send(webhookPayload)
        .timeout(LOAD_CONFIG.MAX_RESPONSE_TIME_MS);

      const responseTime = performance.now() - startTime;
      metrics.responseTimes.push(responseTime);

      if (response.status === 200 && response.body.success) {
        metrics.successfulRequests++;
        return {
          success: true,
          responseTime,
          contactId: response.body.contactId,
          conversationId: response.body.conversationId,
          messageId: response.body.messageId
        };
      } else {
        metrics.failedRequests++;
        metrics.errors.push({
          connectionId,
          messageIndex,
          error: `HTTP ${response.status}`,
          response: response.body
        });
        return { success: false, responseTime };
      }
    } catch (error) {
      const responseTime = performance.now() - startTime;
      metrics.responseTimes.push(responseTime);
      metrics.failedRequests++;
      metrics.errors.push({
        connectionId,
        messageIndex,
        error: error.message,
        responseTime
      });
      return { success: false, responseTime, error: error.message };
    }
  }

  async function simulateConnection(connectionId) {
    const connectionResults = {
      id: connectionId,
      successful: 0,
      failed: 0,
      totalTime: 0,
      errors: []
    };

    const startTime = performance.now();

    // Simulate multiple messages from this connection
    const messagePromises = [];
    for (let i = 0; i < LOAD_CONFIG.MESSAGES_PER_CONNECTION; i++) {
      // Add random delay between messages (0-1000ms)
      await new Promise(resolve => setTimeout(resolve, Math.random() * 1000));
      messagePromises.push(simulateWebhookRequest(connectionId, i));
    }

    const results = await Promise.all(messagePromises);
    
    results.forEach(result => {
      if (result.success) {
        connectionResults.successful++;
      } else {
        connectionResults.failed++;
        connectionResults.errors.push(result.error);
      }
    });

    connectionResults.totalTime = performance.now() - startTime;
    return connectionResults;
  }

  describe('High Concurrency Webhook Processing', () => {
    it('should handle 50 concurrent connections with multiple messages each', async () => {
      console.log(`🔥 Starting high concurrency test: ${LOAD_CONFIG.CONCURRENT_CONNECTIONS} connections...`);
      
      metrics.startTime = performance.now();
      
      // Create concurrent connections
      const connectionPromises = [];
      for (let i = 0; i < LOAD_CONFIG.CONCURRENT_CONNECTIONS; i++) {
        connectionPromises.push(simulateConnection(i));
      }

      // Wait for all connections to complete
      const connectionResults = await Promise.allSettled(connectionPromises);
      
      metrics.endTime = performance.now();

      // Analyze results
      const successfulConnections = connectionResults.filter(
        result => result.status === 'fulfilled'
      );

      console.log(`✅ Completed ${successfulConnections.length}/${LOAD_CONFIG.CONCURRENT_CONNECTIONS} connections`);

      // Verify performance criteria
      const successRate = metrics.successfulRequests / metrics.totalRequests;
      const averageResponseTime = calculateAverage(metrics.responseTimes);
      const p95ResponseTime = calculatePercentile(metrics.responseTimes, 95);

      console.log(`📊 Success Rate: ${(successRate * 100).toFixed(2)}%`);
      console.log(`📊 Average Response Time: ${averageResponseTime.toFixed(2)}ms`);
      console.log(`📊 95th Percentile: ${p95ResponseTime.toFixed(2)}ms`);

      // Assert performance requirements
      expect(successRate).toBeGreaterThanOrEqual(LOAD_CONFIG.MIN_SUCCESS_RATE);
      expect(p95ResponseTime).toBeLessThanOrEqual(LOAD_CONFIG.MAX_RESPONSE_TIME_MS);

      // Verify database state
      const finalMessageCount = await db.query(
        'SELECT COUNT(*) as count FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE workspace_id = $1)',
        [testWorkspaceId]
      );

      expect(parseInt(finalMessageCount.rows[0].count)).toBeGreaterThan(0);
      
      console.log(`📊 Total messages stored: ${finalMessageCount.rows[0].count}`);
    }, 60000); // 60 second timeout
  });

  describe('Database Performance Under Load', () => {
    it('should maintain database performance under concurrent load', async () => {
      console.log('🗄️ Testing database performance under load...');

      const dbMetricsStart = await db.query(`
        SELECT 
          (SELECT count(*) FROM pg_stat_activity WHERE state = 'active') as active_connections,
          (SELECT sum(numbackends) FROM pg_stat_database) as total_connections,
          (SELECT sum(xact_commit) FROM pg_stat_database) as total_commits,
          (SELECT sum(xact_rollback) FROM pg_stat_database) as total_rollbacks
      `);

      // Run concurrent database operations
      const dbOperations = [];
      for (let i = 0; i < 20; i++) {
        dbOperations.push(
          db.query('SELECT COUNT(*) FROM conversations WHERE workspace_id = $1', [testWorkspaceId])
        );
        dbOperations.push(
          db.query('SELECT COUNT(*) FROM messages WHERE created_at > NOW() - INTERVAL \'1 hour\'')
        );
        dbOperations.push(
          db.query('SELECT COUNT(*) FROM contacts WHERE workspace_id = $1', [testWorkspaceId])
        );
      }

      const startTime = performance.now();
      await Promise.all(dbOperations);
      const queryTime = performance.now() - startTime;

      const dbMetricsEnd = await db.query(`
        SELECT 
          (SELECT count(*) FROM pg_stat_activity WHERE state = 'active') as active_connections,
          (SELECT sum(numbackends) FROM pg_stat_database) as total_connections,
          (SELECT sum(xact_commit) FROM pg_stat_database) as total_commits,
          (SELECT sum(xact_rollback) FROM pg_stat_database) as total_rollbacks
      `);

      console.log(`✅ Database queries completed in ${queryTime.toFixed(2)}ms`);
      console.log(`📊 Active connections: ${dbMetricsEnd.rows[0].active_connections}`);
      
      const commits = parseInt(dbMetricsEnd.rows[0].total_commits) - parseInt(dbMetricsStart.rows[0].total_commits);
      const rollbacks = parseInt(dbMetricsEnd.rows[0].total_rollbacks) - parseInt(dbMetricsStart.rows[0].total_rollbacks);
      
      console.log(`📊 Transactions: ${commits} commits, ${rollbacks} rollbacks`);

      // Ensure database performance is acceptable
      expect(queryTime).toBeLessThan(10000); // Should complete within 10 seconds
      expect(parseInt(dbMetricsEnd.rows[0].active_connections)).toBeLessThan(50); // Connection pool limit
    });

    it('should handle database connection pool efficiently', async () => {
      console.log('🏊 Testing database connection pool efficiency...');

      const poolInfo = db.totalCount;
      console.log(`📊 Pool size: ${poolInfo} connections`);

      // Simulate high database load
      const heavyQueries = [];
      for (let i = 0; i < 30; i++) {
        heavyQueries.push(
          db.query(`
            SELECT c.id, c.name, c.phone_number, 
                   co.id as conversation_id, co.status,
                   COUNT(m.id) as message_count
            FROM contacts c
            LEFT JOIN conversations co ON c.id = co.contact_id
            LEFT JOIN messages m ON co.id = m.conversation_id
            WHERE c.workspace_id = $1
            GROUP BY c.id, co.id
            ORDER BY message_count DESC
            LIMIT 10
          `, [testWorkspaceId])
        );
      }

      const startTime = performance.now();
      const results = await Promise.allSettled(heavyQueries);
      const executionTime = performance.now() - startTime;

      const successfulQueries = results.filter(r => r.status === 'fulfilled');
      
      console.log(`✅ Executed ${successfulQueries.length}/${heavyQueries.length} heavy queries in ${executionTime.toFixed(2)}ms`);
      
      // Verify all queries completed successfully
      expect(successfulQueries.length).toBe(heavyQueries.length);
      expect(executionTime).toBeLessThan(15000); // Should complete within 15 seconds
    });
  });

  describe('Memory Usage and Resource Management', () => {
    it('should manage memory efficiently under load', async () => {
      console.log('🧠 Testing memory management under load...');

      const initialMemory = process.memoryUsage();
      console.log(`📊 Initial memory usage: ${(initialMemory.heapUsed / 1024 / 1024).toFixed(2)} MB`);

      // Generate memory-intensive operations
      const largeOperations = [];
      for (let i = 0; i < 100; i++) {
        const largePayload = {
          instanceKey: 'load_test_instance',
          data: {
            key: {
              remoteJid: `551199888${i.toString().padStart(4, '0')}@s.whatsapp.net`,
              fromMe: false,
              id: `MEMORY_TEST_${i}_${Date.now()}`
            },
            message: {
              conversation: 'A'.repeat(5000) // 5KB message
            },
            messageTimestamp: Math.floor(Date.now() / 1000),
            metadata: {
              largeData: Array.from({ length: 1000 }, (_, j) => `data_${j}`)
            }
          }
        };

        largeOperations.push(
          request(app)
            .post('/webhook/whatsapp')
            .send(largePayload)
            .timeout(10000)
        );
      }

      await Promise.allSettled(largeOperations);

      const finalMemory = process.memoryUsage();
      const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;

      console.log(`📊 Final memory usage: ${(finalMemory.heapUsed / 1024 / 1024).toFixed(2)} MB`);
      console.log(`📊 Memory increase: ${(memoryIncrease / 1024 / 1024).toFixed(2)} MB`);
      console.log(`📊 Peak memory during test: ${(metrics.peakMemoryUsage / 1024 / 1024).toFixed(2)} MB`);

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
        const afterGCMemory = process.memoryUsage();
        console.log(`📊 Memory after GC: ${(afterGCMemory.heapUsed / 1024 / 1024).toFixed(2)} MB`);
      }

      // Memory usage should not exceed reasonable limits (500MB for this test)
      expect(finalMemory.heapUsed).toBeLessThan(500 * 1024 * 1024);
    });

    it('should handle resource cleanup properly', async () => {
      console.log('🧹 Testing resource cleanup...');

      const initialHandles = process._getActiveHandles().length;
      const initialRequests = process._getActiveRequests().length;

      console.log(`📊 Initial handles: ${initialHandles}, requests: ${initialRequests}`);

      // Create and resolve multiple operations
      const operations = Array.from({ length: 50 }, (_, i) => 
        request(app)
          .get('/health')
          .timeout(5000)
      );

      await Promise.allSettled(operations);

      // Wait a bit for cleanup
      await new Promise(resolve => setTimeout(resolve, 2000));

      const finalHandles = process._getActiveHandles().length;
      const finalRequests = process._getActiveRequests().length;

      console.log(`📊 Final handles: ${finalHandles}, requests: ${finalRequests}`);

      // Resource counts should not grow significantly
      expect(finalHandles - initialHandles).toBeLessThan(10);
      expect(finalRequests - initialRequests).toBeLessThan(5);
    });
  });

  describe('Error Rate and Recovery Under Load', () => {
    it('should maintain low error rates under normal load', async () => {
      console.log('📉 Testing error rates under normal load...');

      const normalLoadRequests = [];
      const errorTracker = { total: 0, errors: 0 };

      for (let i = 0; i < 200; i++) {
        const webhookPayload = {
          instanceKey: 'load_test_instance',
          data: {
            key: {
              remoteJid: `5511${i.toString().padStart(6, '0')}@s.whatsapp.net`,
              fromMe: false,
              id: `ERROR_RATE_TEST_${i}_${Date.now()}`
            },
            message: {
              conversation: `Error rate test message ${i}`
            },
            messageTimestamp: Math.floor(Date.now() / 1000)
          }
        };

        normalLoadRequests.push(
          request(app)
            .post('/webhook/whatsapp')
            .send(webhookPayload)
            .then(response => {
              errorTracker.total++;
              if (response.status !== 200) {
                errorTracker.errors++;
              }
              return response;
            })
            .catch(error => {
              errorTracker.total++;
              errorTracker.errors++;
              throw error;
            })
        );

        // Add small delay to avoid overwhelming
        if (i % 20 === 0) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      await Promise.allSettled(normalLoadRequests);

      const errorRate = errorTracker.errors / errorTracker.total;
      console.log(`📊 Error rate: ${(errorRate * 100).toFixed(2)}% (${errorTracker.errors}/${errorTracker.total})`);

      // Error rate should be low under normal conditions
      expect(errorRate).toBeLessThan(0.05); // Less than 5% error rate
    });
  });
});