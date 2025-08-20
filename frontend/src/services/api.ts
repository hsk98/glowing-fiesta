/**
 * API Client Service
 * Handles all HTTP requests to the backend API
 */

import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import toast from 'react-hot-toast';
import type {
  ApiResponse,
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  RefreshTokenRequest,
  User,
  Conversation,
  ConversationsResponse,
  Message,
  MessagesResponse,
  SendMessageRequest,
  WhatsAppInstance,
  CreateInstanceRequest,
  QRCodeResponse,
  InstanceStatusResponse,
  Bitrix24Status,
  Bitrix24Connection,
  CreateLeadRequest,
  HealthStatus,
  Statistics,
  SearchRequest,
  SearchResponse
} from '@/types/api';

class ApiClient {
  private client: AxiosInstance;
  private authToken: string | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000',
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json'
      }
    });

    this.setupInterceptors();
    this.loadTokenFromStorage();
  }

  private setupInterceptors() {
    // Request interceptor to add auth token
    this.client.interceptors.request.use(
      (config) => {
        if (this.authToken) {
          config.headers.Authorization = `Bearer ${this.authToken}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor to handle errors
    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        // Handle 401 errors (unauthorized)
        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;

          try {
            // Try to refresh token
            await this.refreshToken();
            return this.client(originalRequest);
          } catch (refreshError) {
            // Refresh failed, redirect to login
            this.clearAuth();
            window.location.href = '/login';
            return Promise.reject(refreshError);
          }
        }

        // Handle other errors
        const errorMessage = error.response?.data?.error || error.message || 'An error occurred';
        
        // Don't show toast for specific endpoints
        const silentEndpoints = ['/auth/me', '/health'];
        const shouldShowToast = !silentEndpoints.some(endpoint => 
          originalRequest.url?.includes(endpoint)
        );

        if (shouldShowToast) {
          toast.error(errorMessage);
        }

        return Promise.reject(error);
      }
    );
  }

  private loadTokenFromStorage() {
    const token = localStorage.getItem('accessToken');
    if (token) {
      this.authToken = token;
    }
  }

  private saveTokenToStorage(token: string) {
    this.authToken = token;
    localStorage.setItem('accessToken', token);
  }

  private clearAuth() {
    this.authToken = null;
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
  }

  // Authentication endpoints
  async login(data: LoginRequest): Promise<AuthResponse> {
    const response = await this.client.post<AuthResponse>('/api/auth/login', data);
    const { tokens } = response.data;
    
    this.saveTokenToStorage(tokens.accessToken);
    localStorage.setItem('refreshToken', tokens.refreshToken);
    
    return response.data;
  }

  async register(data: RegisterRequest): Promise<AuthResponse> {
    const response = await this.client.post<AuthResponse>('/api/auth/register', data);
    const { tokens } = response.data;
    
    this.saveTokenToStorage(tokens.accessToken);
    localStorage.setItem('refreshToken', tokens.refreshToken);
    
    return response.data;
  }

  async refreshToken(): Promise<void> {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await this.client.post<{ tokens: { accessToken: string; refreshToken: string } }>(
      '/api/auth/refresh',
      { refreshToken }
    );

    const { tokens } = response.data;
    this.saveTokenToStorage(tokens.accessToken);
    localStorage.setItem('refreshToken', tokens.refreshToken);
    
    // Update Socket.io connection with new token
    const { socketClient } = await import('./socket');
    if (socketClient.isSocketConnected()) {
      socketClient.updateToken(tokens.accessToken);
    }
  }

  async logout(): Promise<void> {
    try {
      await this.client.post('/api/auth/logout');
    } finally {
      this.clearAuth();
    }
  }

  async getCurrentUser(): Promise<User> {
    const response = await this.client.get<{ user: User }>('/api/auth/me');
    return response.data.user;
  }

  // Conversation endpoints
  async getConversations(params?: {
    page?: number;
    limit?: number;
    status?: string;
    search?: string;
    instanceId?: string;
  }): Promise<ConversationsResponse> {
    const response = await this.client.get<ConversationsResponse>('/api/conversations', { params });
    return response.data;
  }

  async getConversation(id: string): Promise<{ conversation: Conversation }> {
    const response = await this.client.get<{ conversation: Conversation }>(`/api/conversations/${id}`);
    return response.data;
  }

  async getConversationMessages(
    conversationId: string,
    params?: {
      page?: number;
      limit?: number;
      before?: string;
      after?: string;
      type?: string;
      direction?: string;
    }
  ): Promise<MessagesResponse> {
    const response = await this.client.get<MessagesResponse>(
      `/api/conversations/${conversationId}/messages`,
      { params }
    );
    return response.data;
  }

  async sendMessage(conversationId: string, data: SendMessageRequest): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>(
      `/api/conversations/${conversationId}/messages`,
      data
    );
    return response.data;
  }

  async updateConversationStatus(
    conversationId: string,
    status: 'active' | 'closed' | 'archived'
  ): Promise<ApiResponse> {
    const response = await this.client.patch<ApiResponse>(
      `/api/conversations/${conversationId}/status`,
      { status }
    );
    return response.data;
  }

  async searchConversations(data: SearchRequest): Promise<SearchResponse> {
    const response = await this.client.post<SearchResponse>('/api/conversations/search', data);
    return response.data;
  }

  // WhatsApp endpoints
  async getWhatsAppInstances(): Promise<{ instances: WhatsAppInstance[] }> {
    const response = await this.client.get<{ instances: WhatsAppInstance[] }>('/api/whatsapp/instances');
    return response.data;
  }

  async createWhatsAppInstance(data: CreateInstanceRequest): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>('/api/whatsapp/instances', data);
    return response.data;
  }

  async getInstanceStatus(instanceName: string): Promise<InstanceStatusResponse> {
    const response = await this.client.get<InstanceStatusResponse>(
      `/api/whatsapp/instances/${instanceName}/status`
    );
    return response.data;
  }

  async getQRCode(instanceName: string): Promise<QRCodeResponse> {
    const response = await this.client.get<QRCodeResponse>(
      `/api/whatsapp/instances/${instanceName}/qr`
    );
    return response.data;
  }

  async connectInstance(instanceName: string): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>(
      `/api/whatsapp/instances/${instanceName}/connect`
    );
    return response.data;
  }

  async deleteInstance(instanceName: string): Promise<ApiResponse> {
    const response = await this.client.delete<ApiResponse>(
      `/api/whatsapp/instances/${instanceName}`
    );
    return response.data;
  }

  async restartInstance(instanceName: string): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>(
      `/api/whatsapp/instances/${instanceName}/restart`
    );
    return response.data;
  }

  // Bitrix24 endpoints
  async getBitrix24Status(): Promise<Bitrix24Status> {
    const response = await this.client.get<Bitrix24Status>('/api/bitrix24/status');
    return response.data;
  }

  async connectToBitrix24(data: Bitrix24Connection): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>('/api/bitrix24/connect', data);
    return response.data;
  }

  async refreshBitrix24Token(): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>('/api/bitrix24/refresh');
    return response.data;
  }

  async testBitrix24Connection(): Promise<ApiResponse> {
    const response = await this.client.get<ApiResponse>('/api/bitrix24/test');
    return response.data;
  }

  async searchBitrix24Contacts(params: {
    phone?: string;
    email?: string;
    name?: string;
    limit?: number;
  }): Promise<ApiResponse> {
    const response = await this.client.get<ApiResponse>('/api/bitrix24/contacts/search', { params });
    return response.data;
  }

  async createBitrix24Contact(data: {
    phone: string;
    name?: string;
    email?: string;
    company?: string;
  }): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>('/api/bitrix24/contacts', data);
    return response.data;
  }

  async createBitrix24Lead(data: CreateLeadRequest): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>('/api/bitrix24/leads', data);
    return response.data;
  }

  async addTimelineComment(leadId: string, comment: string): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>(
      `/api/bitrix24/leads/${leadId}/timeline`,
      { comment }
    );
    return response.data;
  }

  async getBitrix24SyncStats(): Promise<ApiResponse> {
    const response = await this.client.get<ApiResponse>('/api/bitrix24/sync/stats');
    return response.data;
  }

  async triggerManualSync(contactId: string): Promise<ApiResponse> {
    const response = await this.client.post<ApiResponse>('/api/bitrix24/sync/trigger', { contactId });
    return response.data;
  }

  // System endpoints
  async getHealth(): Promise<HealthStatus> {
    const response = await this.client.get<HealthStatus>('/health');
    return response.data;
  }

  async getStatistics(): Promise<Statistics> {
    const response = await this.client.get<Statistics>('/api/stats');
    return response.data;
  }

  // Utility methods
  isAuthenticated(): boolean {
    return !!this.authToken;
  }

  getAuthToken(): string | null {
    return this.authToken;
  }
}

// Create singleton instance
export const apiClient = new ApiClient();
export default apiClient;