/**
 * Mock implementation for Bitrix24 Client
 * Provides realistic responses for testing CRM integration
 */

export class MockBitrix24Client {
  private contacts: Map<string, any> = new Map();
  private leads: Map<string, any> = new Map();
  private deals: Map<string, any> = new Map();
  private activities: Map<string, any> = new Map();
  private webhooks: any[] = [];
  private currentId = 1000;

  constructor(private config: any) {
    // Setup default test data
    this.initializeTestData();
  }

  private initializeTestData() {
    // Default test contacts
    this.contacts.set('123', {
      ID: '123',
      NAME: 'Carlos Silva',
      LAST_NAME: 'Silva',
      PHONE: [{ VALUE: '+5511999888777', VALUE_TYPE: 'MOBILE' }],
      EMAIL: [{ VALUE: 'carlos@example.com', VALUE_TYPE: 'WORK' }],
      SOURCE_ID: 'WHATSAPP',
      ASSIGNED_BY_ID: '1',
      CREATED_BY_ID: '1',
      COMPANY_ID: '456'
    });

    this.contacts.set('124', {
      ID: '124',
      NAME: 'Maria Santos',
      PHONE: [{ VALUE: '+5511888777666', VALUE_TYPE: 'MOBILE' }],
      EMAIL: [{ VALUE: 'maria@example.com', VALUE_TYPE: 'WORK' }],
      SOURCE_ID: 'WHATSAPP'
    });

    // Default test leads
    this.leads.set('456', {
      ID: '456',
      TITLE: 'WhatsApp Lead - Carlos Silva',
      CONTACT_ID: '123',
      SOURCE_ID: 'WHATSAPP',
      STATUS_ID: 'NEW',
      OPPORTUNITY: '50000',
      CURRENCY_ID: 'USD'
    });
  }

  async createContact(fields: any) {
    // Simulate API delay
    await this.simulateDelay();

    // Check for duplicate by phone
    const existingContact = this.findContactByPhone(fields.PHONE?.[0]?.VALUE);
    if (existingContact && Math.random() > 0.8) { // 20% chance of duplicate error
      throw new Error('DUPLICATE_CONTACT: Contact with this phone already exists');
    }

    const id = (this.currentId++).toString();
    const contact = {
      ID: id,
      ...fields,
      CREATED_BY_ID: '1',
      DATE_CREATE: new Date().toISOString(),
      DATE_MODIFY: new Date().toISOString()
    };

    this.contacts.set(id, contact);

    return { ID: id };
  }

  async updateContact(id: string | number, fields: any) {
    await this.simulateDelay();

    const contactId = id.toString();
    if (!this.contacts.has(contactId)) {
      throw new Error(`Contact with ID ${contactId} not found`);
    }

    const contact = this.contacts.get(contactId);
    const updatedContact = {
      ...contact,
      ...fields,
      DATE_MODIFY: new Date().toISOString()
    };

    this.contacts.set(contactId, updatedContact);

    return { success: true };
  }

  async findContacts(filter: { phone?: string; email?: string; name?: string }) {
    await this.simulateDelay();

    let results = Array.from(this.contacts.values());

    if (filter.phone) {
      results = results.filter(contact => 
        contact.PHONE?.some((phone: any) => phone.VALUE === filter.phone)
      );
    }

    if (filter.email) {
      results = results.filter(contact =>
        contact.EMAIL?.some((email: any) => email.VALUE === filter.email)
      );
    }

    if (filter.name) {
      const nameLower = filter.name.toLowerCase();
      results = results.filter(contact =>
        contact.NAME?.toLowerCase().includes(nameLower) ||
        contact.LAST_NAME?.toLowerCase().includes(nameLower)
      );
    }

    return results;
  }

  async getContact(id: string | number) {
    await this.simulateDelay();

    const contactId = id.toString();
    if (!this.contacts.has(contactId)) {
      throw new Error(`Contact with ID ${contactId} not found`);
    }

    return this.contacts.get(contactId);
  }

  async createLead(fields: any) {
    await this.simulateDelay();

    const id = (this.currentId++).toString();
    const lead = {
      ID: id,
      ...fields,
      STATUS_ID: fields.STATUS_ID || 'NEW',
      SOURCE_ID: fields.SOURCE_ID || 'WHATSAPP',
      CREATED_BY_ID: '1',
      DATE_CREATE: new Date().toISOString(),
      DATE_MODIFY: new Date().toISOString()
    };

    this.leads.set(id, lead);

    return { ID: id };
  }

  async updateLead(id: string | number, fields: any) {
    await this.simulateDelay();

    const leadId = id.toString();
    if (!this.leads.has(leadId)) {
      throw new Error(`Lead with ID ${leadId} not found`);
    }

    const lead = this.leads.get(leadId);
    const updatedLead = {
      ...lead,
      ...fields,
      DATE_MODIFY: new Date().toISOString()
    };

    this.leads.set(leadId, updatedLead);

    return { success: true };
  }

  async createDeal(fields: any) {
    await this.simulateDelay();

    const id = (this.currentId++).toString();
    const deal = {
      ID: id,
      ...fields,
      STAGE_ID: fields.STAGE_ID || 'NEW',
      CREATED_BY_ID: '1',
      DATE_CREATE: new Date().toISOString(),
      DATE_MODIFY: new Date().toISOString()
    };

    this.deals.set(id, deal);

    return { ID: id };
  }

  async addActivity(fields: any) {
    await this.simulateDelay();

    const id = (this.currentId++).toString();
    const activity = {
      ID: id,
      ...fields,
      CREATED: new Date().toISOString(),
      AUTHOR_ID: '1',
      RESPONSIBLE_ID: fields.RESPONSIBLE_ID || '1'
    };

    this.activities.set(id, activity);

    return { ID: id };
  }

  async getActivities(filter: any) {
    await this.simulateDelay();

    let results = Array.from(this.activities.values());

    if (filter.OWNER_ID) {
      results = results.filter(activity => activity.OWNER_ID === filter.OWNER_ID);
    }

    if (filter.OWNER_TYPE_ID) {
      results = results.filter(activity => activity.OWNER_TYPE_ID === filter.OWNER_TYPE_ID);
    }

    return results;
  }

  async refreshAccessToken() {
    await this.simulateDelay();

    // Simulate token refresh failure occasionally
    if (Math.random() < 0.1) { // 10% chance of failure
      throw new Error('refresh_token_expired');
    }

    return {
      accessToken: 'new_access_token_' + Date.now(),
      refreshToken: 'new_refresh_token_' + Date.now(),
      expiresIn: 3600
    };
  }

  // Webhook simulation methods
  generateWebhookSignature(payload: string): string {
    // Mock signature generation
    return 'mock_signature_' + Buffer.from(payload).toString('base64').slice(0, 32);
  }

  verifyWebhookSignature(payload: string, signature: string): boolean {
    const expectedSignature = this.generateWebhookSignature(payload);
    return signature === expectedSignature;
  }

  simulateWebhookEvent(event: string, data: any) {
    const webhook = {
      event,
      data,
      timestamp: new Date().toISOString(),
      auth: {
        domain: this.config.domain,
        application_token: 'mock_app_token'
      }
    };

    this.webhooks.push(webhook);
    return webhook;
  }

  // Test helper methods
  private async simulateDelay(min: number = 50, max: number = 200) {
    const delay = Math.random() * (max - min) + min;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  private findContactByPhone(phone?: string) {
    if (!phone) return null;
    
    return Array.from(this.contacts.values()).find(contact =>
      contact.PHONE?.some((p: any) => p.VALUE === phone)
    );
  }

  // Simulate various error conditions
  simulateNetworkError() {
    throw new Error('Network timeout');
  }

  simulateRateLimitError() {
    const error: any = new Error('Query limit exceeded');
    error.response = {
      status: 429,
      data: {
        error: 'QUERY_LIMIT_EXCEEDED',
        error_description: 'Too many requests'
      }
    };
    throw error;
  }

  simulateAuthError() {
    const error: any = new Error('Access token expired');
    error.response = {
      status: 401,
      data: {
        error: 'expired_token',
        error_description: 'The access token provided has expired'
      }
    };
    throw error;
  }

  // Data access methods for testing
  getAllContacts() {
    return Array.from(this.contacts.values());
  }

  getAllLeads() {
    return Array.from(this.leads.values());
  }

  getAllDeals() {
    return Array.from(this.deals.values());
  }

  getAllActivities() {
    return Array.from(this.activities.values());
  }

  getWebhookHistory() {
    return [...this.webhooks];
  }

  // Reset all data (for test cleanup)
  reset() {
    this.contacts.clear();
    this.leads.clear();
    this.deals.clear();
    this.activities.clear();
    this.webhooks = [];
    this.currentId = 1000;
    this.initializeTestData();
  }

  // Simulate realistic CRM scenarios
  simulateLeadConversion(leadId: string, contactId?: string) {
    const lead = this.leads.get(leadId);
    if (!lead) throw new Error('Lead not found');

    // Convert lead to deal
    const dealId = this.currentId++;
    const deal = {
      ID: dealId.toString(),
      TITLE: lead.TITLE,
      CONTACT_ID: contactId || lead.CONTACT_ID,
      SOURCE_ID: lead.SOURCE_ID,
      OPPORTUNITY: lead.OPPORTUNITY || '0',
      STAGE_ID: 'PROPOSAL',
      CREATED_BY_ID: '1'
    };

    this.deals.set(dealId.toString(), deal);

    // Update lead status
    lead.STATUS_ID = 'CONVERTED';
    lead.DEAL_ID = dealId.toString();

    return { ID: dealId };
  }

  simulateContactMerge(primaryContactId: string, duplicateContactId: string) {
    const primaryContact = this.contacts.get(primaryContactId);
    const duplicateContact = this.contacts.get(duplicateContactId);

    if (!primaryContact || !duplicateContact) {
      throw new Error('One or both contacts not found');
    }

    // Merge phone numbers and emails
    const mergedContact = {
      ...primaryContact,
      PHONE: [...(primaryContact.PHONE || []), ...(duplicateContact.PHONE || [])],
      EMAIL: [...(primaryContact.EMAIL || []), ...(duplicateContact.EMAIL || [])]
    };

    this.contacts.set(primaryContactId, mergedContact);
    this.contacts.delete(duplicateContactId);

    return { success: true, mergedContactId: primaryContactId };
  }
}