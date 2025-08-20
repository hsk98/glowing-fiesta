/**
 * Bitrix24 Lead Creation Service
 * Handles intelligent lead creation from WhatsApp contacts with mapping and deduplication
 */

const { SOURCE_TYPES, LEAD_STATUSES, PHONE_TYPES, EMAIL_TYPES, ERROR_CODES } = require('./types');

class LeadCreator {
    constructor(bitrix24Client, contactMatcher, options = {}) {
        this.client = bitrix24Client;
        this.contactMatcher = contactMatcher;
        this.config = {
            // Lead creation options
            defaultSource: SOURCE_TYPES.WHATSAPP,
            defaultStatus: LEAD_STATUSES.NEW,
            enableDeduplication: options.enableDeduplication !== false,
            autoAssignment: options.autoAssignment || false,
            defaultAssignedUser: options.defaultAssignedUser || null,
            
            // Field mapping options
            enableFieldMapping: options.enableFieldMapping !== false,
            customFieldMappings: options.customFieldMappings || {},
            
            // Lead title generation
            titleTemplate: options.titleTemplate || 'WhatsApp Lead - {name}',
            fallbackTitle: options.fallbackTitle || 'WhatsApp Lead',
            
            // Comments and timeline
            addFirstMessageComment: options.addFirstMessageComment !== false,
            addSourceComment: options.addSourceComment !== false,
            commentTemplate: options.commentTemplate || 'Initial WhatsApp message: {message}',
            
            // Deduplication settings
            duplicateCheckWindow: options.duplicateCheckWindow || 24 * 60 * 60 * 1000, // 24 hours
            duplicateAction: options.duplicateAction || 'update', // 'update', 'skip', 'create'
            
            ...options
        };

        this.logger = options.logger || console;
    }

    /**
     * Create lead from WhatsApp contact data
     * @param {Object} whatsappContact - WhatsApp contact information
     * @param {Object} options - Creation options
     * @returns {Promise<Object>} Created lead information
     */
    async createLeadFromWhatsApp(whatsappContact, options = {}) {
        try {
            this.logger.info(`[LeadCreator] Creating lead from WhatsApp contact: ${whatsappContact.phone}`);

            // Validate input data
            this._validateWhatsAppContact(whatsappContact);

            // Check for duplicates if enabled
            if (this.config.enableDeduplication) {
                const duplicateCheck = await this._checkForDuplicates(whatsappContact);
                if (duplicateCheck.isDuplicate) {
                    return this._handleDuplicate(duplicateCheck, whatsappContact, options);
                }
            }

            // Map WhatsApp contact to Bitrix24 lead format
            const leadData = this._mapWhatsAppContactToLead(whatsappContact, options);

            // Create the lead
            const leadId = await this.client.createLead(leadData, this.config.defaultSource, options.additionalFields);

            // Add timeline comments
            if (this.config.addFirstMessageComment && whatsappContact.firstMessage) {
                await this._addTimelineComments(leadId, whatsappContact);
            }

            // Handle post-creation tasks
            const result = await this._handlePostCreation(leadId, whatsappContact, options);

            this.logger.info(`[LeadCreator] Lead created successfully: ${leadId}`);
            return result;

        } catch (error) {
            this.logger.error('[LeadCreator] Lead creation failed:', error.message);
            throw error;
        }
    }

    /**
     * Create lead with advanced mapping options
     * @param {Object} contactData - Contact data
     * @param {Object} mappingOptions - Field mapping configuration
     * @returns {Promise<Object>} Created lead information
     */
    async createLeadWithMapping(contactData, mappingOptions = {}) {
        try {
            this.logger.info('[LeadCreator] Creating lead with custom mapping');

            // Apply custom field mappings
            const mappedData = this._applyCustomFieldMappings(contactData, mappingOptions);

            // Create lead using mapped data
            const leadData = {
                ...mappedData,
                SOURCE_ID: mappingOptions.source || this.config.defaultSource,
                SOURCE_DESCRIPTION: mappingOptions.sourceDescription || 'WhatsApp Integration'
            };

            const leadId = await this.client.createLead(leadData, leadData.SOURCE_ID);

            return {
                leadId: leadId,
                success: true,
                mappedFields: Object.keys(mappedData),
                source: leadData.SOURCE_ID
            };

        } catch (error) {
            this.logger.error('[LeadCreator] Mapped lead creation failed:', error.message);
            throw error;
        }
    }

    /**
     * Batch create leads from multiple contacts
     * @param {Array} contacts - Array of contact data
     * @param {Object} options - Batch creation options
     * @returns {Promise<Object>} Batch creation results
     */
    async batchCreateLeads(contacts, options = {}) {
        try {
            this.logger.info(`[LeadCreator] Batch creating ${contacts.length} leads`);

            const results = {
                successful: [],
                failed: [],
                duplicates: [],
                total: contacts.length
            };

            const batchSize = options.batchSize || 10;
            const delay = options.delayBetweenBatches || 1000;

            // Process in batches to respect rate limits
            for (let i = 0; i < contacts.length; i += batchSize) {
                const batch = contacts.slice(i, i + batchSize);
                const batchPromises = batch.map(async (contact, index) => {
                    try {
                        const result = await this.createLeadFromWhatsApp(contact, options);
                        results.successful.push({
                            index: i + index,
                            contact: contact,
                            result: result
                        });
                    } catch (error) {
                        results.failed.push({
                            index: i + index,
                            contact: contact,
                            error: error.message
                        });
                    }
                });

                await Promise.all(batchPromises);

                // Delay between batches
                if (i + batchSize < contacts.length && delay > 0) {
                    await this._delay(delay);
                }
            }

            this.logger.info(`[LeadCreator] Batch creation completed: ${results.successful.length} successful, ${results.failed.length} failed`);
            return results;

        } catch (error) {
            this.logger.error('[LeadCreator] Batch creation failed:', error.message);
            throw error;
        }
    }

    /**
     * Update existing lead with WhatsApp interaction data
     * @param {string} leadId - Lead ID to update
     * @param {Object} interactionData - New interaction data
     * @returns {Promise<boolean>} Update success
     */
    async updateLeadWithInteraction(leadId, interactionData) {
        try {
            this.logger.info(`[LeadCreator] Updating lead ${leadId} with new interaction`);

            // Add timeline comment for new interaction
            if (interactionData.message) {
                await this.client.addTimelineComment(
                    'LEAD',
                    leadId,
                    `New WhatsApp message: ${interactionData.message}`
                );
            }

            // Update lead fields if provided
            const updateFields = {};
            if (interactionData.status) {
                updateFields.STATUS_ID = interactionData.status;
            }
            if (interactionData.comments) {
                const existingLead = await this.client.getLead(leadId);
                updateFields.COMMENTS = existingLead.COMMENTS ? 
                    `${existingLead.COMMENTS}\n\n${interactionData.comments}` : 
                    interactionData.comments;
            }

            if (Object.keys(updateFields).length > 0) {
                await this.client.updateLead(leadId, updateFields);
            }

            return true;

        } catch (error) {
            this.logger.error(`[LeadCreator] Failed to update lead ${leadId}:`, error.message);
            throw error;
        }
    }

    /**
     * Convert lead to deal
     * @param {string} leadId - Lead ID to convert
     * @param {Object} dealData - Deal conversion data
     * @returns {Promise<string>} Created deal ID
     */
    async convertLeadToDeal(leadId, dealData = {}) {
        try {
            this.logger.info(`[LeadCreator] Converting lead ${leadId} to deal`);

            // Get lead data
            const lead = await this.client.getLead(leadId);

            // Map lead to deal format
            const dealFields = {
                TITLE: dealData.title || lead.TITLE,
                CONTACT_ID: dealData.contactId || null,
                COMPANY_ID: dealData.companyId || null,
                OPPORTUNITY: dealData.amount || lead.OPPORTUNITY || 0,
                CURRENCY_ID: dealData.currency || lead.CURRENCY_ID || 'USD',
                PROBABILITY: dealData.probability || 50,
                COMMENTS: `Converted from WhatsApp lead ${leadId}`,
                ...dealData.additionalFields
            };

            // Create deal
            const response = await this.client._makeRequest('POST', '/crm.deal.add', {
                fields: dealFields
            });

            if (!response.result) {
                throw new Error('Failed to create deal from lead');
            }

            const dealId = response.result.toString();

            // Update lead status to converted
            await this.client.updateLead(leadId, {
                STATUS_ID: LEAD_STATUSES.CONVERTED,
                COMMENTS: lead.COMMENTS ? 
                    `${lead.COMMENTS}\n\nConverted to deal ${dealId}` : 
                    `Converted to deal ${dealId}`
            });

            this.logger.info(`[LeadCreator] Lead ${leadId} converted to deal ${dealId}`);
            return dealId;

        } catch (error) {
            this.logger.error(`[LeadCreator] Lead conversion failed for ${leadId}:`, error.message);
            throw error;
        }
    }

    /**
     * Validate WhatsApp contact data
     * @private
     */
    _validateWhatsAppContact(contact) {
        if (!contact) {
            throw new Error('Contact data is required');
        }

        if (!contact.phone) {
            throw new Error('Phone number is required');
        }

        // Validate phone number format
        const phoneValidation = this.contactMatcher.validatePhoneNumber(contact.phone);
        if (!phoneValidation.valid) {
            throw new Error(`Invalid phone number: ${phoneValidation.error}`);
        }

        return true;
    }

    /**
     * Check for duplicate leads
     * @private
     */
    async _checkForDuplicates(whatsappContact) {
        try {
            // Check for existing contact first
            const existingContact = await this.contactMatcher.findContactByPhone(whatsappContact.phone);
            
            if (existingContact) {
                // Check for recent leads from this contact
                const recentLeads = await this._findRecentLeadsByContact(existingContact.contact.ID);
                
                if (recentLeads.length > 0) {
                    return {
                        isDuplicate: true,
                        type: 'contact_lead',
                        existingContact: existingContact.contact,
                        recentLeads: recentLeads
                    };
                }
            }

            // Check for leads with same phone number in recent time window
            const phoneLeads = await this._findRecentLeadsByPhone(whatsappContact.phone);
            
            if (phoneLeads.length > 0) {
                return {
                    isDuplicate: true,
                    type: 'phone_lead',
                    recentLeads: phoneLeads
                };
            }

            return { isDuplicate: false };

        } catch (error) {
            this.logger.warn('[LeadCreator] Duplicate check failed:', error.message);
            return { isDuplicate: false };
        }
    }

    /**
     * Handle duplicate lead scenario
     * @private
     */
    async _handleDuplicate(duplicateCheck, whatsappContact, options) {
        const action = options.duplicateAction || this.config.duplicateAction;

        switch (action) {
            case 'skip':
                this.logger.info('[LeadCreator] Skipping duplicate lead creation');
                return {
                    skipped: true,
                    reason: 'duplicate',
                    existingLeads: duplicateCheck.recentLeads
                };

            case 'update':
                this.logger.info('[LeadCreator] Updating existing lead instead of creating duplicate');
                const latestLead = duplicateCheck.recentLeads[0];
                await this.updateLeadWithInteraction(latestLead.ID, {
                    message: whatsappContact.firstMessage,
                    comments: `New WhatsApp interaction at ${new Date().toISOString()}`
                });
                return {
                    updated: true,
                    leadId: latestLead.ID,
                    reason: 'duplicate'
                };

            case 'create':
            default:
                this.logger.info('[LeadCreator] Creating new lead despite duplicates');
                // Continue with normal creation
                return null;
        }
    }

    /**
     * Map WhatsApp contact to Bitrix24 lead format
     * @private
     */
    _mapWhatsAppContactToLead(whatsappContact, options = {}) {
        const leadData = {
            TITLE: this._generateLeadTitle(whatsappContact),
            SOURCE_ID: options.source || this.config.defaultSource,
            SOURCE_DESCRIPTION: options.sourceDescription || 'WhatsApp Integration',
            STATUS_ID: options.status || this.config.defaultStatus,
            OPENED: 'Y'
        };

        // Map contact name
        if (whatsappContact.name) {
            const nameParts = this._parseContactName(whatsappContact.name);
            leadData.NAME = nameParts.firstName;
            if (nameParts.lastName) {
                leadData.LAST_NAME = nameParts.lastName;
            }
            if (nameParts.middleName) {
                leadData.SECOND_NAME = nameParts.middleName;
            }
        }

        // Map company information
        if (whatsappContact.company || whatsappContact.businessName) {
            leadData.COMPANY_TITLE = whatsappContact.company || whatsappContact.businessName;
        }

        // Map phone number
        leadData.PHONE = [{
            VALUE: whatsappContact.phone,
            VALUE_TYPE: whatsappContact.phoneType || PHONE_TYPES.MOBILE
        }];

        // Map email if available
        if (whatsappContact.email) {
            leadData.EMAIL = [{
                VALUE: whatsappContact.email,
                VALUE_TYPE: EMAIL_TYPES.WORK
            }];
        }

        // Map additional contact information
        if (whatsappContact.website) {
            leadData.WEB = [{
                VALUE: whatsappContact.website,
                VALUE_TYPE: 'WORK'
            }];
        }

        if (whatsappContact.address) {
            leadData.ADDRESS = whatsappContact.address;
        }

        if (whatsappContact.position || whatsappContact.jobTitle) {
            leadData.POST = whatsappContact.position || whatsappContact.jobTitle;
        }

        // Map opportunity/budget information
        if (whatsappContact.budget || whatsappContact.opportunity) {
            leadData.OPPORTUNITY = whatsappContact.budget || whatsappContact.opportunity;
        }

        if (whatsappContact.currency) {
            leadData.CURRENCY_ID = whatsappContact.currency;
        }

        // Auto-assignment
        if (this.config.autoAssignment && this.config.defaultAssignedUser) {
            leadData.ASSIGNED_BY_ID = this.config.defaultAssignedUser;
        } else if (options.assignedUser) {
            leadData.ASSIGNED_BY_ID = options.assignedUser;
        }

        // Build comments
        const comments = [];
        if (whatsappContact.firstMessage) {
            comments.push(`First message: ${whatsappContact.firstMessage}`);
        }
        if (whatsappContact.notes) {
            comments.push(`Notes: ${whatsappContact.notes}`);
        }
        if (whatsappContact.source) {
            comments.push(`Original source: ${whatsappContact.source}`);
        }
        if (comments.length > 0) {
            leadData.COMMENTS = comments.join('\n\n');
        }

        // Apply custom field mappings
        if (this.config.enableFieldMapping) {
            this._applyCustomFieldMappings(whatsappContact, leadData);
        }

        return leadData;
    }

    /**
     * Generate lead title from contact data
     * @private
     */
    _generateLeadTitle(contact) {
        let title = this.config.titleTemplate;

        // Replace template variables
        const variables = {
            name: contact.name || contact.phone,
            phone: contact.phone,
            company: contact.company || contact.businessName || '',
            date: new Date().toLocaleDateString()
        };

        for (const [key, value] of Object.entries(variables)) {
            title = title.replace(`{${key}}`, value || '');
        }

        // Clean up title
        title = title.replace(/\s+/g, ' ').trim();
        
        // Fallback if title is empty or just "WhatsApp Lead -"
        if (!title || title === 'WhatsApp Lead -') {
            title = `${this.config.fallbackTitle} - ${contact.phone}`;
        }

        return title;
    }

    /**
     * Parse contact name into components
     * @private
     */
    _parseContactName(fullName) {
        if (!fullName) return { firstName: null, lastName: null, middleName: null };

        const parts = fullName.trim().split(/\s+/);
        
        if (parts.length === 1) {
            return { firstName: parts[0], lastName: null, middleName: null };
        } else if (parts.length === 2) {
            return { firstName: parts[0], lastName: parts[1], middleName: null };
        } else {
            return { 
                firstName: parts[0], 
                lastName: parts[parts.length - 1], 
                middleName: parts.slice(1, -1).join(' ')
            };
        }
    }

    /**
     * Apply custom field mappings
     * @private
     */
    _applyCustomFieldMappings(sourceData, targetData) {
        for (const [sourceField, targetField] of Object.entries(this.config.customFieldMappings)) {
            if (sourceData[sourceField] !== undefined) {
                targetData[targetField] = sourceData[sourceField];
            }
        }
        return targetData;
    }

    /**
     * Add timeline comments after lead creation
     * @private
     */
    async _addTimelineComments(leadId, whatsappContact) {
        try {
            const comments = [];

            // Add first message comment
            if (whatsappContact.firstMessage) {
                const messageComment = this.config.commentTemplate.replace('{message}', whatsappContact.firstMessage);
                comments.push(messageComment);
            }

            // Add source comment
            if (this.config.addSourceComment) {
                comments.push(`Lead created from WhatsApp contact: ${whatsappContact.phone}`);
            }

            // Add additional context
            if (whatsappContact.conversationId) {
                comments.push(`WhatsApp conversation ID: ${whatsappContact.conversationId}`);
            }

            // Add all comments
            for (const comment of comments) {
                await this.client.addTimelineComment('LEAD', leadId, comment);
            }

        } catch (error) {
            this.logger.warn('[LeadCreator] Failed to add timeline comments:', error.message);
        }
    }

    /**
     * Handle post-creation tasks
     * @private
     */
    async _handlePostCreation(leadId, whatsappContact, options) {
        const result = {
            leadId: leadId,
            success: true,
            contact: whatsappContact,
            createdAt: new Date().toISOString()
        };

        try {
            // Get created lead data
            const lead = await this.client.getLead(leadId);
            result.lead = lead;

            // Execute post-creation hooks if provided
            if (options.postCreationHook && typeof options.postCreationHook === 'function') {
                await options.postCreationHook(leadId, lead, whatsappContact);
            }

        } catch (error) {
            this.logger.warn('[LeadCreator] Post-creation tasks failed:', error.message);
            result.warnings = [error.message];
        }

        return result;
    }

    /**
     * Find recent leads by contact ID
     * @private
     */
    async _findRecentLeadsByContact(contactId) {
        try {
            const response = await this.client._makeRequest('GET', '/crm.lead.list', {
                filter: {
                    CONTACT_ID: contactId,
                    '>=DATE_CREATE': new Date(Date.now() - this.config.duplicateCheckWindow).toISOString()
                },
                select: ['ID', 'TITLE', 'STATUS_ID', 'DATE_CREATE'],
                order: { DATE_CREATE: 'DESC' }
            });

            return response.result || [];

        } catch (error) {
            this.logger.warn('[LeadCreator] Failed to find recent leads by contact:', error.message);
            return [];
        }
    }

    /**
     * Find recent leads by phone number
     * @private
     */
    async _findRecentLeadsByPhone(phoneNumber) {
        try {
            const phoneVariants = this.contactMatcher._generatePhoneVariants(phoneNumber);
            const allLeads = [];

            for (const variant of phoneVariants.slice(0, 3)) { // Check top 3 variants
                const response = await this.client._makeRequest('GET', '/crm.lead.list', {
                    filter: {
                        PHONE: variant.phone,
                        '>=DATE_CREATE': new Date(Date.now() - this.config.duplicateCheckWindow).toISOString()
                    },
                    select: ['ID', 'TITLE', 'STATUS_ID', 'DATE_CREATE', 'PHONE'],
                    order: { DATE_CREATE: 'DESC' }
                });

                if (response.result) {
                    allLeads.push(...response.result);
                }
            }

            // Remove duplicates and sort by date
            const uniqueLeads = [];
            const seenIds = new Set();
            
            for (const lead of allLeads) {
                if (!seenIds.has(lead.ID)) {
                    seenIds.add(lead.ID);
                    uniqueLeads.push(lead);
                }
            }

            return uniqueLeads.sort((a, b) => new Date(b.DATE_CREATE) - new Date(a.DATE_CREATE));

        } catch (error) {
            this.logger.warn('[LeadCreator] Failed to find recent leads by phone:', error.message);
            return [];
        }
    }

    /**
     * Delay execution
     * @private
     */
    _delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = LeadCreator;