/**
 * Database Models Index
 * Initializes Sequelize and defines model relationships
 */

const { Sequelize } = require('sequelize');
const config = require('../config/database');

// Initialize Sequelize
const sequelize = new Sequelize(
  config.database,
  config.username,
  config.password,
  {
    host: config.host,
    port: config.port,
    dialect: config.dialect,
    logging: config.logging,
    pool: config.pool,
    timezone: config.timezone,
    define: {
      underscored: false,
      freezeTableName: true,
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci'
    }
  }
);

// Import models
const User = require('./User')(sequelize);
const Contact = require('./Contact')(sequelize);
const Conversation = require('./Conversation')(sequelize);
const Message = require('./Message')(sequelize);

// Define associations
defineAssociations();

// Export everything
module.exports = {
  sequelize,
  Sequelize,
  User,
  Contact,
  Conversation,
  Message
};

/**
 * Define model associations
 */
function defineAssociations() {
  // Contact associations
  Contact.hasMany(Conversation, {
    foreignKey: 'contactId',
    as: 'conversations',
    onDelete: 'CASCADE'
  });

  Contact.hasMany(Message, {
    foreignKey: 'contactId',
    as: 'messages',
    onDelete: 'CASCADE'
  });

  // Conversation associations
  Conversation.belongsTo(Contact, {
    foreignKey: 'contactId',
    as: 'contact'
  });

  Conversation.hasMany(Message, {
    foreignKey: 'conversationId',
    as: 'messages',
    onDelete: 'CASCADE'
  });

  // Message associations
  Message.belongsTo(Contact, {
    foreignKey: 'contactId',
    as: 'contact'
  });

  Message.belongsTo(Conversation, {
    foreignKey: 'conversationId',
    as: 'conversation'
  });

  // Self-referencing association for quoted messages
  Message.belongsTo(Message, {
    foreignKey: 'quotedMessageId',
    as: 'quotedMessage',
    constraints: false
  });

  Message.hasMany(Message, {
    foreignKey: 'quotedMessageId',
    as: 'replies',
    constraints: false
  });
}

/**
 * Test database connection
 */
async function testConnection() {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connection established successfully');
    return true;
  } catch (error) {
    console.error('❌ Unable to connect to database:', error.message);
    return false;
  }
}

/**
 * Sync database models
 */
async function syncDatabase(options = {}) {
  try {
    const { force = false, alter = false } = options;
    
    console.log('🔄 Syncing database models...');
    
    await sequelize.sync({ force, alter });
    
    console.log('✅ Database models synced successfully');
    return true;
  } catch (error) {
    console.error('❌ Failed to sync database models:', error.message);
    throw error;
  }
}

/**
 * Close database connection
 */
async function closeConnection() {
  try {
    await sequelize.close();
    console.log('✅ Database connection closed');
  } catch (error) {
    console.error('❌ Error closing database connection:', error.message);
    throw error;
  }
}

// Add utility methods to exports
module.exports.testConnection = testConnection;
module.exports.syncDatabase = syncDatabase;
module.exports.closeConnection = closeConnection;