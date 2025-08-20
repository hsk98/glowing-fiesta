# API Documentation

## Authentication

All API endpoints except authentication routes require a valid JWT token in the Authorization header:

```
Authorization: Bearer <jwt_token>
```

### POST /api/auth/login

Login with email and password.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "role": "user"
  }
}
```

### POST /api/auth/register

Register a new user account.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123",
  "firstName": "John",
  "lastName": "Doe"
}
```

### POST /api/auth/refresh

Refresh JWT token.

**Response:**
```json
{
  "token": "new_jwt_token"
}
```

## WhatsApp API

### POST /api/whatsapp/send

Send a WhatsApp message.

**Request Body:**
```json
{
  "to": "+1234567890",
  "type": "text",
  "text": {
    "body": "Hello from WhatsApp!"
  }
}
```

**Response:**
```json
{
  "messageId": "wamid.xxx",
  "status": "sent"
}
```

### GET /api/whatsapp/messages

Get WhatsApp message history.

**Query Parameters:**
- `page`: Page number (default: 1)
- `limit`: Items per page (default: 20)
- `from`: Filter by sender phone number
- `to`: Filter by recipient phone number
- `startDate`: Filter messages from date (ISO 8601)
- `endDate`: Filter messages to date (ISO 8601)

**Response:**
```json
{
  "messages": [
    {
      "id": "uuid",
      "messageId": "wamid.xxx",
      "from": "+1234567890",
      "to": "+0987654321",
      "type": "text",
      "content": "Hello!",
      "status": "delivered",
      "timestamp": "2024-01-01T00:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "pages": 5
  }
}
```

### POST /api/webhooks/whatsapp

WhatsApp webhook endpoint for receiving messages and status updates.

**Headers:**
- `X-Hub-Signature-256`: Webhook signature for verification

**Request Body:**
```json
{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "id": "business_account_id",
      "changes": [
        {
          "value": {
            "messaging_product": "whatsapp",
            "metadata": {
              "display_phone_number": "+1234567890",
              "phone_number_id": "phone_id"
            },
            "messages": [
              {
                "from": "+1234567890",
                "id": "wamid.xxx",
                "timestamp": "1234567890",
                "text": {
                  "body": "Hello!"
                },
                "type": "text"
              }
            ]
          },
          "field": "messages"
        }
      ]
    }
  ]
}
```

## Bitrix24 API

### GET /api/bitrix/leads

Get leads from Bitrix24.

**Query Parameters:**
- `page`: Page number (default: 1)
- `limit`: Items per page (default: 20)
- `filter`: JSON filter object
- `select`: Fields to select

**Response:**
```json
{
  "leads": [
    {
      "id": "123",
      "title": "New Lead",
      "name": "John",
      "lastName": "Doe",
      "phone": "+1234567890",
      "email": "john@example.com",
      "source": "WhatsApp",
      "status": "NEW",
      "dateCreate": "2024-01-01T00:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 50,
    "pages": 3
  }
}
```

### POST /api/bitrix/leads

Create a new lead in Bitrix24.

**Request Body:**
```json
{
  "title": "WhatsApp Lead",
  "name": "John",
  "lastName": "Doe",
  "phone": "+1234567890",
  "email": "john@example.com",
  "source": "WhatsApp",
  "comments": "Contacted via WhatsApp"
}
```

**Response:**
```json
{
  "id": "123",
  "success": true
}
```

### GET /api/bitrix/deals

Get deals from Bitrix24.

### POST /api/bitrix/deals

Create a new deal in Bitrix24.

### GET /api/bitrix/contacts

Get contacts from Bitrix24.

### POST /api/bitrix/contacts

Create a new contact in Bitrix24.

### POST /api/webhooks/bitrix24

Bitrix24 webhook endpoint for receiving entity updates.

## Integration API

### GET /api/integrations/mappings

Get integration mappings between WhatsApp messages and Bitrix24 entities.

**Response:**
```json
{
  "mappings": [
    {
      "id": "uuid",
      "whatsappMessageId": "uuid",
      "bitrixEntityId": "uuid",
      "mappingType": "auto",
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

### POST /api/integrations/mappings

Create a new integration mapping.

### GET /api/integrations/rules

Get automation rules.

### POST /api/integrations/rules

Create a new automation rule.

### PUT /api/integrations/rules/:id

Update an automation rule.

### DELETE /api/integrations/rules/:id

Delete an automation rule.

## Configuration API

### GET /api/config/whatsapp

Get WhatsApp configuration for the current user.

### PUT /api/config/whatsapp

Update WhatsApp configuration.

**Request Body:**
```json
{
  "phoneNumber": "+1234567890",
  "accessToken": "your_access_token",
  "businessAccountId": "business_account_id",
  "webhookUrl": "https://yourapp.com/api/webhooks/whatsapp",
  "verifyToken": "verify_token"
}
```

### GET /api/config/bitrix24

Get Bitrix24 configuration for the current user.

### PUT /api/config/bitrix24

Update Bitrix24 configuration.

**Request Body:**
```json
{
  "domain": "yourcompany.bitrix24.com",
  "clientId": "client_id",
  "clientSecret": "client_secret",
  "webhookUrl": "https://yourapp.com/api/webhooks/bitrix24"
}
```

## Error Responses

All API endpoints return standardized error responses:

```json
{
  "error": "Error message",
  "code": "ERROR_CODE",
  "details": {
    "field": "validation error details"
  }
}
```

### HTTP Status Codes

- `200` - Success
- `201` - Created
- `400` - Bad Request
- `401` - Unauthorized
- `403` - Forbidden
- `404` - Not Found
- `422` - Validation Error
- `429` - Rate Limited
- `500` - Internal Server Error

### Rate Limiting

API requests are limited to 100 requests per 15-minute window per IP address. Rate limit headers are included in responses:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 99
X-RateLimit-Reset: 1640995200
```