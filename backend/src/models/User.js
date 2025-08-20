/**
 * User Model
 * Represents users who can access the API
 */

const { DataTypes } = require('sequelize');
const bcrypt = require('bcryptjs');

/**
 * User model definition
 * @param {import('sequelize').Sequelize} sequelize - Sequelize instance
 * @returns {import('sequelize').ModelStatic} User model
 */
module.exports = (sequelize) => {
  const User = sequelize.define('User', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
      allowNull: false
    },
    
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
      validate: {
        isEmail: true,
        len: [5, 255]
      },
      comment: 'User email address (unique)'
    },
    
    username: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
      validate: {
        len: [3, 100],
        isAlphanumeric: true
      },
      comment: 'Unique username'
    },
    
    password: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        len: [6, 255]
      },
      comment: 'Hashed password'
    },
    
    firstName: {
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: {
        len: [1, 100]
      },
      comment: 'User first name'
    },
    
    lastName: {
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: {
        len: [1, 100]
      },
      comment: 'User last name'
    },
    
    role: {
      type: DataTypes.ENUM('admin', 'agent', 'viewer'),
      allowNull: false,
      defaultValue: 'agent',
      comment: 'User role (admin, agent, viewer)'
    },
    
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false,
      comment: 'Whether the user account is active'
    },
    
    lastLoginAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Last login timestamp'
    },
    
    refreshToken: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: 'JWT refresh token'
    },
    
    refreshTokenExpiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Refresh token expiration date'
    },
    
    // Metadata
    metadata: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: {},
      comment: 'Additional user metadata'
    }
  }, {
    tableName: 'users',
    timestamps: true,
    paranoid: true, // Soft deletes
    indexes: [
      {
        unique: true,
        fields: ['email']
      },
      {
        unique: true,
        fields: ['username']
      },
      {
        fields: ['role']
      },
      {
        fields: ['isActive']
      },
      {
        fields: ['lastLoginAt']
      }
    ],
    hooks: {
      beforeCreate: async (user) => {
        if (user.password) {
          user.password = await bcrypt.hash(user.password, 12);
        }
      },
      beforeUpdate: async (user) => {
        if (user.changed('password')) {
          user.password = await bcrypt.hash(user.password, 12);
        }
      }
    }
  });

  // Instance methods
  User.prototype.validatePassword = async function(password) {
    return bcrypt.compare(password, this.password);
  };

  User.prototype.getFullName = function() {
    return `${this.firstName} ${this.lastName}`;
  };

  User.prototype.toJSON = function() {
    const values = { ...this.get() };
    delete values.password;
    delete values.refreshToken;
    return values;
  };

  User.prototype.updateLastLogin = async function() {
    this.lastLoginAt = new Date();
    await this.save();
  };

  User.prototype.setRefreshToken = async function(token, expiresAt) {
    this.refreshToken = token;
    this.refreshTokenExpiresAt = expiresAt;
    await this.save();
  };

  User.prototype.clearRefreshToken = async function() {
    this.refreshToken = null;
    this.refreshTokenExpiresAt = null;
    await this.save();
  };

  User.prototype.hasPermission = function(requiredRole) {
    const roleHierarchy = {
      'viewer': 1,
      'agent': 2,
      'admin': 3
    };
    
    const userLevel = roleHierarchy[this.role] || 0;
    const requiredLevel = roleHierarchy[requiredRole] || 0;
    
    return userLevel >= requiredLevel;
  };

  // Class methods
  User.findByEmail = async function(email) {
    return this.findOne({
      where: { email: email.toLowerCase() },
      include: []
    });
  };

  User.findByUsername = async function(username) {
    return this.findOne({
      where: { username: username.toLowerCase() },
      include: []
    });
  };

  User.findActiveUsers = async function(options = {}) {
    return this.findAll({
      where: { isActive: true },
      order: [['createdAt', 'DESC']],
      ...options
    });
  };

  User.findByRefreshToken = async function(token) {
    return this.findOne({
      where: {
        refreshToken: token,
        refreshTokenExpiresAt: {
          [sequelize.Sequelize.Op.gt]: new Date()
        },
        isActive: true
      }
    });
  };

  return User;
};