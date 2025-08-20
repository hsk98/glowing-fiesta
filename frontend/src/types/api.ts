/**
 * TypeScript interfaces for API responses
 */

// Base API Response
export interface ApiResponse<T = any> {
  success?: boolean;
  message?: string;
  error?: string;
  code?: string;
  data?: T;
}

// User & Authentication
export interface User {
  id: string;
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  role: 'admin' | 'agent' | 'viewer';
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoginRequest {
  login: string; // email or username
  password: string;
}

export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
  firstName: string;
  lastName: string;
  role?: 'admin' | 'agent' | 'viewer';
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

export interface AuthResponse {
  message: string;
  user: User;
  tokens: AuthTokens;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

// Contact
export interface Contact {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  company: string | null;
  bitrix24ContactId: string | null;
  bitrix24LeadId: string | null;
  bitrix24SyncStatus: 'pending' | 'synced' | 'failed';
  lastSyncAt: string | null;
  metadata: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

// Conversation
export interface Conversation {
  id: string;
  contactId: string;
  contact?: Contact;
  whatsappInstanceId: string;
  whatsappChatId: string;
  status: 'active' | 'closed' | 'archived';
  messageCount: number;
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessage?: Message;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationsResponse {
  conversations: Conversation[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalConversations: number;
    limit: number;
  };
}

// Message
export interface Message {
  id: string;
  conversationId: string;
  contactId: string;
  contact?: Contact;
  whatsappMessageId: string;
  type: 'text' | 'image' | 'audio' | 'video' | 'document';
  content: string;
  direction: 'inbound' | 'outbound';
  status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
  sentByUserId: string | null;
  sentByUserName: string | null;
  readAt: string | null;
  deliveredAt: string | null;
  quotedMessageId: string | null;
  quotedMessage?: Message;
  mediaUrl: string | null;
  filename: string | null;
  bitrix24SyncStatus: 'pending' | 'synced' | 'failed';
  metadata: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface MessagesResponse {
  messages: Message[];
  conversation: {
    id: string;
    status: string;
    messageCount: number;
    unreadCount: number;
  };
  pagination: {
    currentPage: number;
    totalPages: number;
    totalMessages: number;
    limit: number;
  };
}

export interface SendMessageRequest {
  content: string;
  type?: 'text' | 'image' | 'audio' | 'video' | 'document';
  instanceId: string;
  mediaUrl?: string;
  filename?: string;
  quotedMessageId?: string;
}

// WhatsApp Instance
export interface WhatsAppInstance {
  id: string;
  instanceName: string;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  qrCode?: string;
  webhookUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInstanceRequest {
  instanceName: string;
  webhookUrl?: string;
  qrcode?: boolean;
}

export interface QRCodeResponse {
  instanceName: string;
  qrCode: string;
  status: string;
}

export interface InstanceStatusResponse {
  instanceName: string;
  status: {
    instance: {
      instanceName: string;
      status: string;
    };
    connection: {
      state: string;
      statusReason?: number;
    };
  };
}

// Bitrix24
export interface Bitrix24Status {
  connected: boolean;
  portalUrl: string;
  status: 'connected' | 'disconnected' | 'error';
  error: string | null;
  lastChecked: string;
}

export interface Bitrix24Connection {
  portalUrl: string;
  clientId: string;
  clientSecret: string;
  authorizationCode?: string;
}

export interface Bitrix24Contact {
  id: string;
  name: string;
  lastName?: string;
  phone: string;
  email?: string;
  company?: string;
}

export interface Bitrix24Lead {
  id: string;
  title: string;
  contactId?: string;
  status: string;
  source?: string;
  createdAt: string;
}

export interface CreateLeadRequest {
  title: string;
  phone: string;
  name?: string;
  email?: string;
  company?: string;
  source?: string;
  comments?: string;
}

// Health Check
export interface HealthStatus {
  status: 'healthy' | 'unhealthy';
  timestamp: string;
  version: string;
  environment: string;
  components: {
    database: string;
    orchestrator: string;
    [key: string]: string;
  };
}

// Statistics
export interface Statistics {
  orchestrator: {
    status: string;
    uptime: number;
    version: string;
  };
  metrics: {
    messagesQueued: number;
    messagesProcessed: number;
    contactsCreated: number;
    conversationsActive: number;
    bitrix24: {
      totalSynced: number;
      successfulSyncs: number;
      failedSyncs: number;
      lastSyncTime: string | null;
      contactsCreated: number;
      leadsCreated: number;
    };
  };
  queues: Record<string, {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
  }>;
}

// Webhook
export interface WebhookEvent {
  event: string;
  instanceName?: string;
  data: Record<string, any>;
  timestamp: string;
}

// Search
export interface SearchRequest {
  query: string;
  page?: number;
  limit?: number;
  dateFrom?: string;
  dateTo?: string;
}

export interface SearchResult {
  message: {
    id: string;
    content: string;
    type: string;
    direction: string;
    createdAt: string;
  };
  conversation: Conversation;
}

export interface SearchResponse {
  results: SearchResult[];
  searchQuery: string;
  pagination: {
    currentPage: number;
    totalPages: number;
    totalResults: number;
    limit: number;
  };
}

// Socket Events
export interface SocketEvents {
  // Incoming events
  'whatsapp:messageReceived': (data: {
    message: Message;
    conversation: Conversation;
  }) => void;
  
  'whatsapp:messageStatusUpdate': (data: {
    messageId: string;
    status: Message['status'];
    timestamp: string;
  }) => void;
  
  'whatsapp:connectionUpdate': (data: {
    instanceName: string;
    status: string;
    online: boolean;
  }) => void;
  
  'whatsapp:qrCodeUpdate': (data: {
    instanceName: string;
    qrCode: string;
  }) => void;
  
  'bitrix24:syncComplete': (data: {
    contactId: string;
    success: boolean;
    error?: string;
  }) => void;
  
  // Outgoing events
  'join': (data: { userId: string }) => void;
  'leave': (data: { userId: string }) => void;
}

// Error Types
export interface ApiError {
  error: string;
  code: string;
  details?: any[];
  timestamp?: string;
}

// Pagination
export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

// Filter Types
export interface ConversationFilters extends PaginationParams {
  status?: 'active' | 'closed' | 'archived';
  search?: string;
  instanceId?: string;
}

export interface MessageFilters extends PaginationParams {
  before?: string;
  after?: string;
  type?: Message['type'];
  direction?: Message['direction'];
}

// Setup Wizard
export interface SetupStep {
  id: number;
  title: string;
  description: string;
  completed: boolean;
  current: boolean;
}

export interface SetupProgress {
  currentStep: number;
  totalSteps: number;
  steps: SetupStep[];
  bitrix24Connected: boolean;
  whatsappConnected: boolean;
  testMessageSent: boolean;
}