/**
 * Socket Connection Status Component
 * Shows real-time connection status and handles reconnection
 */

import React, { useState, useEffect } from 'react';
import { socketClient } from '@/services/socket';
import { 
  Wifi, 
  WifiOff, 
  AlertTriangle, 
  CheckCircle, 
  Loader2,
  RefreshCw
} from 'lucide-react';
import toast from 'react-hot-toast';

interface SocketStatus {
  isConnected: boolean;
  socketId: string | null;
  reconnectAttempts: number;
  latency: number | null;
  error: string | null;
}

export default function SocketConnectionStatus() {
  const [status, setStatus] = useState<SocketStatus>({
    isConnected: false,
    socketId: null,
    reconnectAttempts: 0,
    latency: null,
    error: null
  });

  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    // Set initial status
    const currentStatus = socketClient.getConnectionStatus();
    setStatus(prev => ({
      ...prev,
      isConnected: currentStatus.isConnected,
      socketId: currentStatus.socketId,
      reconnectAttempts: currentStatus.reconnectAttempts
    }));

    // Listen for connection events
    const unsubscribeConnected = socketClient.on('socketConnected', (data) => {
      setStatus(prev => ({
        ...prev,
        isConnected: true,
        socketId: data.socketId,
        error: null,
        reconnectAttempts: 0
      }));
      
      toast.success('Real-time connection established', {
        duration: 2000,
        icon: '🟢'
      });
    });

    const unsubscribeDisconnected = socketClient.on('socketDisconnected', (data) => {
      setStatus(prev => ({
        ...prev,
        isConnected: false,
        socketId: null,
        latency: null
      }));
      
      toast.error('Real-time connection lost', {
        duration: 3000,
        icon: '🔴'
      });
    });

    const unsubscribeError = socketClient.on('socketError', (data) => {
      setStatus(prev => ({
        ...prev,
        error: data.error,
        reconnectAttempts: data.attempts
      }));
      
      if (data.attempts >= 5) {
        toast.error('Connection failed after multiple attempts', {
          duration: 5000,
          icon: '⚠️'
        });
      }
    });

    const unsubscribeReconnected = socketClient.on('socketReconnected', (data) => {
      setStatus(prev => ({
        ...prev,
        isConnected: true,
        error: null,
        reconnectAttempts: 0
      }));
      
      toast.success(`Reconnected after ${data.attempts} attempts`, {
        duration: 3000,
        icon: '🔄'
      });
    });

    const unsubscribeAuthError = socketClient.on('authError', (data) => {
      setStatus(prev => ({
        ...prev,
        error: 'Authentication failed'
      }));
      
      toast.error('Socket authentication failed - please refresh', {
        duration: 5000,
        icon: '🔒'
      });
    });

    const unsubscribePong = socketClient.on('pong', (data) => {
      setStatus(prev => ({
        ...prev,
        latency: data.latency
      }));
    });

    // Ping server every 30 seconds to check latency
    const pingInterval = setInterval(() => {
      if (socketClient.isSocketConnected()) {
        socketClient.ping();
      }
    }, 30000);

    return () => {
      unsubscribeConnected();
      unsubscribeDisconnected();
      unsubscribeError();
      unsubscribeReconnected();
      unsubscribeAuthError();
      unsubscribePong();
      clearInterval(pingInterval);
    };
  }, []);

  const getStatusIcon = () => {
    if (status.reconnectAttempts > 0) {
      return <Loader2 className="w-4 h-4 animate-spin text-yellow-500" />;
    }
    
    if (status.error) {
      return <AlertTriangle className="w-4 h-4 text-red-500" />;
    }
    
    if (status.isConnected) {
      return <CheckCircle className="w-4 h-4 text-green-500" />;
    }
    
    return <WifiOff className="w-4 h-4 text-gray-400" />;
  };

  const getStatusText = () => {
    if (status.reconnectAttempts > 0) {
      return `Reconnecting... (${status.reconnectAttempts})`;
    }
    
    if (status.error) {
      return 'Connection Error';
    }
    
    if (status.isConnected) {
      return 'Connected';
    }
    
    return 'Disconnected';
  };

  const getStatusColor = () => {
    if (status.reconnectAttempts > 0) return 'text-yellow-600';
    if (status.error) return 'text-red-600';
    if (status.isConnected) return 'text-green-600';
    return 'text-gray-500';
  };

  const handleManualReconnect = () => {
    // Force reconnection
    socketClient.disconnect();
    
    // Get fresh token from auth context/localStorage
    const token = localStorage.getItem('auth_token');
    if (token) {
      setTimeout(() => {
        socketClient.connect(token);
      }, 1000);
      
      toast.loading('Reconnecting...', { 
        duration: 3000,
        icon: '🔄'
      });
    } else {
      toast.error('No authentication token found - please login again');
    }
  };

  if (!showDetails) {
    return (
      <div 
        className="flex items-center space-x-2 cursor-pointer hover:bg-gray-100 p-2 rounded-md transition-colors"
        onClick={() => setShowDetails(true)}
        title="Click for socket connection details"
      >
        {getStatusIcon()}
        <span className={`text-sm ${getStatusColor()}`}>
          {getStatusText()}
        </span>
        {status.latency !== null && status.isConnected && (
          <span className="text-xs text-gray-400">
            ({status.latency}ms)
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-gray-900">
          Real-time Connection
        </h3>
        <button
          onClick={() => setShowDetails(false)}
          className="text-gray-400 hover:text-gray-600"
        >
          ×
        </button>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            {getStatusIcon()}
            <span className={`text-sm font-medium ${getStatusColor()}`}>
              {getStatusText()}
            </span>
          </div>
          
          {!status.isConnected && !status.reconnectAttempts && (
            <button
              onClick={handleManualReconnect}
              className="flex items-center space-x-1 text-xs text-blue-600 hover:text-blue-800"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>

        {status.socketId && (
          <div className="text-xs text-gray-500">
            Socket ID: {status.socketId.substring(0, 12)}...
          </div>
        )}

        {status.latency !== null && (
          <div className="text-xs text-gray-500">
            Latency: {status.latency}ms
          </div>
        )}

        {status.error && (
          <div className="text-xs text-red-600 bg-red-50 p-2 rounded">
            {status.error}
          </div>
        )}

        {status.reconnectAttempts > 0 && (
          <div className="text-xs text-yellow-600 bg-yellow-50 p-2 rounded">
            Reconnection attempt {status.reconnectAttempts} of 10
          </div>
        )}

        <div className="border-t pt-2">
          <div className="text-xs text-gray-500">
            Real-time messaging and updates require an active connection.
          </div>
        </div>
      </div>
    </div>
  );
}