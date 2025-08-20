/**
 * WhatsApp-Bitrix24 Integration API Server
 * Main application entry point
 */

const APIServer = require('./server');
const config = require('./config/orchestrator');
const { createLogger } = require('./utils/Logger');

// Create logger instance
const logger = createLogger(config.logging);

/**
 * Main application function
 */
async function main() {
  try {
    logger.info('🚀 Starting WhatsApp-Bitrix24 Integration API Server...');
    logger.info(`Environment: ${config.environment}`);
    logger.info(`Version: ${config.logging.version}`);

    // Create and start API server
    const apiServer = new APIServer(config);
    await apiServer.start();

    // Handle graceful shutdown
    const shutdown = async (signal) => {
      logger.info(`📡 Received ${signal}, shutting down gracefully...`);
      
      try {
        await apiServer.stop();
        logger.info('✅ Server stopped successfully');
        process.exit(0);
      } catch (error) {
        logger.error('❌ Error during shutdown:', error);
        process.exit(1);
      }
    };

    // Register shutdown handlers
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.error('❌ Uncaught Exception:', error);
      process.exit(1);
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
      process.exit(1);
    });

    logger.info('✅ WhatsApp-Bitrix24 Integration API Server started successfully');

  } catch (error) {
    logger.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// Run the application
if (require.main === module) {
  main();
}

module.exports = { main, APIServer };