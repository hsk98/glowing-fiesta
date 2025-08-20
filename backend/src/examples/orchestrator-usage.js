/**
 * Message Orchestrator Usage Examples
 * Demonstrates how to use the message orchestrator service
 */

const MessageOrchestrator = require('../services/orchestrator/MessageOrchestrator');
const config = require('../config/orchestrator');
const { createLogger } = require('../utils/Logger');
const { ErrorHandler } = require('../utils/ErrorHandler');

/**
 * Basic usage example
 */
async function basicUsage() {
  console.log('🚀 Starting Message Orchestrator - Basic Usage Example\n');

  // Create logger instance
  const logger = createLogger({
    level: 'info',
    service: 'orchestrator-example'
  });

  // Create error handler
  const errorHandler = new ErrorHandler({
    logger: logger
  });

  // Initialize orchestrator
  const orchestrator = new MessageOrchestrator({
    ...config,
    logger: logger
  });

  try {
    // Initialize the orchestrator
    await orchestrator.initialize();
    logger.info('✅ Orchestrator initialized successfully');

    // Example 1: Process incoming WhatsApp webhook
    const incomingWebhook = {
      messageId: 'msg_' + Date.now(),
      instanceId: 'instance_001',
      from: '+971501234567',
      to: '+971501234568',
      content: 'Hello, I need help with your service',
      type: 'text',
      timestamp: Math.floor(Date.now() / 1000),
      direction: 'inbound',
      metadata: {
        pushName: 'John Doe'
      }
    };

    logger.info('📨 Processing incoming webhook...');
    const incomingResult = await orchestrator.processIncomingWebhook(incomingWebhook);
    logger.info('✅ Incoming webhook processed:', {
      success: incomingResult.success,
      messageId: incomingResult.messageId
    });

    // Example 2: Send outgoing message
    const outgoingMessage = {
      messageId: 'out_' + Date.now(),
      instanceId: 'instance_001',
      to: '+971501234567',
      from: '+971501234568',
      content: 'Thank you for contacting us. How can we help you?',
      type: 'text',
      sentByUserId: 'user_123',
      sentByUserName: 'Support Agent'
    };

    logger.info('📤 Sending outgoing message...');
    const outgoingResult = await orchestrator.sendOutgoingMessage(outgoingMessage);
    logger.info('✅ Outgoing message queued:', {
      success: outgoingResult.success,
      messageId: outgoingResult.messageId
    });

    // Example 3: Create/update contact
    logger.info('👤 Creating/updating contact...');
    const contactResult = await orchestrator.createOrUpdateContact(
      '+971501234567',
      {
        name: 'John Doe',
        email: 'john.doe@example.com',
        company: 'Example Corp'
      },
      {
        source: 'whatsapp'
      }
    );

    logger.info('✅ Contact processed:', {
      success: contactResult.success,
      isNew: contactResult.isNew,
      contactId: contactResult.contact.id
    });

    // Wait a moment for queue processing
    logger.info('⏳ Waiting for queue processing...');
    await new Promise(resolve => setTimeout(resolve, 5000));

    // Example 4: Get statistics
    logger.info('📊 Getting orchestrator statistics...');
    const stats = await orchestrator.getStats();
    logger.info('Statistics:', {
      orchestrator: stats.orchestrator,
      metrics: stats.metrics,
      queueCount: Object.keys(stats.queues).length
    });

    // Example 5: Get health status
    logger.info('🏥 Checking health status...');
    const health = await orchestrator.getHealth();
    logger.info('Health status:', {
      status: health.status,
      components: health.components
    });

  } catch (error) {
    const handled = await errorHandler.handle(error);
    logger.error('❌ Example failed:', handled.error.message);
  } finally {
    // Graceful shutdown
    logger.info('🛑 Shutting down orchestrator...');
    await orchestrator.shutdown();
    logger.info('✅ Shutdown completed');
  }
}

/**
 * Advanced usage with error handling and recovery
 */
async function advancedUsage() {
  console.log('🚀 Starting Message Orchestrator - Advanced Usage Example\n');

  const logger = createLogger({
    level: 'debug',
    service: 'orchestrator-advanced-example'
  });

  const errorHandler = new ErrorHandler({
    logger: logger,
    enableRecovery: true,
    maxRetryAttempts: 3
  });

  const orchestrator = new MessageOrchestrator({
    ...config,
    logger: logger,
    messageProcessor: {
      ...config.messageProcessor,
      enableDeduplication: true,
      deduplicationWindow: 30000 // 30 seconds
    }
  });

  try {
    await orchestrator.initialize();
    logger.info('✅ Advanced orchestrator initialized');

    // Simulate processing multiple messages
    const messages = [
      {
        messageId: 'msg_001',
        instanceId: 'instance_001',
        from: '+971501234567',
        content: 'First message',
        type: 'text',
        timestamp: Math.floor(Date.now() / 1000),
        direction: 'inbound'
      },
      {
        messageId: 'msg_002',
        instanceId: 'instance_001',
        from: '+971501234568',
        content: 'Second message from different contact',
        type: 'text',
        timestamp: Math.floor(Date.now() / 1000),
        direction: 'inbound'
      },
      {
        messageId: 'msg_003',
        instanceId: 'instance_001',
        from: '+971501234567',
        content: 'Follow-up message from first contact',
        type: 'text',
        timestamp: Math.floor(Date.now() / 1000),
        direction: 'inbound'
      }
    ];

    // Process messages with error handling
    logger.info('📨 Processing batch of messages...');
    const results = [];

    for (const message of messages) {
      try {
        const result = await errorHandler.handleAsync(
          () => orchestrator.processIncomingWebhook(message),
          { messageId: message.messageId }
        );
        results.push(result);
        logger.info(`✅ Message ${message.messageId} processed successfully`);
      } catch (error) {
        logger.error(`❌ Message ${message.messageId} failed:`, error.message);
        results.push({ success: false, error: error.message });
      }
    }

    // Test duplicate message handling
    logger.info('🔄 Testing duplicate message handling...');
    try {
      const duplicateResult = await orchestrator.processIncomingWebhook(messages[0]);
      logger.info('Duplicate handling result:', {
        success: duplicateResult.success,
        duplicate: duplicateResult.result.duplicate
      });
    } catch (error) {
      logger.error('Duplicate test failed:', error.message);
    }

    // Test contact merging scenario
    logger.info('🔀 Testing contact operations...');
    
    // Create two similar contacts
    const contact1 = await orchestrator.createOrUpdateContact(
      '+971501234567',
      { name: 'John Doe', email: 'john@example.com' }
    );

    const contact2 = await orchestrator.createOrUpdateContact(
      '+971-50-123-4567', // Same number, different format
      { name: 'J. Doe', company: 'Example Corp' }
    );

    logger.info('Contacts created:', {
      contact1: contact1.contact.id,
      contact2: contact2.contact.id
    });

    // Get contact by phone
    const foundContact = await orchestrator.getContactByPhone('+971501234567');
    if (foundContact) {
      logger.info('Contact found by phone:', {
        id: foundContact.id,
        name: foundContact.name,
        phone: foundContact.phone
      });
    }

    // Monitor statistics over time
    logger.info('📊 Monitoring statistics...');
    const initialStats = await orchestrator.getStats();
    
    await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
    
    const finalStats = await orchestrator.getStats();
    logger.info('Statistics comparison:', {
      initial: {
        messagesQueued: initialStats.metrics.messagesQueued,
        contactsCreated: initialStats.metrics.contactsCreated
      },
      final: {
        messagesQueued: finalStats.metrics.messagesQueued,
        contactsCreated: finalStats.metrics.contactsCreated
      }
    });

    // Test health monitoring
    logger.info('🏥 Health monitoring test...');
    const healthChecks = [];
    for (let i = 0; i < 3; i++) {
      const health = await orchestrator.getHealth();
      healthChecks.push({
        timestamp: health.timestamp,
        status: health.status,
        components: Object.keys(health.components)
      });
      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    logger.info('Health check history:', healthChecks);

  } catch (error) {
    const handled = await errorHandler.handle(error);
    logger.error('❌ Advanced example failed:', handled.error.message);
  } finally {
    await orchestrator.shutdown();
    logger.info('✅ Advanced example completed');
  }
}

/**
 * Performance and load testing example
 */
async function performanceTest() {
  console.log('🚀 Starting Message Orchestrator - Performance Test\n');

  const logger = createLogger({
    level: 'info',
    service: 'orchestrator-performance-test'
  });

  const orchestrator = new MessageOrchestrator({
    ...config,
    logger: logger,
    queue: {
      ...config.queue,
      defaultJobOptions: {
        ...config.queue.defaultJobOptions,
        removeOnComplete: 10, // Keep fewer completed jobs in memory
        removeOnFail: 10
      }
    }
  });

  try {
    await orchestrator.initialize();
    logger.info('✅ Performance test orchestrator initialized');

    const messageCount = 100;
    const batchSize = 10;
    
    logger.info(`📊 Starting performance test: ${messageCount} messages in batches of ${batchSize}`);

    const startTime = Date.now();
    let successCount = 0;
    let errorCount = 0;

    // Process messages in batches
    for (let batch = 0; batch < Math.ceil(messageCount / batchSize); batch++) {
      const batchStartTime = Date.now();
      const batchPromises = [];

      for (let i = 0; i < batchSize && (batch * batchSize + i) < messageCount; i++) {
        const messageIndex = batch * batchSize + i;
        const message = {
          messageId: `perf_msg_${messageIndex}`,
          instanceId: 'perf_instance',
          from: `+97150123${String(messageIndex).padStart(4, '0')}`,
          content: `Performance test message ${messageIndex}`,
          type: 'text',
          timestamp: Math.floor(Date.now() / 1000),
          direction: 'inbound'
        };

        batchPromises.push(
          orchestrator.processIncomingWebhook(message)
            .then(() => { successCount++; })
            .catch(() => { errorCount++; })
        );
      }

      await Promise.all(batchPromises);
      
      const batchDuration = Date.now() - batchStartTime;
      logger.info(`Batch ${batch + 1} completed in ${batchDuration}ms`);

      // Small delay between batches to prevent overwhelming
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const totalDuration = Date.now() - startTime;
    const messagesPerSecond = (messageCount / totalDuration) * 1000;

    logger.info('📊 Performance test results:', {
      totalMessages: messageCount,
      successCount: successCount,
      errorCount: errorCount,
      totalDuration: `${totalDuration}ms`,
      messagesPerSecond: messagesPerSecond.toFixed(2),
      averageMessageTime: `${(totalDuration / messageCount).toFixed(2)}ms`
    });

    // Wait for queue processing
    logger.info('⏳ Waiting for queue processing to complete...');
    await new Promise(resolve => setTimeout(resolve, 30000)); // Wait 30 seconds

    // Final statistics
    const finalStats = await orchestrator.getStats();
    logger.info('Final queue statistics:', {
      queues: Object.keys(finalStats.queues).map(queueName => ({
        name: queueName,
        waiting: finalStats.queues[queueName].waiting,
        active: finalStats.queues[queueName].active,
        completed: finalStats.queues[queueName].completed,
        failed: finalStats.queues[queueName].failed
      }))
    });

  } catch (error) {
    logger.error('❌ Performance test failed:', error.message);
  } finally {
    await orchestrator.shutdown();
    logger.info('✅ Performance test completed');
  }
}

/**
 * Run examples based on command line argument
 */
async function main() {
  const exampleType = process.argv[2] || 'basic';

  switch (exampleType) {
    case 'basic':
      await basicUsage();
      break;
    case 'advanced':
      await advancedUsage();
      break;
    case 'performance':
      await performanceTest();
      break;
    default:
      console.log('Usage: node orchestrator-usage.js [basic|advanced|performance]');
      console.log('Examples:');
      console.log('  node orchestrator-usage.js basic      - Basic usage example');
      console.log('  node orchestrator-usage.js advanced   - Advanced usage with error handling');
      console.log('  node orchestrator-usage.js performance - Performance and load testing');
      break;
  }
}

// Run if called directly
if (require.main === module) {
  main()
    .then(() => {
      console.log('\n✅ Example completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n❌ Example failed:', error.message);
      process.exit(1);
    });
}

module.exports = {
  basicUsage,
  advancedUsage,
  performanceTest
};