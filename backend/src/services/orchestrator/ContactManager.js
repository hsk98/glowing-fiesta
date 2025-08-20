/**
 * Contact Manager
 * Handles contact creation, updates, merging, and lifecycle management
 */

const { Contact, Conversation, Message } = require('../../models');
const { Op } = require('sequelize');

class ContactManager {
  constructor(config = {}) {
    this.config = {
      // Contact merging settings
      enableAutoMerging: config.enableAutoMerging !== false,
      mergingConfidenceThreshold: config.mergingConfidenceThreshold || 0.8,
      
      // Contact enrichment
      enableAutoEnrichment: config.enableAutoEnrichment !== false,
      
      // Contact validation
      enablePhoneValidation: config.enablePhoneValidation !== false,
      
      // Deduplication settings
      enableDeduplication: config.enableDeduplication !== false,
      
      // Queue integration
      queueManager: config.queueManager || null,
      
      // Logging
      logger: config.logger || console,
      
      ...config
    };

    this.logger = this.config.logger;
    this.queueManager = this.config.queueManager;
  }

  /**
   * Create contact from phone number with auto-enrichment
   * @param {string} phone - Phone number
   * @param {Object} additionalData - Additional contact data
   * @param {Object} options - Creation options
   * @returns {Promise<Object>} Contact creation result
   */
  async createContact(phone, additionalData = {}, options = {}) {
    try {
      this.logger.info(`[ContactManager] Creating contact for phone: ${phone}`);

      // Validate phone number
      if (this.config.enablePhoneValidation) {
        const validation = this._validatePhoneNumber(phone);
        if (!validation.valid) {
          throw new Error(`Invalid phone number: ${validation.error}`);
        }
        phone = validation.normalized;
      }

      // Check for existing contact
      if (this.config.enableDeduplication) {
        const existingContact = await Contact.findByPhone(phone);
        if (existingContact) {
          this.logger.info(`[ContactManager] Contact already exists: ${existingContact.id}`);
          
          // Update with new data if provided
          if (Object.keys(additionalData).length > 0) {
            const updatedContact = await this.updateContact(existingContact.id, additionalData);
            return {
              contact: updatedContact,
              isNew: false,
              updated: true
            };
          }
          
          return {
            contact: existingContact,
            isNew: false,
            updated: false
          };
        }
      }

      // Prepare contact data
      const contactData = {
        phone: phone,
        phoneNormalized: this._normalizePhoneNumber(phone),
        isActive: true,
        ...additionalData
      };

      // Auto-enrichment
      if (this.config.enableAutoEnrichment) {
        const enrichedData = await this._enrichContactData(contactData);
        Object.assign(contactData, enrichedData);
      }

      // Create contact
      const contact = await Contact.create(contactData);

      this.logger.info(`[ContactManager] Created new contact: ${contact.id}`);

      // Queue for additional processing if queue manager available
      if (this.queueManager) {
        await this.queueManager.addJob(
          'contact-processing',
          'post-creation-processing',
          {
            contactId: contact.id,
            phone: phone,
            source: options.source || 'manual'
          }
        );
      }

      return {
        contact: contact,
        isNew: true,
        updated: false
      };

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to create contact for ${phone}:`, error.message);
      throw error;
    }
  }

  /**
   * Update contact information
   * @param {string} contactId - Contact ID
   * @param {Object} updateData - Data to update
   * @param {Object} options - Update options
   * @returns {Promise<Object>} Updated contact
   */
  async updateContact(contactId, updateData, options = {}) {
    try {
      this.logger.info(`[ContactManager] Updating contact: ${contactId}`);

      const contact = await Contact.findByPk(contactId);
      if (!contact) {
        throw new Error(`Contact ${contactId} not found`);
      }

      // Validate phone number if being updated
      if (updateData.phone && this.config.enablePhoneValidation) {
        const validation = this._validatePhoneNumber(updateData.phone);
        if (!validation.valid) {
          throw new Error(`Invalid phone number: ${validation.error}`);
        }
        updateData.phone = validation.normalized;
        updateData.phoneNormalized = this._normalizePhoneNumber(validation.normalized);
      }

      // Merge with enrichment if enabled
      if (this.config.enableAutoEnrichment && !options.skipEnrichment) {
        const enrichedData = await this._enrichContactData({
          ...contact.toJSON(),
          ...updateData
        });
        Object.assign(updateData, enrichedData);
      }

      // Update contact
      await contact.update(updateData);

      this.logger.info(`[ContactManager] Updated contact: ${contactId}`);

      // Check for potential merging candidates
      if (this.config.enableAutoMerging && (updateData.phone || updateData.email)) {
        await this._checkForMergingCandidates(contact);
      }

      return contact;

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to update contact ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Find contact by various criteria
   * @param {Object} criteria - Search criteria
   * @returns {Promise<Object|null>} Found contact or null
   */
  async findContact(criteria) {
    try {
      const { phone, email, whatsappName, name, bitrix24ContactId } = criteria;

      let contact = null;

      // Search by phone (most reliable)
      if (phone) {
        contact = await Contact.findByPhone(phone);
        if (contact) {
          return contact;
        }
      }

      // Search by Bitrix24 contact ID
      if (bitrix24ContactId) {
        contact = await Contact.findOne({
          where: { bitrix24ContactId }
        });
        if (contact) {
          return contact;
        }
      }

      // Search by email
      if (email) {
        contact = await Contact.findOne({
          where: { email }
        });
        if (contact) {
          return contact;
        }
      }

      // Fuzzy search by name
      if (name || whatsappName) {
        const searchName = name || whatsappName;
        contact = await Contact.findOne({
          where: {
            [Op.or]: [
              { name: { [Op.like]: `%${searchName}%` } },
              { whatsappName: { [Op.like]: `%${searchName}%` } },
              { firstName: { [Op.like]: `%${searchName}%` } },
              { lastName: { [Op.like]: `%${searchName}%` } }
            ]
          }
        });
      }

      return contact;

    } catch (error) {
      this.logger.error('[ContactManager] Failed to find contact:', error.message);
      throw error;
    }
  }

  /**
   * Find potential duplicate contacts
   * @param {string} contactId - Contact ID to find duplicates for
   * @returns {Promise<Array>} Array of potential duplicate contacts
   */
  async findPotentialDuplicates(contactId) {
    try {
      const contact = await Contact.findByPk(contactId);
      if (!contact) {
        throw new Error(`Contact ${contactId} not found`);
      }

      const duplicates = [];
      const seenIds = new Set([contactId]);

      // Find by phone variations
      if (contact.phone) {
        const phoneVariants = this._generatePhoneVariants(contact.phone);
        for (const variant of phoneVariants) {
          const phoneContacts = await Contact.findAll({
            where: {
              [Op.or]: [
                { phone: variant },
                { phoneNormalized: variant }
              ],
              id: { [Op.not]: contactId }
            }
          });

          for (const phoneContact of phoneContacts) {
            if (!seenIds.has(phoneContact.id)) {
              duplicates.push({
                contact: phoneContact,
                matchType: 'phone',
                confidence: 0.9,
                matchedField: 'phone',
                matchedValue: variant
              });
              seenIds.add(phoneContact.id);
            }
          }
        }
      }

      // Find by email
      if (contact.email) {
        const emailContacts = await Contact.findAll({
          where: {
            email: contact.email,
            id: { [Op.not]: contactId }
          }
        });

        for (const emailContact of emailContacts) {
          if (!seenIds.has(emailContact.id)) {
            duplicates.push({
              contact: emailContact,
              matchType: 'email',
              confidence: 0.8,
              matchedField: 'email',
              matchedValue: contact.email
            });
            seenIds.add(emailContact.id);
          }
        }
      }

      // Find by name similarity
      if (contact.name || contact.whatsappName) {
        const searchNames = [contact.name, contact.whatsappName, contact.firstName, contact.lastName]
          .filter(name => name && name.length > 2);

        for (const searchName of searchNames) {
          const nameContacts = await Contact.findAll({
            where: {
              [Op.or]: [
                { name: { [Op.like]: `%${searchName}%` } },
                { whatsappName: { [Op.like]: `%${searchName}%` } },
                { firstName: { [Op.like]: `%${searchName}%` } },
                { lastName: { [Op.like]: `%${searchName}%` } }
              ],
              id: { [Op.not]: contactId }
            }
          });

          for (const nameContact of nameContacts) {
            if (!seenIds.has(nameContact.id)) {
              const confidence = this._calculateNameSimilarity(searchName, nameContact.name || nameContact.whatsappName);
              if (confidence > 0.6) {
                duplicates.push({
                  contact: nameContact,
                  matchType: 'name',
                  confidence: confidence,
                  matchedField: 'name',
                  matchedValue: searchName
                });
                seenIds.add(nameContact.id);
              }
            }
          }
        }
      }

      // Sort by confidence
      duplicates.sort((a, b) => b.confidence - a.confidence);

      this.logger.info(`[ContactManager] Found ${duplicates.length} potential duplicates for contact ${contactId}`);

      return duplicates;

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to find duplicates for ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Merge two contacts
   * @param {string} primaryContactId - Primary contact ID (will be kept)
   * @param {string} secondaryContactId - Secondary contact ID (will be merged and deleted)
   * @param {Object} options - Merge options
   * @returns {Promise<Object>} Merge result
   */
  async mergeContacts(primaryContactId, secondaryContactId, options = {}) {
    try {
      this.logger.info(`[ContactManager] Merging contacts: ${primaryContactId} <- ${secondaryContactId}`);

      const [primaryContact, secondaryContact] = await Promise.all([
        Contact.findByPk(primaryContactId),
        Contact.findByPk(secondaryContactId)
      ]);

      if (!primaryContact) {
        throw new Error(`Primary contact ${primaryContactId} not found`);
      }

      if (!secondaryContact) {
        throw new Error(`Secondary contact ${secondaryContactId} not found`);
      }

      if (primaryContactId === secondaryContactId) {
        throw new Error('Cannot merge contact with itself');
      }

      // Prepare merged data
      const mergedData = this._prepareMergedContactData(primaryContact, secondaryContact, options);

      // Start transaction for data integrity
      const result = await Contact.sequelize.transaction(async (transaction) => {
        // Update primary contact with merged data
        await primaryContact.update(mergedData, { transaction });

        // Move conversations from secondary to primary
        const conversationsUpdated = await Conversation.update(
          { contactId: primaryContactId },
          {
            where: { contactId: secondaryContactId },
            transaction
          }
        );

        // Move messages from secondary to primary
        const messagesUpdated = await Message.update(
          { contactId: primaryContactId },
          {
            where: { contactId: secondaryContactId },
            transaction
          }
        );

        // Delete secondary contact
        await secondaryContact.destroy({ transaction });

        return {
          mergedContact: primaryContact,
          conversationsMoved: conversationsUpdated[0],
          messagesMoved: messagesUpdated[0],
          deletedContactId: secondaryContactId
        };
      });

      this.logger.info(`[ContactManager] Successfully merged contacts. Moved ${result.conversationsMoved} conversations and ${result.messagesMoved} messages`);

      return {
        success: true,
        primaryContactId: primaryContactId,
        mergedContact: result.mergedContact,
        stats: {
          conversationsMoved: result.conversationsMoved,
          messagesMoved: result.messagesMoved
        }
      };

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to merge contacts ${primaryContactId} and ${secondaryContactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Get contact statistics
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} Contact statistics
   */
  async getContactStats(contactId) {
    try {
      const contact = await Contact.findByPk(contactId);
      if (!contact) {
        throw new Error(`Contact ${contactId} not found`);
      }

      const [
        conversationCount,
        messageCount,
        inboundMessageCount,
        outboundMessageCount,
        lastMessage
      ] = await Promise.all([
        Conversation.count({ where: { contactId } }),
        Message.count({ where: { contactId } }),
        Message.count({ where: { contactId, direction: 'inbound' } }),
        Message.count({ where: { contactId, direction: 'outbound' } }),
        Message.findOne({
          where: { contactId },
          order: [['createdAt', 'DESC']]
        })
      ]);

      const messageStats = await Message.getMessageStats({ contactId });

      return {
        contactId: contactId,
        conversations: conversationCount,
        messages: {
          total: messageCount,
          inbound: inboundMessageCount,
          outbound: outboundMessageCount,
          media: messageStats.media
        },
        lastMessage: lastMessage ? {
          id: lastMessage.id,
          content: lastMessage.getDisplayText(50),
          type: lastMessage.type,
          direction: lastMessage.direction,
          createdAt: lastMessage.createdAt
        } : null,
        bitrix24: {
          synced: contact.isSyncedToBitrix24(),
          contactId: contact.bitrix24ContactId,
          leadId: contact.bitrix24LeadId,
          syncStatus: contact.bitrix24SyncStatus
        },
        timeline: {
          firstMessageAt: contact.firstMessageAt,
          lastMessageAt: contact.lastMessageAt,
          lastSeenAt: contact.lastSeenAt,
          contactAge: contact.firstMessageAt ? 
            Math.floor((Date.now() - contact.firstMessageAt.getTime()) / (1000 * 60 * 60 * 24)) : 0
        }
      };

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to get stats for contact ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Archive contact (soft delete)
   * @param {string} contactId - Contact ID
   * @param {string} reason - Archive reason
   * @returns {Promise<boolean>} Success status
   */
  async archiveContact(contactId, reason = null) {
    try {
      const contact = await Contact.findByPk(contactId);
      if (!contact) {
        throw new Error(`Contact ${contactId} not found`);
      }

      await contact.update({
        isActive: false,
        metadata: {
          ...contact.metadata,
          archivedAt: new Date().toISOString(),
          archiveReason: reason
        }
      });

      // Close all active conversations
      await Conversation.update(
        { status: 'archived' },
        {
          where: {
            contactId: contactId,
            status: 'active'
          }
        }
      );

      this.logger.info(`[ContactManager] Archived contact: ${contactId}`);
      return true;

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to archive contact ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Restore archived contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<boolean>} Success status
   */
  async restoreContact(contactId) {
    try {
      const contact = await Contact.findByPk(contactId);
      if (!contact) {
        throw new Error(`Contact ${contactId} not found`);
      }

      await contact.update({
        isActive: true,
        metadata: {
          ...contact.metadata,
          restoredAt: new Date().toISOString()
        }
      });

      this.logger.info(`[ContactManager] Restored contact: ${contactId}`);
      return true;

    } catch (error) {
      this.logger.error(`[ContactManager] Failed to restore contact ${contactId}:`, error.message);
      throw error;
    }
  }

  /**
   * Validate phone number
   * @private
   */
  _validatePhoneNumber(phone) {
    if (!phone) {
      return { valid: false, error: 'Phone number is required' };
    }

    // Remove all non-digit characters except +
    const cleaned = phone.replace(/[^\d+]/g, '');

    if (cleaned.length < 7) {
      return { valid: false, error: 'Phone number too short' };
    }

    if (cleaned.length > 15) {
      return { valid: false, error: 'Phone number too long' };
    }

    return {
      valid: true,
      normalized: cleaned,
      original: phone
    };
  }

  /**
   * Normalize phone number to E.164 format
   * @private
   */
  _normalizePhoneNumber(phone) {
    if (!phone) return '';
    
    let cleaned = phone.replace(/[^\d+]/g, '');
    
    if (!cleaned.startsWith('+')) {
      // Default country code logic (UAE: 971)
      if (cleaned.startsWith('0')) {
        cleaned = '+971' + cleaned.substring(1);
      } else if (!cleaned.startsWith('971')) {
        cleaned = '+971' + cleaned;
      } else {
        cleaned = '+' + cleaned;
      }
    }
    
    return cleaned;
  }

  /**
   * Generate phone number variants for searching
   * @private
   */
  _generatePhoneVariants(phone) {
    const variants = new Set();
    const cleaned = phone.replace(/[^\d+]/g, '');
    
    variants.add(phone);
    variants.add(cleaned);
    
    if (cleaned.startsWith('+')) {
      const withoutPlus = cleaned.substring(1);
      variants.add(withoutPlus);
      
      if (withoutPlus.startsWith('971')) {
        variants.add('0' + withoutPlus);
        variants.add(withoutPlus.substring(3));
      }
    } else {
      variants.add('+' + cleaned);
      
      if (cleaned.startsWith('0')) {
        const withoutZero = cleaned.substring(1);
        variants.add(withoutZero);
        variants.add('+971' + withoutZero);
      }
    }
    
    return Array.from(variants);
  }

  /**
   * Enrich contact data with additional information
   * @private
   */
  async _enrichContactData(contactData) {
    const enriched = {};

    // Parse name into components if not already done
    if (contactData.name && !contactData.firstName && !contactData.lastName) {
      const nameParts = this._parseFullName(contactData.name);
      enriched.firstName = nameParts.firstName;
      enriched.lastName = nameParts.lastName;
    }

    // Set display name priority
    if (!contactData.name && contactData.whatsappName) {
      enriched.name = contactData.whatsappName;
    }

    return enriched;
  }

  /**
   * Parse full name into components
   * @private
   */
  _parseFullName(fullName) {
    if (!fullName) return { firstName: null, lastName: null };

    const parts = fullName.trim().split(/\s+/);
    
    if (parts.length === 1) {
      return { firstName: parts[0], lastName: null };
    } else if (parts.length === 2) {
      return { firstName: parts[0], lastName: parts[1] };
    } else {
      return { 
        firstName: parts[0], 
        lastName: parts[parts.length - 1]
      };
    }
  }

  /**
   * Calculate name similarity using fuzzy matching
   * @private
   */
  _calculateNameSimilarity(name1, name2) {
    if (!name1 || !name2) return 0;

    const str1 = name1.toLowerCase().trim();
    const str2 = name2.toLowerCase().trim();

    if (str1 === str2) return 1;

    // Simple similarity calculation
    const maxLength = Math.max(str1.length, str2.length);
    const distance = this._levenshteinDistance(str1, str2);
    
    return (maxLength - distance) / maxLength;
  }

  /**
   * Calculate Levenshtein distance
   * @private
   */
  _levenshteinDistance(str1, str2) {
    const matrix = [];
    
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }
    
    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    
    return matrix[str2.length][str1.length];
  }

  /**
   * Check for merging candidates after contact update
   * @private
   */
  async _checkForMergingCandidates(contact) {
    if (!this.config.enableAutoMerging) return;

    try {
      const duplicates = await this.findPotentialDuplicates(contact.id);
      const highConfidenceDuplicates = duplicates.filter(
        dup => dup.confidence >= this.config.mergingConfidenceThreshold
      );

      if (highConfidenceDuplicates.length > 0) {
        this.logger.info(`[ContactManager] Found ${highConfidenceDuplicates.length} high-confidence merge candidates for contact ${contact.id}`);

        // Queue for manual review or auto-merge if configured
        if (this.queueManager) {
          await this.queueManager.addJob(
            'contact-processing',
            'review-merge-candidates',
            {
              contactId: contact.id,
              candidates: highConfidenceDuplicates.map(dup => ({
                contactId: dup.contact.id,
                confidence: dup.confidence,
                matchType: dup.matchType
              }))
            }
          );
        }
      }
    } catch (error) {
      this.logger.warn(`[ContactManager] Failed to check merge candidates for ${contact.id}:`, error.message);
    }
  }

  /**
   * Prepare merged contact data
   * @private
   */
  _prepareMergedContactData(primaryContact, secondaryContact, options = {}) {
    const primary = primaryContact.toJSON();
    const secondary = secondaryContact.toJSON();
    
    const merged = { ...primary };

    // Merge strategy: prefer non-null values, primary contact has precedence
    const mergeFields = [
      'name', 'firstName', 'lastName', 'email', 'company',
      'whatsappName', 'whatsappBusinessName', 'profilePictureUrl',
      'bitrix24ContactId', 'bitrix24LeadId', 'bitrix24CompanyId'
    ];

    for (const field of mergeFields) {
      if (!merged[field] && secondary[field]) {
        merged[field] = secondary[field];
      }
    }

    // Merge timestamps (earliest wins)
    if (secondary.firstMessageAt && 
        (!merged.firstMessageAt || secondary.firstMessageAt < merged.firstMessageAt)) {
      merged.firstMessageAt = secondary.firstMessageAt;
    }

    // Latest timestamp wins
    if (secondary.lastMessageAt && 
        (!merged.lastMessageAt || secondary.lastMessageAt > merged.lastMessageAt)) {
      merged.lastMessageAt = secondary.lastMessageAt;
    }

    if (secondary.lastSeenAt && 
        (!merged.lastSeenAt || secondary.lastSeenAt > merged.lastSeenAt)) {
      merged.lastSeenAt = secondary.lastSeenAt;
    }

    // Merge tags
    const primaryTags = primary.tags || [];
    const secondaryTags = secondary.tags || [];
    merged.tags = [...new Set([...primaryTags, ...secondaryTags])];

    // Merge metadata
    merged.metadata = {
      ...secondary.metadata,
      ...primary.metadata,
      mergedFrom: {
        contactId: secondary.id,
        mergedAt: new Date().toISOString(),
        mergedBy: options.mergedBy || 'system'
      }
    };

    return merged;
  }
}

module.exports = ContactManager;