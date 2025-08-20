/**
 * Contact Model
 * Represents a contact in the system with phone number and Bitrix24 integration
 */

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Contact = sequelize.define('Contact', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    
    // Contact identification
    phone: {
      type: DataTypes.STRING(20),
      allowNull: false,
      unique: true,
      validate: {
        notEmpty: true,
        len: [7, 20]
      }
    },
    
    phoneNormalized: {
      type: DataTypes.STRING(20),
      allowNull: false,
      unique: true,
      comment: 'E.164 normalized phone number for matching'
    },
    
    // Contact information
    name: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    
    firstName: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    
    lastName: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    
    email: {
      type: DataTypes.STRING(255),
      allowNull: true,
      validate: {
        isEmail: true
      }
    },
    
    company: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    
    // WhatsApp metadata
    whatsappName: {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: 'Name from WhatsApp push name'
    },
    
    whatsappBusinessName: {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: 'Business name from WhatsApp Business'
    },
    
    profilePictureUrl: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    
    // Bitrix24 integration
    bitrix24ContactId: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Contact ID in Bitrix24 CRM'
    },
    
    bitrix24LeadId: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Lead ID in Bitrix24 CRM'
    },
    
    bitrix24CompanyId: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'Company ID in Bitrix24 CRM'
    },
    
    bitrix24SyncStatus: {
      type: DataTypes.ENUM('pending', 'synced', 'failed', 'skipped'),
      defaultValue: 'pending',
      allowNull: false
    },
    
    bitrix24SyncedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    bitrix24SyncError: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    
    // Contact status
    isBlocked: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },
    
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false
    },
    
    tags: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: []
    },
    
    // Metadata
    metadata: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: {}
    },
    
    // Timestamps
    firstMessageAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    lastMessageAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    
    lastSeenAt: {
      type: DataTypes.DATE,
      allowNull: true
    }
  }, {
    tableName: 'contacts',
    timestamps: true,
    indexes: [
      {
        fields: ['phone']
      },
      {
        fields: ['phoneNormalized']
      },
      {
        fields: ['bitrix24ContactId']
      },
      {
        fields: ['bitrix24LeadId']
      },
      {
        fields: ['bitrix24SyncStatus']
      },
      {
        fields: ['isActive']
      },
      {
        fields: ['createdAt']
      }
    ],
    hooks: {
      beforeCreate: (contact) => {
        if (contact.phone && !contact.phoneNormalized) {
          contact.phoneNormalized = normalizePhoneNumber(contact.phone);
        }
      },
      beforeUpdate: (contact) => {
        if (contact.changed('phone') && !contact.phoneNormalized) {
          contact.phoneNormalized = normalizePhoneNumber(contact.phone);
        }
      }
    }
  });

  // Instance methods
  Contact.prototype.getDisplayName = function() {
    return this.name || this.whatsappName || `${this.firstName || ''} ${this.lastName || ''}`.trim() || this.phone;
  };

  Contact.prototype.isSyncedToBitrix24 = function() {
    return this.bitrix24SyncStatus === 'synced' && (this.bitrix24ContactId || this.bitrix24LeadId);
  };

  Contact.prototype.needsBitrix24Sync = function() {
    return this.bitrix24SyncStatus === 'pending' || this.bitrix24SyncStatus === 'failed';
  };

  Contact.prototype.markSyncSuccess = function(bitrix24Data) {
    this.bitrix24SyncStatus = 'synced';
    this.bitrix24SyncedAt = new Date();
    this.bitrix24SyncError = null;
    
    if (bitrix24Data.contactId) {
      this.bitrix24ContactId = bitrix24Data.contactId;
    }
    if (bitrix24Data.leadId) {
      this.bitrix24LeadId = bitrix24Data.leadId;
    }
    if (bitrix24Data.companyId) {
      this.bitrix24CompanyId = bitrix24Data.companyId;
    }
  };

  Contact.prototype.markSyncFailure = function(error) {
    this.bitrix24SyncStatus = 'failed';
    this.bitrix24SyncError = error.message || error.toString();
  };

  // Class methods
  Contact.findByPhone = async function(phone) {
    const normalized = normalizePhoneNumber(phone);
    return await this.findOne({
      where: {
        phoneNormalized: normalized
      }
    });
  };

  Contact.findOrCreateByPhone = async function(phone, additionalData = {}) {
    const normalized = normalizePhoneNumber(phone);
    
    const [contact, created] = await this.findOrCreate({
      where: {
        phoneNormalized: normalized
      },
      defaults: {
        phone: phone,
        phoneNormalized: normalized,
        ...additionalData
      }
    });

    // Update additional data if contact exists but data is new
    if (!created && Object.keys(additionalData).length > 0) {
      let shouldUpdate = false;
      const updates = {};

      for (const [key, value] of Object.entries(additionalData)) {
        if (value && !contact[key]) {
          updates[key] = value;
          shouldUpdate = true;
        }
      }

      if (shouldUpdate) {
        await contact.update(updates);
      }
    }

    return [contact, created];
  };

  return Contact;
};

/**
 * Normalize phone number to E.164 format
 */
function normalizePhoneNumber(phone) {
  if (!phone) return '';
  
  // Remove all non-digit characters except +
  let cleaned = phone.replace(/[^\d+]/g, '');
  
  // Remove leading zeros
  cleaned = cleaned.replace(/^0+/, '');
  
  // Add + if not present and doesn't start with +
  if (!cleaned.startsWith('+')) {
    // Default country code logic (UAE: 971)
    if (cleaned.length <= 9) {
      cleaned = '+971' + cleaned;
    } else {
      cleaned = '+' + cleaned;
    }
  }
  
  return cleaned;
}