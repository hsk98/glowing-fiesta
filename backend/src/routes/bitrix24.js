/**
 * Bitrix24 Routes
 * Handles Bitrix24 CRM integration, authentication, and sync operations
 */

const express = require('express');
const { body, param, query, validationResult } = require('express-validator');

const Bitrix24Client = require('../services/bitrix24/client');
const ContactMatcher = require('../services/bitrix24/contact-matcher');
const LeadCreator = require('../services/bitrix24/lead-creator');
const config = require('../config/orchestrator');

const router = express.Router();

// Initialize Bitrix24 client
const bitrix24Client = new Bitrix24Client({
  portalUrl: config.bitrix24.portalUrl,
  clientId: config.bitrix24.clientId,
  clientSecret: config.bitrix24.clientSecret,
  accessToken: config.bitrix24.accessToken,
  refreshToken: config.bitrix24.refreshToken
});

// Initialize contact matcher
const contactMatcher = new ContactMatcher({
  client: bitrix24Client,
  countryCode: config.bitrix24.countryCode
});

// Initialize lead creator
const leadCreator = new LeadCreator({
  client: bitrix24Client,
  contactMatcher: contactMatcher,
  defaultSource: config.bitrix24.defaultSource
});

/**
 * Validation middleware
 */
const validateAuth = [
  body('portalUrl')
    .isURL()
    .withMessage('Valid portal URL is required'),
  body('clientId')
    .isLength({ min: 1 })
    .withMessage('Client ID is required'),
  body('clientSecret')
    .isLength({ min: 1 })
    .withMessage('Client Secret is required')
];

const validateContact = [
  body('phone')
    .isMobilePhone()
    .withMessage('Valid phone number is required'),
  body('name')
    .optional()
    .isLength({ min: 1, max: 255 })
    .withMessage('Name must be 1-255 characters'),
  body('email')
    .optional()
    .isEmail()
    .withMessage('Valid email address required')
];

const validateLead = [
  body('title')
    .isLength({ min: 1, max: 255 })
    .withMessage('Lead title is required (1-255 characters)'),
  body('phone')
    .isMobilePhone()
    .withMessage('Valid phone number is required'),
  body('name')
    .optional()
    .isLength({ min: 1, max: 255 })
    .withMessage('Contact name must be 1-255 characters'),
  body('source')
    .optional()
    .isLength({ min: 1, max: 50 })
    .withMessage('Source must be 1-50 characters')
];

/**
 * Handle validation errors
 */
function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: errors.array()
    });
  }
  next();
}

/**
 * GET /api/bitrix24/status
 * Get Bitrix24 connection status
 */
router.get('/status', async (req, res) => {
  try {
    req.logger.info('Checking Bitrix24 status', { userId: req.user.id });

    // Test authentication
    const authResult = await bitrix24Client.testAuthentication();

    res.json({
      connected: authResult.success,
      portalUrl: config.bitrix24.portalUrl,
      status: authResult.success ? 'connected' : 'disconnected',
      error: authResult.success ? null : authResult.error,
      lastChecked: new Date().toISOString()
    });

  } catch (error) {
    req.logger.error('Bitrix24 status check error:', error);
    res.status(500).json({
      error: 'Failed to check Bitrix24 status',
      code: 'STATUS_CHECK_ERROR',
      connected: false
    });
  }
});

/**
 * POST /api/bitrix24/connect
 * Authenticate with Bitrix24
 */
router.post('/connect', validateAuth, handleValidationErrors, async (req, res) => {
  try {
    const { portalUrl, clientId, clientSecret, authorizationCode } = req.body;

    req.logger.info('Connecting to Bitrix24', {
      portalUrl,
      clientId,
      userId: req.user.id
    });

    // Update client configuration
    bitrix24Client.updateConfig({
      portalUrl,
      clientId,
      clientSecret
    });

    let result;
    if (authorizationCode) {
      // Exchange authorization code for tokens
      result = await bitrix24Client.exchangeAuthCode(authorizationCode);
    } else {
      // Test existing credentials
      result = await bitrix24Client.testAuthentication();
    }

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to connect to Bitrix24',
        code: 'CONNECTION_FAILED'
      });
    }

    req.logger.info('Bitrix24 connected successfully', {
      portalUrl,
      userId: req.user.id
    });

    res.json({
      message: 'Connected to Bitrix24 successfully',
      connected: true,
      portalUrl,
      tokens: result.tokens ? {
        accessToken: result.tokens.accessToken ? '***' : null,
        refreshToken: result.tokens.refreshToken ? '***' : null,
        expiresIn: result.tokens.expiresIn
      } : null
    });

  } catch (error) {
    req.logger.error('Bitrix24 connection error:', error);
    res.status(500).json({
      error: 'Failed to connect to Bitrix24',
      code: 'CONNECTION_ERROR'
    });
  }
});

/**
 * POST /api/bitrix24/refresh
 * Refresh Bitrix24 access token
 */
router.post('/refresh', async (req, res) => {
  try {
    req.logger.info('Refreshing Bitrix24 token', { userId: req.user.id });

    const result = await bitrix24Client.refreshToken();

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to refresh token',
        code: 'TOKEN_REFRESH_FAILED'
      });
    }

    req.logger.info('Bitrix24 token refreshed successfully', { userId: req.user.id });

    res.json({
      message: 'Token refreshed successfully',
      tokens: {
        accessToken: '***',
        refreshToken: '***',
        expiresIn: result.tokens.expiresIn
      }
    });

  } catch (error) {
    req.logger.error('Bitrix24 token refresh error:', error);
    res.status(500).json({
      error: 'Failed to refresh token',
      code: 'TOKEN_REFRESH_ERROR'
    });
  }
});

/**
 * GET /api/bitrix24/test
 * Test Bitrix24 API connection
 */
router.get('/test', async (req, res) => {
  try {
    req.logger.info('Testing Bitrix24 API', { userId: req.user.id });

    // Test basic API call
    const userInfo = await bitrix24Client.getCurrentUser();
    const permissionsInfo = await bitrix24Client.getPermissions();

    res.json({
      success: true,
      message: 'Bitrix24 API test successful',
      userInfo: userInfo.success ? userInfo.user : null,
      permissions: permissionsInfo.success ? permissionsInfo.permissions : null,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    req.logger.error('Bitrix24 API test error:', error);
    res.status(500).json({
      error: 'Bitrix24 API test failed',
      code: 'API_TEST_ERROR',
      success: false
    });
  }
});

/**
 * GET /api/bitrix24/contacts/search
 * Search contacts in Bitrix24
 */
router.get('/contacts/search', async (req, res) => {
  try {
    const { phone, email, name, limit = 10 } = req.query;

    req.logger.info('Searching Bitrix24 contacts', {
      phone,
      email,
      name,
      userId: req.user.id
    });

    if (phone) {
      // Search by phone using contact matcher
      const matches = await contactMatcher.findContactByPhone(phone);
      return res.json({
        contacts: matches || [],
        searchType: 'phone',
        query: phone
      });
    }

    // General search
    const searchResult = await bitrix24Client.searchContacts({
      email,
      name,
      limit: parseInt(limit)
    });

    if (!searchResult.success) {
      return res.status(400).json({
        error: searchResult.error || 'Failed to search contacts',
        code: 'CONTACT_SEARCH_FAILED'
      });
    }

    res.json({
      contacts: searchResult.contacts || [],
      searchType: 'general',
      query: { email, name }
    });

  } catch (error) {
    req.logger.error('Bitrix24 contact search error:', error);
    res.status(500).json({
      error: 'Failed to search contacts',
      code: 'CONTACT_SEARCH_ERROR'
    });
  }
});

/**
 * POST /api/bitrix24/contacts
 * Create contact in Bitrix24
 */
router.post('/contacts', validateContact, handleValidationErrors, async (req, res) => {
  try {
    const { phone, name, email, company } = req.body;

    req.logger.info('Creating Bitrix24 contact', {
      phone,
      name,
      email,
      company,
      userId: req.user.id
    });

    const contactData = {
      phone,
      ...(name && { name }),
      ...(email && { email }),
      ...(company && { company })
    };

    const result = await bitrix24Client.createContact(contactData);

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to create contact',
        code: 'CONTACT_CREATION_FAILED'
      });
    }

    req.logger.info('Bitrix24 contact created successfully', {
      contactId: result.contact.id,
      phone,
      userId: req.user.id
    });

    res.status(201).json({
      message: 'Contact created successfully',
      contact: result.contact
    });

  } catch (error) {
    req.logger.error('Bitrix24 contact creation error:', error);
    res.status(500).json({
      error: 'Failed to create contact',
      code: 'CONTACT_CREATION_ERROR'
    });
  }
});

/**
 * POST /api/bitrix24/leads
 * Create lead in Bitrix24
 */
router.post('/leads', validateLead, handleValidationErrors, async (req, res) => {
  try {
    const { title, phone, name, email, company, source, comments } = req.body;

    req.logger.info('Creating Bitrix24 lead', {
      title,
      phone,
      name,
      source,
      userId: req.user.id
    });

    const leadData = {
      title,
      phone,
      ...(name && { contactName: name }),
      ...(email && { email }),
      ...(company && { company }),
      ...(source && { source }),
      ...(comments && { comments })
    };

    const result = await leadCreator.createLead(leadData);

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to create lead',
        code: 'LEAD_CREATION_FAILED'
      });
    }

    req.logger.info('Bitrix24 lead created successfully', {
      leadId: result.lead.id,
      contactId: result.contact?.id,
      phone,
      userId: req.user.id
    });

    res.status(201).json({
      message: 'Lead created successfully',
      lead: result.lead,
      contact: result.contact,
      isNewContact: result.isNewContact
    });

  } catch (error) {
    req.logger.error('Bitrix24 lead creation error:', error);
    res.status(500).json({
      error: 'Failed to create lead',
      code: 'LEAD_CREATION_ERROR'
    });
  }
});

/**
 * POST /api/bitrix24/leads/:leadId/timeline
 * Add timeline comment to lead
 */
router.post('/leads/:leadId/timeline', 
  param('leadId').isNumeric().withMessage('Lead ID must be numeric'),
  body('comment').isLength({ min: 1, max: 4000 }).withMessage('Comment is required (1-4000 characters)'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { leadId } = req.params;
      const { comment } = req.body;

      req.logger.info('Adding timeline comment to lead', {
        leadId,
        commentLength: comment.length,
        userId: req.user.id
      });

      const result = await bitrix24Client.addTimelineComment(leadId, comment, 'LEAD');

      if (!result.success) {
        return res.status(400).json({
          error: result.error || 'Failed to add timeline comment',
          code: 'TIMELINE_COMMENT_FAILED'
        });
      }

      req.logger.info('Timeline comment added successfully', {
        leadId,
        commentId: result.comment?.id,
        userId: req.user.id
      });

      res.json({
        message: 'Timeline comment added successfully',
        comment: result.comment
      });

    } catch (error) {
      req.logger.error('Bitrix24 timeline comment error:', error);
      res.status(500).json({
        error: 'Failed to add timeline comment',
        code: 'TIMELINE_COMMENT_ERROR'
      });
    }
  }
);

/**
 * GET /api/bitrix24/leads
 * Get leads from Bitrix24
 */
router.get('/leads', async (req, res) => {
  try {
    const { page = 1, limit = 20, source, status } = req.query;

    req.logger.info('Getting Bitrix24 leads', {
      page,
      limit,
      source,
      status,
      userId: req.user.id
    });

    const filters = {};
    if (source) filters.source = source;
    if (status) filters.status = status;

    const result = await bitrix24Client.getLeads({
      filters,
      page: parseInt(page),
      limit: parseInt(limit)
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to get leads',
        code: 'GET_LEADS_FAILED'
      });
    }

    res.json({
      leads: result.leads || [],
      pagination: {
        currentPage: parseInt(page),
        limit: parseInt(limit),
        total: result.total
      }
    });

  } catch (error) {
    req.logger.error('Get Bitrix24 leads error:', error);
    res.status(500).json({
      error: 'Failed to get leads',
      code: 'GET_LEADS_ERROR'
    });
  }
});

/**
 * GET /api/bitrix24/sync/stats
 * Get synchronization statistics
 */
router.get('/sync/stats', async (req, res) => {
  try {
    req.logger.info('Getting sync statistics', { userId: req.user.id });

    // Get stats from orchestrator
    const stats = await req.orchestrator.getStats();
    const bitrix24Stats = stats.metrics?.bitrix24 || {};

    res.json({
      syncStats: {
        totalSynced: bitrix24Stats.totalSynced || 0,
        successfulSyncs: bitrix24Stats.successfulSyncs || 0,
        failedSyncs: bitrix24Stats.failedSyncs || 0,
        lastSyncTime: bitrix24Stats.lastSyncTime || null,
        contactsCreated: bitrix24Stats.contactsCreated || 0,
        leadsCreated: bitrix24Stats.leadsCreated || 0
      },
      queueStats: stats.queues?.['bitrix24-sync'] || {},
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    req.logger.error('Get sync statistics error:', error);
    res.status(500).json({
      error: 'Failed to get sync statistics',
      code: 'SYNC_STATS_ERROR'
    });
  }
});

/**
 * POST /api/bitrix24/sync/trigger
 * Manually trigger sync for specific contact
 */
router.post('/sync/trigger',
  body('contactId').isUUID().withMessage('Valid contact ID required'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { contactId } = req.body;

      req.logger.info('Triggering manual sync', {
        contactId,
        userId: req.user.id
      });

      // Trigger sync through orchestrator
      const result = await req.orchestrator.syncContactToBitrix24(contactId);

      if (!result.success) {
        return res.status(400).json({
          error: result.error || 'Failed to trigger sync',
          code: 'SYNC_TRIGGER_FAILED'
        });
      }

      req.logger.info('Manual sync triggered successfully', {
        contactId,
        userId: req.user.id
      });

      res.json({
        message: 'Sync triggered successfully',
        contactId,
        result: result.result
      });

    } catch (error) {
      req.logger.error('Manual sync trigger error:', error);
      res.status(500).json({
        error: 'Failed to trigger sync',
        code: 'SYNC_TRIGGER_ERROR'
      });
    }
  }
);

module.exports = router;