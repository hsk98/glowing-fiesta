import { Bitrix24Client } from '../bitrix24Client';
import axios from 'axios';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Bitrix24Client', () => {
  let client: Bitrix24Client;
  const mockConfig = {
    domain: 'test.bitrix24.com',
    clientId: 'test_client_id',
    clientSecret: 'test_client_secret',
    accessToken: 'test_access_token',
    refreshToken: 'test_refresh_token'
  };

  beforeEach(() => {
    jest.clearAllMocks();
    client = new Bitrix24Client(mockConfig);
  });

  describe('constructor', () => {
    it('should initialize with correct configuration', () => {
      expect(client.domain).toBe(mockConfig.domain);
      expect(client.accessToken).toBe(mockConfig.accessToken);
    });

    it('should throw error for invalid domain', () => {
      expect(() => {
        new Bitrix24Client({ ...mockConfig, domain: '' });
      }).toThrow('Domain is required');
    });
  });

  describe('refreshAccessToken', () => {
    it('should refresh access token successfully', async () => {
      const mockResponse = {
        data: {
          access_token: 'new_access_token',
          refresh_token: 'new_refresh_token',
          expires_in: 3600
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.refreshAccessToken();

      expect(result).toEqual({
        accessToken: 'new_access_token',
        refreshToken: 'new_refresh_token',
        expiresIn: 3600
      });

      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://test.bitrix24.com/oauth/token/',
        expect.objectContaining({
          grant_type: 'refresh_token',
          client_id: mockConfig.clientId,
          client_secret: mockConfig.clientSecret,
          refresh_token: mockConfig.refreshToken
        })
      );
    });

    it('should handle refresh token error', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('Invalid refresh token'));

      await expect(client.refreshAccessToken()).rejects.toThrow('Invalid refresh token');
    });
  });

  describe('createContact', () => {
    const mockContactData = {
      NAME: 'John Doe',
      PHONE: [{ VALUE: '+1234567890', VALUE_TYPE: 'MOBILE' }],
      EMAIL: [{ VALUE: 'john@example.com', VALUE_TYPE: 'WORK' }]
    };

    it('should create contact successfully', async () => {
      const mockResponse = {
        data: {
          result: 123,
          time: { start: 1640995200, finish: 1640995201 }
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.createContact(mockContactData);

      expect(result).toEqual({ ID: 123 });
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://test.bitrix24.com/rest/crm.contact.add.json',
        {
          fields: mockContactData,
          params: { REGISTER_SONET_EVENT: 'Y' }
        },
        expect.objectContaining({
          headers: {
            'Authorization': 'Bearer test_access_token',
            'Content-Type': 'application/json'
          }
        })
      );
    });

    it('should handle duplicate contact error', async () => {
      const mockError = {
        response: {
          data: {
            error: 'DUPLICATE_CONTACT',
            error_description: 'Contact already exists'
          }
        }
      };

      mockedAxios.post.mockRejectedValueOnce(mockError);

      await expect(client.createContact(mockContactData)).rejects.toThrow('Contact already exists');
    });

    it('should auto-refresh token on 401 error', async () => {
      const mockRefreshResponse = {
        data: {
          access_token: 'new_token',
          refresh_token: 'new_refresh_token',
          expires_in: 3600
        }
      };

      const mockSuccessResponse = {
        data: {
          result: 123,
          time: { start: 1640995200, finish: 1640995201 }
        }
      };

      // First call fails with 401
      mockedAxios.post.mockRejectedValueOnce({
        response: { status: 401, data: { error: 'expired_token' } }
      });

      // Refresh token call succeeds
      mockedAxios.post.mockResolvedValueOnce(mockRefreshResponse);

      // Retry call succeeds
      mockedAxios.post.mockResolvedValueOnce(mockSuccessResponse);

      const result = await client.createContact(mockContactData);

      expect(result).toEqual({ ID: 123 });
      expect(mockedAxios.post).toHaveBeenCalledTimes(3); // original + refresh + retry
    });
  });

  describe('updateContact', () => {
    it('should update contact successfully', async () => {
      const contactId = 123;
      const updateData = { NAME: 'Jane Doe Updated' };
      
      const mockResponse = {
        data: {
          result: true,
          time: { start: 1640995200, finish: 1640995201 }
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.updateContact(contactId, updateData);

      expect(result).toEqual({ success: true });
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://test.bitrix24.com/rest/crm.contact.update.json',
        {
          id: contactId,
          fields: updateData
        },
        expect.any(Object)
      );
    });
  });

  describe('findContacts', () => {
    it('should find contacts by phone number', async () => {
      const phoneNumber = '+1234567890';
      const mockResponse = {
        data: {
          result: [
            {
              ID: '123',
              NAME: 'John Doe',
              PHONE: [{ VALUE: phoneNumber, VALUE_TYPE: 'MOBILE' }]
            }
          ],
          total: 1
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.findContacts({ phone: phoneNumber });

      expect(result).toEqual([{
        ID: '123',
        NAME: 'John Doe',
        PHONE: [{ VALUE: phoneNumber, VALUE_TYPE: 'MOBILE' }]
      }]);

      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://test.bitrix24.com/rest/crm.contact.list.json',
        {
          filter: { PHONE: phoneNumber },
          select: ['ID', 'NAME', 'PHONE', 'EMAIL', 'ASSIGNED_BY_ID']
        },
        expect.any(Object)
      );
    });

    it('should return empty array when no contacts found', async () => {
      const mockResponse = {
        data: {
          result: [],
          total: 0
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.findContacts({ email: 'nonexistent@example.com' });

      expect(result).toEqual([]);
    });
  });

  describe('createLead', () => {
    it('should create lead successfully', async () => {
      const leadData = {
        TITLE: 'WhatsApp Lead',
        SOURCE_ID: 'WHATSAPP',
        PHONE: [{ VALUE: '+1234567890', VALUE_TYPE: 'MOBILE' }]
      };

      const mockResponse = {
        data: {
          result: 456,
          time: { start: 1640995200, finish: 1640995201 }
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.createLead(leadData);

      expect(result).toEqual({ ID: 456 });
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://test.bitrix24.com/rest/crm.lead.add.json',
        { fields: leadData },
        expect.any(Object)
      );
    });
  });

  describe('createDeal', () => {
    it('should create deal successfully', async () => {
      const dealData = {
        TITLE: 'WhatsApp Deal',
        CONTACT_ID: 123,
        OPPORTUNITY: 5000,
        CURRENCY_ID: 'USD'
      };

      const mockResponse = {
        data: {
          result: 789,
          time: { start: 1640995200, finish: 1640995201 }
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const result = await client.createDeal(dealData);

      expect(result).toEqual({ ID: 789 });
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://test.bitrix24.com/rest/crm.deal.add.json',
        { fields: dealData },
        expect.any(Object)
      );
    });
  });

  describe('error handling', () => {
    it('should handle network errors', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('Network Error'));

      await expect(client.createContact({ NAME: 'Test' })).rejects.toThrow('Network Error');
    });

    it('should handle API rate limit errors', async () => {
      const mockError = {
        response: {
          status: 429,
          data: {
            error: 'QUERY_LIMIT_EXCEEDED',
            error_description: 'Query limit exceeded'
          }
        }
      };

      mockedAxios.post.mockRejectedValueOnce(mockError);

      await expect(client.createContact({ NAME: 'Test' })).rejects.toThrow('Query limit exceeded');
    });

    it('should handle invalid response format', async () => {
      const mockResponse = {
        data: {
          error: 'INVALID_REQUEST',
          error_description: 'Invalid request format'
        }
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      await expect(client.createContact({ NAME: 'Test' })).rejects.toThrow('Invalid request format');
    });
  });

  describe('webhook verification', () => {
    it('should verify webhook signature correctly', () => {
      const payload = JSON.stringify({ event: 'ONCRMCONTACTADD' });
      const signature = client.generateWebhookSignature(payload);
      
      expect(client.verifyWebhookSignature(payload, signature)).toBe(true);
    });

    it('should reject invalid webhook signature', () => {
      const payload = JSON.stringify({ event: 'ONCRMCONTACTADD' });
      const invalidSignature = 'invalid_signature';
      
      expect(client.verifyWebhookSignature(payload, invalidSignature)).toBe(false);
    });
  });
});