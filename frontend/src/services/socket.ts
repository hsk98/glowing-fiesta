/**
 * Socket.io Client Service
 * Handles real-time communication with the backend
 */

import { io, Socket } from 'socket.io-client';
import type { SocketEvents, Message, Conversation } from '@/types/api';

class SocketClient {
  private socket: Socket | null = null;
  private isConnected = false;
  private listeners: Map<string, Function[]> = new Map();
  private currentConversationId: string | null = null;
  private typingTimeout: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;

  connect(token: string) {
    if (this.socket?.connected) {
      return;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000';
    
    this.socket = io(socketUrl, {
      auth: {
        token
      },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: this.maxReconnectAttempts,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
      transports: ['websocket', 'polling']
    });

    this.setupEventHandlers();
  }

  private setupEventHandlers() {
    if (!this.socket) return;

    // Connection events
    this.socket.on('connect', () => {
      console.log('Socket connected:', this.socket?.id);
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.emit('socketConnected', { socketId: this.socket?.id });
    });

    this.socket.on('disconnect', (reason) => {
      console.log('Socket disconnected:', reason);
      this.isConnected = false;
      this.emit('socketDisconnected', { reason });
    });

    this.socket.on('connect_error', (error) => {
      console.error('Socket connection error:', error);
      this.reconnectAttempts++;
      this.emit('socketError', { error: error.message, attempts: this.reconnectAttempts });
    });

    this.socket.on('reconnect', (attemptNumber) => {
      console.log('Socket reconnected after', attemptNumber, 'attempts');
      this.reconnectAttempts = 0;
      this.emit('socketReconnected', { attempts: attemptNumber });
    });

    // Authentication events
    this.socket.on('error', (error) => {
      console.error('Socket error:', error);
      this.emit('authError', { error });
    });

    // Real-time message events
    this.socket.on('message:new', (data: Message) => {
      console.log('New message received:', data);
      this.emit('messageReceived', data);
    });

    this.socket.on('message:sent', (data: {
      tempId?: string;
      messageId: string;
      timestamp: string;
    }) => {
      console.log('Message sent confirmation:', data);
      this.emit('messageSent', data);
    });

    this.socket.on('message:status', (data: {
      messageId: string;
      status: string;
      timestamp: string;
    }) => {
      console.log('Message status updated:', data);
      this.emit('messageStatusUpdate', data);
    });

    // Connection status events
    this.socket.on('connection:status', (data: {
      whatsapp: Array<{
        id: string;
        name: string;
        status: string;
        lastSeen: string;
      }>;
      bitrix24: Array<{
        id: string;
        domain: string;
        status: string;
        lastSync: string;
      }>;
    }) => {
      console.log('Connection status received:', data);
      this.emit('connectionStatus', data);
    });

    this.socket.on('connection:status:change', (data: {
      service: string;
      status: string;
      timestamp: string;
    }) => {
      console.log('Connection status changed:', data);
      this.emit('connectionStatusChange', data);
    });

    // Typing indicators
    this.socket.on('typing:start', (data: {
      conversationId: string;
      userId: string;
      timestamp: string;
    }) => {
      console.log('User started typing:', data);
      this.emit('typingStart', data);
    });

    this.socket.on('typing:stop', (data: {
      conversationId: string;
      userId: string;
      timestamp: string;
    }) => {
      console.log('User stopped typing:', data);
      this.emit('typingStop', data);
    });

    // User presence
    this.socket.on('user:online', (data: { 
      userId: string; 
      timestamp: string; 
    }) => {
      this.emit('userOnline', data);
    });

    this.socket.on('user:offline', (data: { 
      userId: string; 
      timestamp: string; 
    }) => {
      this.emit('userOffline', data);
    });

    // Conversation events
    this.socket.on('conversation:joined', (data: { conversationId: string }) => {
      console.log('Joined conversation:', data);
      this.currentConversationId = data.conversationId;
      this.emit('conversationJoined', data);
    });

    this.socket.on('conversation:left', (data: { conversationId: string }) => {
      console.log('Left conversation:', data);
      if (this.currentConversationId === data.conversationId) {
        this.currentConversationId = null;
      }
      this.emit('conversationLeft', data);
    });

    // Workspace events
    this.socket.on('workspace:switched', (data: { workspaceId: string }) => {
      console.log('Workspace switched:', data);
      this.emit('workspaceSwitched', data);
    });

    // Ping/Pong for connection health
    this.socket.on('pong', (data: { timestamp: number }) => {
      const latency = Date.now() - data.timestamp;
      this.emit('pong', { latency });
    });
  }

  disconnect() {
    // Clear typing timeout
    if (this.typingTimeout) {
      clearTimeout(this.typingTimeout);
      this.typingTimeout = null;
    }

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.isConnected = false;
    }
    this.listeners.clear();
    this.currentConversationId = null;
  }

  // Event emission
  private emit(event: string, data?: any) {
    const eventListeners = this.listeners.get(event) || [];
    eventListeners.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        console.error(`Error in socket event listener for ${event}:`, error);
      }
    });
  }

  // Event subscription
  on(event: string, listener: Function) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);

    // Return unsubscribe function
    return () => {
      const eventListeners = this.listeners.get(event);
      if (eventListeners) {
        const index = eventListeners.indexOf(listener);
        if (index > -1) {
          eventListeners.splice(index, 1);
        }
      }
    };
  }

  // Remove all listeners for an event
  off(event: string) {
    this.listeners.delete(event);
  }

  // Conversation management
  joinConversation(conversationId: string) {
    if (this.socket && conversationId) {
      this.socket.emit('conversation:join', { conversationId });
    }
  }

  leaveConversation(conversationId: string) {
    if (this.socket && conversationId) {
      this.socket.emit('conversation:leave', { conversationId });
    }
  }

  // Message sending
  sendMessage(data: {
    conversationId: string;
    content: string;
    type?: string;
    metadata?: any;
    tempId?: string;
  }) {
    if (this.socket) {
      this.socket.emit('message:send', data);
    }
  }

  // Typing indicators
  startTyping(conversationId: string) {
    if (this.socket && conversationId) {
      this.socket.emit('typing:start', { conversationId });
      
      // Auto-stop typing after 3 seconds
      if (this.typingTimeout) {
        clearTimeout(this.typingTimeout);
      }
      this.typingTimeout = setTimeout(() => {
        this.stopTyping(conversationId);
      }, 3000);
    }
  }

  stopTyping(conversationId: string) {
    if (this.socket && conversationId) {
      this.socket.emit('typing:stop', { conversationId });
      
      if (this.typingTimeout) {
        clearTimeout(this.typingTimeout);
        this.typingTimeout = null;
      }
    }
  }

  // Connection status
  requestConnectionStatus() {
    if (this.socket) {
      this.socket.emit('connection:status:request');
    }
  }

  // Workspace management
  switchWorkspace(workspaceId: string) {
    if (this.socket) {
      this.socket.emit('workspace:switch', { workspaceId });
    }
  }

  // Connection health
  ping() {
    if (this.socket) {
      this.socket.emit('ping');
    }
  }

  // Status getters
  getConnectionStatus() {
    return {
      isConnected: this.isConnected,
      socketId: this.socket?.id || null,
      currentConversation: this.currentConversationId,
      reconnectAttempts: this.reconnectAttempts
    };
  }

  isSocketConnected() {
    return this.isConnected && this.socket?.connected;
  }

  getCurrentConversation() {
    return this.currentConversationId;
  }

  // Token refresh
  updateToken(token: string) {
    if (this.socket) {
      this.socket.auth = { token };
      // If connected, reconnect with new token
      if (this.isConnected) {
        this.socket.disconnect();
        this.socket.connect();
      }
    }
  }
}

// Create singleton instance
export const socketClient = new SocketClient();

// Hook for using socket in React components
export function useSocket() {
  return socketClient;
}

export default socketClient;