/**
 * Socket Connection Hook
 * Manages Socket.io connection state, error handling, and reconnection logic
 */

import { useState, useEffect, useCallback } from 'react';
import { socketClient } from '@/services/socket';
import { useAuth } from '@/contexts/AuthContext';
import toast from 'react-hot-toast';

interface SocketConnectionState {
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  reconnectAttempts: number;
  latency: number | null;
}

interface SocketConnectionActions {
  connect: () => void;
  disconnect: () => void;
  retry: () => void;
  ping: () => void;
}

export function useSocketConnection(): [SocketConnectionState, SocketConnectionActions] {
  const { user, isAuthenticated } = useAuth();
  
  const [state, setState] = useState<SocketConnectionState>({
    isConnected: false,
    isConnecting: false,
    error: null,
    reconnectAttempts: 0,
    latency: null
  });

  // Connection management
  const connect = useCallback(() => {
    if (!isAuthenticated) {
      setState(prev => ({
        ...prev,
        error: 'User not authenticated',
        isConnecting: false
      }));
      return;
    }

    const token = localStorage.getItem('auth_token');
    if (!token) {
      setState(prev => ({
        ...prev,
        error: 'No authentication token found',
        isConnecting: false
      }));
      return;
    }

    setState(prev => ({
      ...prev,
      isConnecting: true,
      error: null
    }));

    socketClient.connect(token);
  }, [isAuthenticated]);

  const disconnect = useCallback(() => {
    socketClient.disconnect();
    setState(prev => ({
      ...prev,
      isConnected: false,
      isConnecting: false,
      error: null,
      reconnectAttempts: 0
    }));
  }, []);

  const retry = useCallback(() => {
    disconnect();
    setTimeout(connect, 1000);
  }, [connect, disconnect]);

  const ping = useCallback(() => {
    if (state.isConnected) {
      socketClient.ping();
    }
  }, [state.isConnected]);

  // Auto-connect when authenticated
  useEffect(() => {
    if (isAuthenticated && user && !state.isConnected && !state.isConnecting) {
      connect();
    }
  }, [isAuthenticated, user, state.isConnected, state.isConnecting, connect]);

  // Socket event listeners
  useEffect(() => {
    const unsubscribeConnected = socketClient.on('socketConnected', (data) => {
      setState(prev => ({
        ...prev,
        isConnected: true,
        isConnecting: false,
        error: null,
        reconnectAttempts: 0
      }));
    });

    const unsubscribeDisconnected = socketClient.on('socketDisconnected', (data) => {
      setState(prev => ({
        ...prev,
        isConnected: false,
        isConnecting: false,
        latency: null
      }));
    });

    const unsubscribeError = socketClient.on('socketError', (data) => {
      setState(prev => ({
        ...prev,
        error: data.error,
        reconnectAttempts: data.attempts,
        isConnecting: data.attempts < 10 // Still connecting if under max attempts
      }));

      // Show error toast for critical errors
      if (data.attempts >= 5) {
        toast.error(`Connection failed: ${data.error}`, {
          duration: 5000,
          id: 'socket-error' // Prevent duplicate toasts
        });
      }
    });

    const unsubscribeReconnected = socketClient.on('socketReconnected', (data) => {
      setState(prev => ({
        ...prev,
        isConnected: true,
        isConnecting: false,
        error: null,
        reconnectAttempts: 0
      }));

      toast.success(`Reconnected successfully`, {
        duration: 3000,
        id: 'socket-reconnected'
      });
    });

    const unsubscribeAuthError = socketClient.on('authError', (data) => {
      setState(prev => ({
        ...prev,
        error: 'Authentication failed',
        isConnecting: false,
        isConnected: false
      }));

      toast.error('Socket authentication failed. Please refresh and login again.', {
        duration: 8000,
        id: 'socket-auth-error'
      });
    });

    const unsubscribePong = socketClient.on('pong', (data) => {
      setState(prev => ({
        ...prev,
        latency: data.latency
      }));
    });

    return () => {
      unsubscribeConnected();
      unsubscribeDisconnected();
      unsubscribeError();
      unsubscribeReconnected();
      unsubscribeAuthError();
      unsubscribePong();
    };
  }, []);

  // Periodic health check
  useEffect(() => {
    if (!state.isConnected) return;

    const healthCheckInterval = setInterval(() => {
      ping();
    }, 30000); // Ping every 30 seconds

    return () => clearInterval(healthCheckInterval);
  }, [state.isConnected, ping]);

  // Token refresh handling
  useEffect(() => {
    const handleTokenRefresh = () => {
      const newToken = localStorage.getItem('auth_token');
      if (newToken && state.isConnected) {
        socketClient.updateToken(newToken);
      }
    };

    // Listen for storage changes (token updates)
    window.addEventListener('storage', handleTokenRefresh);
    
    return () => {
      window.removeEventListener('storage', handleTokenRefresh);
    };
  }, [state.isConnected]);

  // Connection timeout handling
  useEffect(() => {
    if (!state.isConnecting) return;

    const timeout = setTimeout(() => {
      if (state.isConnecting && !state.isConnected) {
        setState(prev => ({
          ...prev,
          error: 'Connection timeout',
          isConnecting: false
        }));
        
        toast.error('Connection timeout. Please check your internet connection.', {
          duration: 5000,
          id: 'socket-timeout'
        });
      }
    }, 20000); // 20 second timeout

    return () => clearTimeout(timeout);
  }, [state.isConnecting, state.isConnected]);

  return [
    state,
    {
      connect,
      disconnect,
      retry,
      ping
    }
  ];
}

export default useSocketConnection;